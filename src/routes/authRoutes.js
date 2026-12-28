import { Router } from "express";
import authController from "../controllers/authController.js";
import { authenticate, authorize } from "../middlewares/authMiddleware.js";
import { createRateLimiter } from "../middlewares/rateLimitMiddleware.js";

const router = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message:
    "Quá nhiều yêu cầu xác thực trong thời gian ngắn, vui lòng thử lại sau 15 phút.",
});

router.post("/register", authRateLimiter, authController.register);
router.post("/login", authRateLimiter, authController.login);
router.post("/forgot-password", authRateLimiter, authController.forgotPassword);
router.post("/reset-password", authRateLimiter, authController.resetPassword);

router.get("/me", authenticate, authController.getMe);
router.patch("/change-password", authenticate, authController.changePassword);

router.get("/admin-only", authenticate, authorize("admin"), (req, res) => {
  res.status(200).json({
    status: "success",
    data: { user: req.user },
  });
});

export default router;
