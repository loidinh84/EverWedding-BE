import express from "express";
import cors from "cors";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { ZodError } from "zod";
import prisma, { checkDatabaseConnection } from "./config/db.js";
import {
  getAllowedCorsOrigins,
  isNeonSslDatabaseUrl,
  isProduction,
} from "./config/env.js";
import AppError from "./utils/AppError.js";
import authRoutes from "./routes/authRoutes.js";
import weddingRoutes from "./routes/weddingRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import feedbackRoutes from "./routes/feedbackRoutes.js";
import guestRoutes from "./routes/guestRoutes.js";
import tableRoutes from "./routes/tableRoutes.js";
import budgetRoutes from "./routes/budgetRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import giftRoutes from "./routes/giftRoutes.js";
import subscriptionRoutes from "./routes/subscriptionRoutes.js";
import vendorRoutes from "./routes/vendorRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import albumRoutes from "./routes/albumRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import swaggerSpec from "./docs/swaggerSpec.js";
import { redactSensitiveUrl } from "./utils/piiSanitizer.js";
import { noStoreHeaders } from "./middlewares/rateLimitMiddleware.js";

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

const allowedOrigins = getAllowedCorsOrigins();

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || !isProduction() || allowedOrigins.length === 0) {
        return callback(null, true);
      }
      const normalized = String(origin).trim().replace(/\/+$/, "");
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new AppError("CORS origin không được phép truy cập!", 403));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-XSS-Protection", "0");
  if (
    isProduction() ||
    req.secure ||
    req.headers["x-forwarded-proto"] === "https"
  ) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
  next();
});

morgan.token("redacted-url", (req) => redactSensitiveUrl(req.originalUrl || req.url));
app.use(
  morgan(":method :redacted-url :status :response-time ms - :res[content-length]")
);

app.get("/api/docs.json", (req, res) => {
  res.status(200).json(swaggerSpec);
});
app.use(
  "/api/docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customSiteTitle: "EverWedding API Docs v1.0-rc",
  })
);

app.use("/api/auth", noStoreHeaders, authRoutes);
app.use("/api/weddings", weddingRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/feedbacks", feedbackRoutes);
app.use("/api/guests", guestRoutes);
app.use("/api/tables", tableRoutes);
app.use("/api/budgets", budgetRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/gifts", giftRoutes);
app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/albums", albumRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => {
  res.status(200).json({
    status: "success",
    service: "EverWedding Backend API",
    version: "1.0.0-rc.1",
    environment: process.env.NODE_ENV || "development",
    docs: "/api/docs",
    health: "/api/health",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/health", async (req, res) => {
  try {
    const dbCheck = await checkDatabaseConnection({ retries: 2, delayMs: 1000 });
    const userCount = await prisma.user.count();
    const isHttps =
      Boolean(req.secure) || req.headers["x-forwarded-proto"] === "https";

    res.status(200).json({
      status: "success",
      message: "EverWedding API is running",
      data: {
        totalUsers: userCount,
        database: {
          status: "connected",
          provider: "neon-postgresql",
          ssl: isNeonSslDatabaseUrl(),
          latencyMs: dbCheck.latencyMs,
          attempts: dbCheck.attempts,
        },
        service: {
          version: "1.0.0-rc.1",
          environment: process.env.NODE_ENV || "development",
          uptimeSeconds: Math.round(process.uptime()),
          https: isHttps,
        },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: "error",
      message: "Database connection failed",
      ...(isProduction() ? {} : { error: err.message }),
      timestamp: new Date().toISOString(),
    });
  }
});

app.use((req, res) => {
  res.status(404).json({
    status: "fail",
    message: `Route not found: ${req.method} ${redactSensitiveUrl(req.originalUrl)}`,
  });
});

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof ZodError) {
    const firstMessage = err.issues?.[0]?.message || "Dữ liệu không hợp lệ!";
    return res.status(400).json({
      status: "fail",
      message: firstMessage,
      errors: err.issues,
    });
  }

  if (err.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Kích thước file ảnh vượt quá giới hạn 5MB!"
        : err.message || "Lỗi tải file lên!";
    return res.status(400).json({
      status: "fail",
      message,
    });
  }

  if (err.code === "P2002") {
    return res.status(409).json({
      status: "fail",
      message: "Dữ liệu bị trùng lặp, vui lòng kiểm tra lại!",
    });
  }

  if (err.code === "P2025") {
    return res.status(404).json({
      status: "fail",
      message: "Không tìm thấy bản ghi tương ứng!",
    });
  }

  if (err.code === "P2003" || err.code === "P2004" || err.code === "P2000") {
    return res.status(400).json({
      status: "fail",
      message: "Dữ liệu không hợp lệ hoặc vi phạm ràng buộc hệ thống!",
    });
  }

  const statusCode = err.statusCode || 500;
  const isUnexpectedServerError =
    statusCode >= 500 &&
    !err.isOperational &&
    (err.name?.startsWith("Prisma") || /Prisma|PostgresError/i.test(String(err.message || "")));

  return res.status(statusCode).json({
    status:
      err.status || (String(statusCode).startsWith("4") ? "fail" : "error"),
    message: isUnexpectedServerError
      ? "Đã xảy ra lỗi xử lý hệ thống, vui lòng thử lại sau!"
      : err.message || "Internal Server Error",
  });
});

export default app;
