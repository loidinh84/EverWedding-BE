import { Router } from "express";
import aiController from "../controllers/aiController.js";
import aiService from "../services/aiService.js";
import AppError from "../utils/AppError.js";
import {
  authenticate,
  authorize,
  optionalAuthenticate,
} from "../middlewares/authMiddleware.js";
import {
  createRateLimiter,
  noStoreHeaders,
} from "../middlewares/rateLimitMiddleware.js";

const router = Router();

const aiChatRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message:
    "Bạn đang gửi tin nhắn tới Trợ lý AI quá nhanh, vui lòng thử lại sau 1 phút.",
});

const requireAiEnabled = async (req, res, next) => {
  try {
    const enabled = await aiService.isAiChatbotEnabled();
    if (!enabled) {
      return next(
        new AppError(
          "Trợ lý AI đang tạm tắt bảo trì theo cấu hình Quản trị viên. Vui lòng thử lại sau!",
          503
        )
      );
    }
    return next();
  } catch (err) {
    return next(err);
  }
};

router.use(noStoreHeaders);

// Chat linh hoạt 2 chế độ (Khách mời 24/7 & Trợ lý cặp đôi) + Che PII & lọc phạm vi
router.post(
  "/chat",
  optionalAuthenticate,
  requireAiEnabled,
  aiChatRateLimiter,
  aiController.chat
);

// Chat theo phiên có lưu lịch sử (chat_sessions, chat_messages, llm_usage_logs)
router.post(
  "/session-chat",
  optionalAuthenticate,
  requireAiEnabled,
  aiChatRateLimiter,
  aiController.sessionChat
);

// Quản lý phiên trò chuyện (bắt buộc đăng nhập & cô lập theo tài khoản)
router.get("/sessions", authenticate, aiController.getSessions);
router.post("/sessions", authenticate, aiController.createSession);
router.get("/sessions/:sessionId", authenticate, aiController.getSessionDetail);
router.delete("/sessions/:sessionId", authenticate, aiController.deleteSession);
router.delete("/sessions", authenticate, aiController.clearAllSessions);

// Xem trước System Prompt đã nhúng ngữ cảnh & che PII
router.get("/prompt", optionalAuthenticate, aiController.getSystemPrompt);

// Tool Calling (Draft & Confirm): thực thi hoặc hủy bản ghi nháp + tra cứu log chat_tool_logs & llm_usage_logs
router.post(
  "/tools/execute",
  optionalAuthenticate,
  requireAiEnabled,
  aiChatRateLimiter,
  aiController.executeTool
);
router.get("/tools/logs", authenticate, aiController.getToolLogs);

// Quản trị System Prompt, Kho tri thức cưới hỏi (RAG) & Xuất JSONL (Admin Only — EW-91)
router.get(
  "/training/prompts",
  authenticate,
  authorize("admin"),
  aiController.listPrompts
);
router.post(
  "/training/prompts",
  authenticate,
  authorize("admin"),
  aiController.createPrompt
);
router.patch(
  "/training/prompts/:id/activate",
  authenticate,
  authorize("admin"),
  aiController.activatePrompt
);

router.get(
  "/training/knowledge",
  authenticate,
  authorize("admin"),
  aiController.listKnowledge
);
router.post(
  "/training/knowledge",
  authenticate,
  authorize("admin"),
  aiController.createKnowledge
);
router.patch(
  "/training/knowledge/:id",
  authenticate,
  authorize("admin"),
  aiController.updateKnowledge
);
router.delete(
  "/training/knowledge/:id",
  authenticate,
  authorize("admin"),
  aiController.deleteKnowledge
);
router.post(
  "/training/search",
  authenticate,
  authorize("admin"),
  aiController.searchKnowledge
);
router.get(
  "/training/export-jsonl",
  authenticate,
  authorize("admin"),
  aiController.exportDataset
);

export default router;

