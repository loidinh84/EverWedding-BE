import express from "express";
import cors from "cors";
import morgan from "morgan";
import { ZodError } from "zod";
import prisma from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import weddingRoutes from "./routes/weddingRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import feedbackRoutes from "./routes/feedbackRoutes.js";
import guestRoutes from "./routes/guestRoutes.js";

const app = express();

app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

app.use("/api/auth", authRoutes);
app.use("/api/weddings", weddingRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/feedbacks", feedbackRoutes);
app.use("/api/guests", guestRoutes);

app.get("/api/health", async (req, res) => {
  try {
    const userCount = await prisma.user.count();

    res.status(200).json({
      status: "success",
      message: "EverWedding API is running",
      data: { totalUsers: userCount },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      status: "error",
      message: "Database connection failed",
      error: err.message,
    });
  }
});

app.use((req, res) => {
  res.status(404).json({
    status: "fail",
    message: `Route not found: ${req.method} ${req.originalUrl}`,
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

  const statusCode = err.statusCode || 500;
  return res.status(statusCode).json({
    status:
      err.status || (String(statusCode).startsWith("4") ? "fail" : "error"),
    message: err.message || "Internal Server Error",
  });
});

export default app;
