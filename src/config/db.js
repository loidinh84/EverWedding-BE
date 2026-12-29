import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  log: ["error", "warn"],
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function checkDatabaseConnection({
  retries = 2,
  delayMs = 1500,
} = {}) {
  let lastError = null;

  for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
    const startedAt = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      return {
        connected: true,
        latencyMs: Date.now() - startedAt,
        attempts: attempt,
      };
    } catch (err) {
      lastError = err;
      if (attempt <= retries) {
        await sleep(delayMs);
      }
    }
  }

  throw lastError;
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
}

export default prisma;
