import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import dotenv from "dotenv";
import prisma, {
  checkDatabaseConnection,
  disconnectDatabase,
} from "../src/config/db.js";
import { isNeonSslDatabaseUrl } from "../src/config/env.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(projectRoot, ".env") });

const VALID_IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function parseArg(flag) {
  const prefix = `--${flag}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : "";
}

function formatTimestamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(
    date.getUTCDate()
  )}-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(
    date.getUTCSeconds()
  )}Z`;
}

function pruneOldBackups(backupDir, retentionDays) {
  if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
    return 0;
  }
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const entries = fs.readdirSync(backupDir, { withFileTypes: true });
  let removed = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !/^neon-backup-.*\.json\.gz$/.test(entry.name)) {
      continue;
    }
    const fullPath = path.join(backupDir, entry.name);
    const stat = fs.statSync(fullPath);
    if (stat.mtimeMs < cutoffMs) {
      fs.unlinkSync(fullPath);
      removed += 1;
    }
  }

  return removed;
}

async function runBackup() {
  if (!String(process.env.DATABASE_URL || "").trim()) {
    throw new Error("Thiếu biến môi trường DATABASE_URL để sao lưu Neon PostgreSQL.");
  }

  const outDirArg = parseArg("out") || process.env.BACKUP_DIR || "backups";
  const backupDir = path.isAbsolute(outDirArg)
    ? outDirArg
    : path.resolve(projectRoot, outDirArg);
  const retentionDays = Number.parseInt(
    parseArg("retention-days") || process.env.BACKUP_RETENTION_DAYS || "14",
    10
  );

  fs.mkdirSync(backupDir, { recursive: true });

  const dbCheck = await checkDatabaseConnection({ retries: 3, delayMs: 2000 });
  const pgInfo = await prisma.$queryRaw`
    SELECT current_database() AS database_name, version() AS pg_version
  `;
  const tableRows = await prisma.$queryRaw`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `;

  const tables = {};
  const tableCounts = {};
  let totalRows = 0;

  for (const row of tableRows) {
    const tableName = String(row.tablename || "");
    if (!VALID_IDENTIFIER.test(tableName)) {
      continue;
    }
    const records = await prisma.$queryRawUnsafe(
      `SELECT * FROM "public"."${tableName}"`
    );
    tables[tableName] = records;
    tableCounts[tableName] = records.length;
    totalRows += records.length;
  }

  const createdAt = new Date();
  const payload = {
    metadata: {
      service: "everwedding-be",
      formatVersion: 1,
      createdAt: createdAt.toISOString(),
      database: pgInfo?.[0]?.database_name || "neondb",
      postgresVersion: pgInfo?.[0]?.pg_version || "unknown",
      sslEnabled: isNeonSslDatabaseUrl(),
      connectLatencyMs: dbCheck.latencyMs,
      tableCount: Object.keys(tables).length,
      totalRows,
      tableCounts,
    },
    tables,
  };

  const jsonBuffer = Buffer.from(
    JSON.stringify(payload, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value
    ),
    "utf8"
  );
  const sha256 = crypto.createHash("sha256").update(jsonBuffer).digest("hex");
  const compressed = zlib.gzipSync(jsonBuffer, { level: 9 });

  const fileName = `neon-backup-${formatTimestamp(createdAt)}.json.gz`;
  const filePath = path.join(backupDir, fileName);
  fs.writeFileSync(filePath, compressed);

  const prunedCount = pruneOldBackups(backupDir, retentionDays);

  console.log(
    JSON.stringify(
      {
        status: "success",
        file: filePath,
        tables: Object.keys(tables).length,
        totalRows,
        rawBytes: jsonBuffer.length,
        compressedBytes: compressed.length,
        sha256,
        retentionDays,
        prunedCount,
      },
      null,
      2
    )
  );
}

runBackup()
  .catch((err) => {
    console.error("Neon backup failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase().catch(() => {});
  });
