import "dotenv/config";
import app from "./app.js";
import { checkDatabaseConnection, disconnectDatabase } from "./config/db.js";
import { getHost, getPort, getPublicApiUrl, validateEnv } from "./config/env.js";

validateEnv();

const PORT = getPort();
const HOST = getHost();

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception. Shutting down...", err);
  process.exit(1);
});

const server = app.listen(PORT, HOST, () => {
  const publicUrl = getPublicApiUrl();
  console.log(
    `Server is running on ${HOST}:${PORT} (${process.env.NODE_ENV || "development"})${
      publicUrl ? ` | Public URL: ${publicUrl}` : ""
    }`
  );

  checkDatabaseConnection({ retries: 3, delayMs: 2000 })
    .then(({ latencyMs, attempts }) => {
      console.log(
        `Neon PostgreSQL connected (${latencyMs}ms, attempt ${attempts})`
      );
    })
    .catch((err) => {
      console.error("Initial Neon PostgreSQL warm-up failed:", err.message);
    });
});

let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`${signal} received. Starting graceful shutdown...`);

  const forceTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  server.close(async () => {
    try {
      await disconnectDatabase();
      console.log("Database connection closed cleanly.");
    } catch (err) {
      console.error("Error disconnecting database:", err.message);
    } finally {
      process.exit(exitCode);
    }
  });
}

process.on("SIGTERM", () => {
  shutdown("SIGTERM", 0);
});

process.on("SIGINT", () => {
  shutdown("SIGINT", 0);
});

process.on("unhandledRejection", (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  console.error("Unhandled Rejection. Shutting down...", err);
  shutdown("unhandledRejection", 1);
});
