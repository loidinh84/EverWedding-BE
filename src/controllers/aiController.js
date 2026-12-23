import aiService from "../services/aiService.js";
import aiToolService from "../services/aiToolService.js";
import {
  chatRequestSchema,
  createSessionSchema,
  executeAiToolSchema,
  promptQuerySchema,
  sessionChatRequestSchema,
  sessionQuerySchema,
  toolLogsQuerySchema,
} from "../dtos/aiDto.js";

const aiController = {
  async chat(req, res, next) {
    try {
      const validated = chatRequestSchema.parse(req.body);
      const data = await aiService.chat(validated, req.user || null);
      res.status(200).json({
        status: "success",
        message: "Phản hồi thành công từ Trợ lý EverWedding AI.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async sessionChat(req, res, next) {
    try {
      const validated = sessionChatRequestSchema.parse(req.body);
      const data = await aiService.sessionChat(validated, req.user || null);
      res.status(200).json({
        status: "success",
        message: "Phản hồi thành công từ Trợ lý EverWedding AI.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getSessions(req, res, next) {
    try {
      const validated = sessionQuerySchema.parse(req.query);
      const data = await aiService.getSessions(validated, req.user);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createSession(req, res, next) {
    try {
      const validated = createSessionSchema.parse(req.body);
      const data = await aiService.createSession(validated, req.user);
      res.status(201).json({
        status: "success",
        message: "Khởi tạo phiên trò chuyện mới thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getSessionDetail(req, res, next) {
    try {
      const data = await aiService.getSessionDetail(
        req.params.sessionId,
        req.user
      );
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteSession(req, res, next) {
    try {
      const result = await aiService.deleteSession(
        req.params.sessionId,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  },

  async clearAllSessions(req, res, next) {
    try {
      const validated = sessionQuerySchema.parse(req.query);
      const result = await aiService.clearAllSessions(validated, req.user);
      res.status(200).json({
        status: "success",
        message: result.message,
        deletedCount: result.deletedCount,
      });
    } catch (err) {
      next(err);
    }
  },

  async getSystemPrompt(req, res, next) {
    try {
      const validated = promptQuerySchema.parse(req.query);
      const data = await aiService.getSystemPromptPreview(
        validated,
        req.user || null
      );
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async executeTool(req, res, next) {
    try {
      const validated = executeAiToolSchema.parse(req.body || {});
      const data = await aiToolService.executeAiTool({
        ...validated,
        user: req.user || null,
      });
      res.status(200).json({
        status: "success",
        message: data.detail || "Thực thi công cụ AI thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getToolLogs(req, res, next) {
    try {
      const validated = toolLogsQuerySchema.parse(req.query || {});
      const data = await aiToolService.getAiToolLogs(validated, req.user);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default aiController;

