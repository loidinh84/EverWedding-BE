import aiService from "../services/aiService.js";
import aiToolService from "../services/aiToolService.js";
import aiTrainingService from "../services/aiTrainingService.js";
import {
  chatRequestSchema,
  createKnowledgeSchema,
  createPromptSchema,
  createSessionSchema,
  executeAiToolSchema,
  exportJsonlQuerySchema,
  knowledgeQuerySchema,
  promptListQuerySchema,
  promptQuerySchema,
  searchKnowledgeSchema,
  sessionChatRequestSchema,
  sessionQuerySchema,
  toolLogsQuerySchema,
  updateKnowledgeSchema,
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

  // --- QUẢN TRỊ PROMPT & KHO TRI THỨC AI (ADMIN ONLY — EW-91) ---
  async listPrompts(req, res, next) {
    try {
      const validated = promptListQuerySchema.parse(req.query || {});
      const data = await aiTrainingService.listPromptVersions(validated.mode);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createPrompt(req, res, next) {
    try {
      const validated = createPromptSchema.parse(req.body || {});
      const data = await aiTrainingService.createPromptVersion({
        ...validated,
        userId: req.user?.id,
      });
      res.status(201).json({
        status: "success",
        message: `Đã lưu phiên bản System Prompt v${data.version} (${data.mode}).`,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async activatePrompt(req, res, next) {
    try {
      const data = await aiTrainingService.activatePromptVersion(
        req.params.id,
        req.user?.id
      );
      res.status(200).json({
        status: "success",
        message: `Đã kích hoạt System Prompt v${data.version} (${data.mode}).`,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async listKnowledge(req, res, next) {
    try {
      const validated = knowledgeQuerySchema.parse(req.query || {});
      const data = await aiTrainingService.listKnowledgeDocs(validated);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createKnowledge(req, res, next) {
    try {
      const validated = createKnowledgeSchema.parse(req.body || {});
      const data = await aiTrainingService.createKnowledgeDoc({
        ...validated,
        userId: req.user?.id,
      });
      res.status(201).json({
        status: "success",
        message: "Đã bổ sung tài liệu mới vào kho tri thức cưới hỏi.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateKnowledge(req, res, next) {
    try {
      const validated = updateKnowledgeSchema.parse(req.body || {});
      const data = await aiTrainingService.updateKnowledgeDoc(
        req.params.id,
        validated,
        req.user?.id
      );
      res.status(200).json({
        status: "success",
        message: "Đã cập nhật tài liệu tri thức cưới hỏi.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteKnowledge(req, res, next) {
    try {
      const result = await aiTrainingService.deleteKnowledgeDoc(
        req.params.id,
        req.user?.id
      );
      res.status(200).json({
        status: "success",
        message: result.message,
        data: { id: result.id },
      });
    } catch (err) {
      next(err);
    }
  },

  async searchKnowledge(req, res, next) {
    try {
      const validated = searchKnowledgeSchema.parse(req.body || {});
      const data = await aiTrainingService.retrieveRelevantKnowledge(
        validated.query,
        validated.mode,
        validated.limit
      );
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async exportDataset(req, res, next) {
    try {
      const validated = exportJsonlQuerySchema.parse(req.query || {});
      const data = await aiTrainingService.exportTrainingDatasetJsonl(validated);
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

