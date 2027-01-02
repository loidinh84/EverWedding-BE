import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import {
  BUDGET_CATEGORY_TEMPLATES,
  validateTemplatePercentTotal,
} from "../src/constants/budgetCategoryTemplates.js";
import { seedDemoDataset } from "./seedDemo.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../.env") });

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
  const budgetOnly = process.argv.includes("--budget-only");
  const prisma = new PrismaClient();
  try {
    if (budgetOnly) {
      console.log(
        "[EW-80] Bắt đầu seed bảng budget_category_templates vào PostgreSQL..."
      );
      const seeded = await seedBudgetCategoryTemplates(prisma);
      const total = seeded.reduce(
        (sum, row) => sum + Number(row.suggested_percent),
        0
      );
      console.log(
        `[EW-80] Seed thành công ${seeded.length} danh mục ngân sách chuẩn (Tổng: ${total.toFixed(2)}%).`
      );
      return;
    }

    console.log(
      "[EW-100] Bắt đầu seed dữ liệu chuẩn & bộ dữ liệu mẫu v1.0 vào Neon PostgreSQL..."
    );
    const summary = await seedDemoDataset(prisma);
    console.log(
      `[EW-100] Seed v1.0 hoàn tất: ${summary.totals.demoUsers} tài khoản, ${summary.totals.demoWeddings} sự kiện cưới, ${summary.totals.demoGuests} khách mời, ${summary.totals.demoTables} bàn tiệc, ${summary.totals.demoVendors} nhà cung cấp, ${summary.totals.demoExpenses} khoản chi, ${summary.totals.demoTasks} công việc, ${summary.totals.demoPhotos} ảnh, ${summary.totals.demoGifts} quà mừng.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runCliSeed().catch((err) => {
    console.error("[EW-100] Lỗi khi chạy script seed:", err);
    process.exitCode = 1;
  });
}
