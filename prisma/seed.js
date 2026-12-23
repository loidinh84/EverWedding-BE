import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import {
  BUDGET_CATEGORY_TEMPLATES,
  validateTemplatePercentTotal,
} from "../src/constants/budgetCategoryTemplates.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Luôn nạp đúng EverWedding-BE/.env dù chạy từ thư mục gốc hay thư mục BE
dotenv.config({ path: path.resolve(__dirname, "../.env") });

/**
 * Seed danh mục ngân sách cưới chuẩn Việt Nam vào bảng `budget_category_templates`.
 * Thiết kế idempotent (upsert theo unique `name`), an toàn khi chạy lặp lại nhiều lần.
 */
export async function seedBudgetCategoryTemplates(prismaClient) {
  const { isValid, totalPercent } = validateTemplatePercentTotal(
    BUDGET_CATEGORY_TEMPLATES
  );
  if (!isValid) {
    throw new Error(
      `Tổng tỷ lệ suggested_percent phải bằng 100%, hiện tại là ${totalPercent}%`
    );
  }

  const canonicalNames = BUDGET_CATEGORY_TEMPLATES.map((item) => item.name);

  const seeded = await prismaClient.$transaction(async (tx) => {
    await tx.budget_category_templates.deleteMany({
      where: {
        name: { notIn: canonicalNames },
      },
    });

    const rows = [];
    for (const item of BUDGET_CATEGORY_TEMPLATES) {
      const record = await tx.budget_category_templates.upsert({
        where: { name: item.name },
        update: {
          suggested_percent: item.suggested_percent,
        },
        create: {
          name: item.name,
          suggested_percent: item.suggested_percent,
        },
      });
      rows.push(record);
    }
    return rows;
  });

  return seeded;
}

async function runCliSeed() {
  const prisma = new PrismaClient();
  try {
    console.log(
      "[EW-80] Bắt đầu seed bảng budget_category_templates vào PostgreSQL..."
    );
    const seeded = await seedBudgetCategoryTemplates(prisma);
    const total = seeded.reduce(
      (sum, row) => sum + Number(row.suggested_percent),
      0
    );

    console.log(
      `[EW-80] Seed thành công ${seeded.length} danh mục ngân sách chuẩn (Tổng: ${total.toFixed(2)}%):`
    );
    for (const row of seeded) {
      console.log(
        `  - ${row.name}: ${Number(row.suggested_percent).toFixed(2)}% (id=${row.id})`
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runCliSeed().catch((err) => {
    console.error("[EW-80] Lỗi khi seed budget_category_templates:", err);
    process.exitCode = 1;
  });
}
