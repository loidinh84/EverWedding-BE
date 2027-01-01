import prisma from "../config/db.js";
import aiConfig, { estimateLlmCostUsd } from "../config/aiConfig.js";
import AppError from "../utils/AppError.js";
import {
  evaluateScopeGuardrail,
  maskPiiForLlm,
  sanitizeMessagesForLlm,
} from "./aiGuardrail.js";
import {
  computeEffectiveExpenseAmount,
  evaluateBudgetAlert,
} from "./budgetService.js";
import {
  COMPACT_GUEST_CONCIERGE_SYSTEM_PROMPT,
  COMPACT_WEDDING_PLANNER_SYSTEM_PROMPT,
  buildGuestConciergePrompt,
  buildWeddingPlannerPrompt,
} from "../prompts/weddingPlannerPrompt.js";
import {
  buildToolProposal,
  detectDraftToolFromPrompt,
  getToolsForMode,
  logPendingToolProposals,
} from "./aiToolService.js";
import {
  getActiveTrainedPrompt as fetchCachedTrainedPrompt,
  retrieveRelevantKnowledge,
} from "./aiTrainingService.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) =>
  typeof value === "string" && UUID_REGEX.test(value.trim());

const WEDDING_BASE_SELECT = {
  id: true,
  owner_id: true,
  slug: true,
  title: true,
  groom_name: true,
  bride_name: true,
  wedding_date: true,
  venue_name: true,
  venue_address: true,
  total_budget: true,
  status: true,
};

/**
 * Xác định vai trò của người dùng trên một sự kiện cưới cụ thể.
 * Trả về: "admin" | "owner" | "editor" | "viewer" | null
 */
export const resolveUserWeddingRole = async (wedding, user) => {
  if (!user || !wedding?.id) return null;
  if (user.role === "admin") return "admin";
  if (wedding.owner_id === user.id) return "owner";

  const membership = await prisma.wedding_members.findUnique({
    where: {
      wedding_id_user_id: {
        wedding_id: wedding.id,
        user_id: user.id,
      },
    },
    select: { member_role: true },
  });

  if (!membership) return null;
  if (membership.member_role === "owner") return "owner";
  return membership.member_role === "viewer" ? "viewer" : "editor";
};

/**
 * Phân giải ngữ cảnh đám cưới + chế độ hoạt động (guest vs owner) có kiểm soát RBAC & chống IDOR.
 * - Chưa đăng nhập hoặc requestedMode === "guest" => luôn ép mode = "guest", memberRole = "guest".
 * - Đã đăng nhập nhưng truy cập weddingId không thuộc quyền => ném 403.
 * - Không bao giờ fallback sang đám cưới của tài khoản khác.
 */
export const resolveAuthorizedWeddingContext = async ({
  weddingId = null,
  weddingSlug = null,
  user = null,
  requestedMode = null,
  requireWedding = false,
  allowSlugInOwnerMode = false,
} = {}) => {
  const cleanId = isUuid(weddingId) ? weddingId.trim() : null;
  const cleanSlug =
    typeof weddingSlug === "string" && weddingSlug.trim()
      ? weddingSlug.trim()
      : null;

  // 1. Chế độ Khách mời (Guest 24/7) hoặc người dùng chưa đăng nhập
  if (requestedMode === "guest" || !user) {
    let wedding = null;

    if (cleanSlug) {
      wedding = await prisma.weddings.findFirst({
        where: { slug: cleanSlug },
        select: WEDDING_BASE_SELECT,
      });
      if (!wedding) {
        throw new AppError(
          "Không tìm thấy trang đám cưới theo đường dẫn đã cung cấp!",
          404
        );
      }
      if (cleanId && wedding.id !== cleanId) {
        throw new AppError(
          "Thông tin đám cưới không khớp với đường dẫn sự kiện!",
          403
        );
      }
    } else if (cleanId) {
      wedding = await prisma.weddings.findUnique({
        where: { id: cleanId },
        select: WEDDING_BASE_SELECT,
      });
      if (!wedding) {
        throw new AppError("Không tìm thấy hồ sơ đám cưới tương ứng!", 404);
      }
    } else if (requireWedding) {
      throw new AppError(
        "Vui lòng cung cấp weddingSlug hoặc weddingId để tra cứu thông tin lễ cưới!",
        400
      );
    }

    return {
      wedding,
      mode: "guest",
      memberRole: "guest",
    };
  }

  // 2. Chế độ Trợ lý cặp đôi (đã đăng nhập) — xác thực sở hữu / cộng tác viên
  if (cleanId) {
    const wedding = await prisma.weddings.findUnique({
      where: { id: cleanId },
      select: WEDDING_BASE_SELECT,
    });
    if (!wedding) {
      throw new AppError("Không tìm thấy hồ sơ đám cưới!", 404);
    }

    const memberRole = await resolveUserWeddingRole(wedding, user);
    if (!memberRole) {
      throw new AppError(
        "Bạn không có quyền truy cập trợ lý AI nội bộ của đám cưới này!",
        403
      );
    }

    return {
      wedding,
      mode: "owner",
      memberRole,
    };
  }

  if (cleanSlug) {
    const wedding = await prisma.weddings.findFirst({
      where: { slug: cleanSlug },
      select: WEDDING_BASE_SELECT,
    });
    if (!wedding) {
      throw new AppError(
        "Không tìm thấy trang đám cưới theo đường dẫn đã cung cấp!",
        404
      );
    }

    const memberRole = await resolveUserWeddingRole(wedding, user);
    if (memberRole && (allowSlugInOwnerMode || requestedMode === "owner")) {
      return {
        wedding,
        mode: "owner",
        memberRole,
      };
    }

    if (requestedMode === "owner" && !memberRole) {
      throw new AppError(
        "Bạn không có quyền truy cập chế độ chủ tiệc của đám cưới này!",
        403
      );
    }

    return {
      wedding,
      mode: "guest",
      memberRole: "guest",
    };
  }

  // 3. Không truyền weddingId/weddingSlug -> chỉ tìm đám cưới thuộc chính user hiện tại
  let ownedOrMemberWedding = await prisma.weddings.findFirst({
    where: { owner_id: user.id },
    orderBy: { id: "desc" },
    select: WEDDING_BASE_SELECT,
  });

  if (!ownedOrMemberWedding) {
    ownedOrMemberWedding = await prisma.weddings.findFirst({
      where: {
        wedding_members: {
          some: { user_id: user.id },
        },
      },
      orderBy: { id: "desc" },
      select: WEDDING_BASE_SELECT,
    });
  }

  if (!ownedOrMemberWedding) {
    if (requireWedding) {
      throw new AppError(
        "Bạn chưa có hồ sơ đám cưới nào. Vui lòng tạo sự kiện cưới trước khi khởi tạo phiên trò chuyện!",
        404
      );
    }

    return {
      wedding: null,
      mode: "owner",
      memberRole: user.role === "admin" ? "admin" : "owner",
    };
  }

  const memberRole = await resolveUserWeddingRole(ownedOrMemberWedding, user);
  return {
    wedding: ownedOrMemberWedding,
    mode: "owner",
    memberRole: memberRole || (user.role === "admin" ? "admin" : "owner"),
  };
};

/**
 * Kiểm tra quyền đọc/xóa phiên trò chuyện (cô lập nghiêm ngặt theo tài khoản để tránh xem chéo lịch sử chat).
 */
export const assertSessionAccess = async (
  session,
  user,
  { requireWrite = false } = {}
) => {
  if (!session) {
    throw new AppError("Không tìm thấy phiên trò chuyện!", 404);
  }
  if (!user) {
    throw new AppError("Vui lòng đăng nhập để truy cập lịch sử trò chuyện!", 401);
  }
  if (user.role === "admin") {
    return "admin";
  }

  // Phiên cá nhân của chủ tài khoản -> chỉ chính user đó mới được xem/xóa
  if (session.user_id) {
    if (session.user_id === user.id) {
      return "owner";
    }
    throw new AppError(
      "Bạn không có quyền truy cập lịch sử trò chuyện của tài khoản khác!",
      403
    );
  }

  // Phiên khách mời công khai (user_id = null, mode = "guest") -> chủ tiệc / editor (hoặc viewer khi chỉ đọc) được phép
  const wedding = await prisma.weddings.findUnique({
    where: { id: session.wedding_id },
    select: { id: true, owner_id: true },
  });
  const memberRole = wedding
    ? await resolveUserWeddingRole(wedding, user)
    : null;

  if (!memberRole) {
    throw new AppError(
      "Bạn không có quyền truy cập phiên trò chuyện của sự kiện này!",
      403
    );
  }

  if (requireWrite && memberRole === "viewer") {
    throw new AppError(
      "Tài khoản quyền xem (viewer) không thể xóa phiên trò chuyện!",
      403
    );
  }

  return memberRole;
};

const formatDateVi = (dateValue) => {
  if (!dateValue) return null;
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("vi-VN");
};

const extractScheduleItems = (websiteConfig = {}) => {
  const candidates =
    websiteConfig?.schedule ||
    websiteConfig?.timeline ||
    websiteConfig?.events ||
    [];
  if (!Array.isArray(candidates)) return [];
  return candidates
    .map((item) => ({
      time: item?.time || item?.startTime || "",
      title: item?.title || item?.name || "",
      location: item?.location || item?.venue || "",
    }))
    .filter((item) => item.time || item.title);
};

const extractTravelTips = (travelConfig = {}) => {
  const tips = [];
  if (typeof travelConfig?.directions === "string" && travelConfig.directions.trim()) {
    tips.push(travelConfig.directions.trim());
  }
  if (typeof travelConfig?.parkingNote === "string" && travelConfig.parkingNote.trim()) {
    tips.push(`Gửi xe: ${travelConfig.parkingNote.trim()}`);
  }
  if (Array.isArray(travelConfig?.hotels)) {
    for (const h of travelConfig.hotels.slice(0, 4)) {
      if (h?.name) {
        tips.push(
          `Lưu trú: ${h.name}${h.address ? ` (${h.address})` : ""}${h.distance ? ` - ${h.distance}` : ""}`
        );
      }
    }
  }
  return tips;
};

class AIService {
  /**
   * Kiểm tra công tắc tắt khẩn cấp AI (Kill-switch) trong `system_settings`.
   */
  async isAiChatbotEnabled() {
    try {
      const setting = await prisma.system_settings.findUnique({
        where: { key: "ai_chatbot_enabled" },
        select: { value: true },
      });
      if (!setting) return true;
      return String(setting.value).trim().toLowerCase() !== "false";
    } catch {
      return true;
    }
  }

  /**
   * Kiểm tra hạn mức token hằng ngày theo cấu hình `llm_daily_token_limit` (nếu có).
   */
  async assertWithinDailyTokenLimit() {
    try {
      const limitSetting = await prisma.system_settings.findUnique({
        where: { key: "llm_daily_token_limit" },
        select: { value: true },
      });
      const limit = Number(limitSetting?.value || 0);
      if (!Number.isFinite(limit) || limit <= 0) return;

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const agg = await prisma.llm_usage_logs.aggregate({
        where: { created_at: { gte: startOfDay } },
        _sum: { input_tokens: true, output_tokens: true },
      });
      const usedToday =
        (agg._sum?.input_tokens || 0) + (agg._sum?.output_tokens || 0);
      if (usedToday >= limit) {
        throw new AppError(
          "Hệ thống AI đã chạm giới hạn hạn mức token trong ngày. Vui lòng thử lại vào ngày mai hoặc liên hệ quản trị viên.",
          429
        );
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  /**
   * Đọc System Prompt đang active từ bảng `chatbot_prompts` theo chế độ (`owner` | `guest`) (dùng cache 30s).
   */
  async getActiveTrainedPrompt(mode = "owner") {
    return fetchCachedTrainedPrompt(mode);
  }

  /**
   * Tạo System Prompt hoàn chỉnh có nhúng ngữ cảnh sự kiện cưới & Kho tri thức RAG phù hợp với chế độ:
   * - `guest`: CHỈ đọc dữ liệu công khai (ngày cưới, địa điểm, lịch trình, dress code, lưu trú, FAQ, RAG guest/all).
   * - `owner`: đọc thêm thống kê tổng quan khách mời, ngân sách, sơ đồ bàn tiệc, checklist, nhà cung cấp & RAG owner/all.
   * Mọi chuỗi đều đi qua bộ lọc che PII trước khi ghép vào prompt.
   */
  async composeSystemPrompt({ wedding, weddingSlug, mode = "owner", query = "" }) {
    const safeMode = mode === "guest" ? "guest" : "owner";
    const formattedWeddingDate = formatDateVi(wedding?.wedding_date);

    if (safeMode === "guest") {
      const [trainedPrompt, featureConfig, faqs, ragDocs] = await Promise.all([
        this.getActiveTrainedPrompt("guest"),
        wedding?.id
          ? prisma.wedding_feature_configs
              .findUnique({
                where: { wedding_id: wedding.id },
                select: { website_config: true, travel_config: true },
              })
              .catch(() => null)
          : Promise.resolve(null),
        wedding?.id
          ? prisma.wedding_faqs
              .findMany({
                where: { wedding_id: wedding.id },
                take: 10,
                select: { question: true, answer: true },
              })
              .catch(() => [])
          : Promise.resolve([]),
        query
          ? retrieveRelevantKnowledge(query, "guest", 3).catch(() => [])
          : Promise.resolve([]),
      ]);

      const websiteCfg = featureConfig?.website_config || {};
      const travelCfg = featureConfig?.travel_config || {};

      const systemPrompt = buildGuestConciergePrompt({
        coupleTitle: wedding?.title,
        groomName: wedding?.groom_name,
        brideName: wedding?.bride_name,
        weddingDate: formattedWeddingDate,
        venueName: wedding?.venue_name,
        venueAddress: wedding?.venue_address,
        slug: wedding?.slug || weddingSlug,
        dressCode:
          websiteCfg?.dressCode || websiteCfg?.dress_code || null,
        scheduleItems: extractScheduleItems(websiteCfg),
        travelTips: extractTravelTips(travelCfg),
        weddingFaqs: faqs,
        ragKnowledgeDocs: ragDocs,
        trainedPromptContent: trainedPrompt?.content || "",
      });

      return {
        systemPrompt,
        promptVersion: trainedPrompt?.version || 0,
        faqCount: faqs.length,
        ragUsedCount: ragDocs.length,
        ragTitles: ragDocs.map((d) => d.title),
      };
    }

    // Mode "owner": tải thống kê tổng hợp (chỉ số lượng & tổng số liệu — không nhúng SĐT/email/STK khách mời)
    const [
      trainedPrompt,
      guests,
      budgetCategories,
      tables,
      tasksCount,
      vendorsCount,
      featureConfig,
      ragDocs,
    ] = await Promise.all([
      this.getActiveTrainedPrompt("owner"),
      wedding?.id
        ? prisma.guests
            .findMany({
              where: { wedding_id: wedding.id },
              select: { rsvp_status: true, attending_count: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      wedding?.id
        ? prisma.budget_categories
            .findMany({
              where: { wedding_id: wedding.id },
              include: {
                expenses: {
                  select: {
                    estimated_amount: true,
                    actual_amount: true,
                    paid_amount: true,
                  },
                },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      wedding?.id
        ? prisma.tables
            .findMany({
              where: { wedding_id: wedding.id },
              select: {
                capacity: true,
                seat_assignments: { select: { seat_count: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      wedding?.id
        ? prisma.tasks.count({ where: { wedding_id: wedding.id } }).catch(() => 0)
        : Promise.resolve(0),
      wedding?.id
        ? prisma.vendors.count({ where: { wedding_id: wedding.id } }).catch(() => 0)
        : Promise.resolve(0),
      wedding?.id
        ? prisma.wedding_feature_configs
            .findUnique({
              where: { wedding_id: wedding.id },
              select: { website_config: true },
            })
            .catch(() => null)
        : Promise.resolve(null),
      query
        ? retrieveRelevantKnowledge(query, "owner", 3).catch(() => [])
        : Promise.resolve([]),
    ]);

    let guestStats = null;
    if (wedding?.id) {
      let attendingGuests = 0;
      let declinedGuests = 0;
      let pendingGuests = 0;
      let totalAttendeesCount = 0;
      for (const g of guests) {
        if (g.rsvp_status === "attending" || g.rsvp_status === "accepted") {
          attendingGuests += 1;
          totalAttendeesCount += g.attending_count > 0 ? g.attending_count : 1;
        } else if (g.rsvp_status === "declined") {
          declinedGuests += 1;
        } else {
          pendingGuests += 1;
        }
      }
      guestStats = {
        totalGuests: guests.length,
        attendingGuests,
        declinedGuests,
        pendingGuests,
        totalAttendeesCount,
      };
    }

    let budgetStats = null;
    if (wedding?.id && budgetCategories.length > 0) {
      let totalPlanned = 0;
      let totalSpent = 0;
      for (const cat of budgetCategories) {
        totalPlanned += Math.round(Number(cat.planned_amount || 0));
        for (const exp of cat.expenses || []) {
          totalSpent += computeEffectiveExpenseAmount(exp);
        }
      }
      const totalBudgetNum = Math.round(Number(wedding.total_budget || 0));
      const limit = totalBudgetNum > 0 ? totalBudgetNum : totalPlanned;
      const alertStatus = evaluateBudgetAlert(totalSpent, limit);
      budgetStats = {
        categoryCount: budgetCategories.length,
        totalPlanned,
        totalSpent,
        usagePercent: alertStatus.usagePercent,
        alertLevel: alertStatus.alertLevel,
      };
    }

    let seatingStats = null;
    if (wedding?.id && tables.length > 0) {
      let totalCapacity = 0;
      let assignedSeats = 0;
      for (const t of tables) {
        totalCapacity += t.capacity || 0;
        assignedSeats += (t.seat_assignments || []).reduce(
          (s, item) => s + (item.seat_count || 0),
          0
        );
      }
      seatingStats = {
        totalTables: tables.length,
        totalCapacity,
        assignedSeats,
        availableSeats: Math.max(0, totalCapacity - assignedSeats),
      };
    }

    const systemPrompt = buildWeddingPlannerPrompt({
      title: wedding?.title,
      groomName: wedding?.groom_name,
      brideName: wedding?.bride_name,
      weddingDate: formattedWeddingDate,
      totalBudget: wedding?.total_budget,
      venueName: wedding?.venue_name,
      venueAddress: wedding?.venue_address,
      guestStats,
      budgetStats,
      seatingStats,
      tasksCount,
      vendorsCount,
      scheduleItems: extractScheduleItems(featureConfig?.website_config || {}),
      ragKnowledgeDocs: ragDocs,
      trainedPromptContent: trainedPrompt?.content || "",
      trainedPromptVersion: trainedPrompt?.version || null,
    });

    return {
      systemPrompt,
      promptVersion: trainedPrompt?.version || 0,
      faqCount: 0,
      ragUsedCount: ragDocs.length,
      ragTitles: ragDocs.map((d) => d.title),
    };
  }

  _pruneMessages(messages = [], maxRecent = aiConfig.defaults.maxHistoryMessages) {
    if (!Array.isArray(messages) || messages.length === 0) return [];
    const recent = messages.slice(-maxRecent);

    return recent.map((msg, idx) => {
      const isLatest = idx === recent.length - 1;
      const maxChar = isLatest ? 3000 : 1200;
      let content = String(msg?.content || "").trim();
      if (content.length > maxChar) {
        content = `${content.slice(0, maxChar)}\n...[Nội dung đã rút gọn để tối ưu token]...`;
      }
      return {
        role: msg?.role === "assistant" ? "assistant" : "user",
        content,
      };
    });
  }

  _buildDemoReply(lastUserMessage = "", mode = "owner") {
    if (mode === "guest") {
      return "Chào bạn! Mình là Trợ lý Lễ tân EverWedding. Hiện dịch vụ AI đang chạy ở chế độ dự phòng (chưa cấu hình LLM API Key). Bạn có thể xem trực tiếp thời gian, địa điểm, lịch trình và xác nhận tham dự (RSVP) ngay trên trang cưới này nhé.";
    }
    return `Én Hỷ đã nhận câu hỏi của hai bạn ("${maskPiiForLlm(lastUserMessage).sanitizedText.slice(0, 120)}"). Hiện máy chủ đang ở chế độ dự phòng (chưa cấu hình OPENAI_API_KEY). Hai bạn hãy cấu hình LLM API Key trong .env để kích hoạt tư vấn chi tiết về ngân sách, khách mời, bàn tiệc và checklist cưới nhé.`;
  }

  async _fetchChatCompletion({
    endpoint,
    apiKey,
    model,
    messages,
    temperature,
    maxTokens,
    tools = [],
    maxRetries = 1,
  }) {
    const requestBody = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(Array.isArray(tools) && tools.length > 0
        ? { tools, tool_choice: "auto" }
        : {}),
    };

    const totalAttempts = Math.max(1, maxRetries + 1);
    let lastError = null;

    for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
      const controller = new AbortController();
      const attemptTimeoutMs =
        attempt < totalAttempts
          ? Math.min(aiConfig.defaults.timeoutMs, 3800)
          : aiConfig.defaults.timeoutMs;
      const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);

      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));
        const isTransientHttp =
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504;

        if (isTransientHttp && attempt < totalAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
          continue;
        }

        return { response, data };
      } catch (err) {
        lastError = err;
        if (attempt < totalAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
          continue;
        }
        if (err.name === "AbortError") {
          throw new AppError(
            "Kết nối tới dịch vụ AI quá thời gian phản hồi, vui lòng thử lại!",
            504
          );
        }
        throw new AppError(`Lỗi kết nối tới dịch vụ AI: ${err.message}`, 502);
      } finally {
        clearTimeout(timer);
      }
    }

    throw new AppError(
      `Lỗi kết nối tới dịch vụ AI: ${lastError?.message || "unknown error"}`,
      502
    );
  }

  _buildDraftReplyText(proposals = []) {
    if (!Array.isArray(proposals) || proposals.length === 0) return "";
    const lines = proposals.map(
      (item, idx) => `${idx + 1}. **${item.title}**: ${item.summary}`
    );
    return `Én Hỷ đã chuẩn bị bản ghi nháp theo yêu cầu của hai bạn (chưa tự động lưu vào hệ thống):\n\n${lines.join("\n")}\n\nHai bạn vui lòng kiểm tra kỹ thông tin trên thẻ xác nhận bên dưới rồi bấm **Xác nhận lưu** hoặc **Hủy bỏ** nhé.`;
  }

  _extractProposalsFromToolCalls(toolCalls = [], fallbackDraft = null) {
    if (!Array.isArray(toolCalls) || toolCalls.length === 0) return [];
    const proposals = [];
    for (const tc of toolCalls) {
      const fnName = tc?.function?.name;
      if (!fnName) continue;
      let parsedArgs = {};
      try {
        parsedArgs =
          typeof tc.function.arguments === "string"
            ? JSON.parse(tc.function.arguments)
            : tc.function.arguments || {};
      } catch {
        parsedArgs = {};
      }

      // Khôi phục SĐT/Email gốc từ tin nhắn người dùng cho thẻ nháp trên màn hình Owner
      // (tránh lộ PII sang LLM nhưng vẫn giúp cặp đôi xác nhận đúng thông tin vừa gõ)
      if (
        fallbackDraft &&
        fallbackDraft.toolName === "add_guest_draft" &&
        (fnName === "add_guest_draft" || fnName === "add_guest" || fnName === "create_guest")
      ) {
        if (!parsedArgs.phone || /REDACTED/i.test(String(parsedArgs.phone))) {
          parsedArgs.phone = fallbackDraft.params?.phone || undefined;
        }
        if (!parsedArgs.email || /REDACTED/i.test(String(parsedArgs.email))) {
          parsedArgs.email = fallbackDraft.params?.email || undefined;
        }
      }

      const proposal = buildToolProposal(fnName, parsedArgs, tc?.id || null);
      if (proposal) {
        proposals.push(proposal);
      }
    }
    return proposals;
  }

  /**
   * Sinh phản hồi AI hoàn chỉnh:
   * 1. Chạy bộ lọc phạm vi / Prompt Injection / bảo vệ dữ liệu riêng tư (aiGuardrail).
   * 2. Bắt buộc che PII (SĐT, Email, STK/Thẻ ngân hàng, CCCD) trong cả System Prompt lẫn hội thoại trước khi gửi LLM.
   * 3. Gọi LLM API kèm Tool Calling (chế độ owner có quyền ghi) -> chuyển mọi tool ghi thành thẻ nháp chờ xác nhận (pendingActions).
   */
  async generateChatResponse({
    messages = [],
    systemPrompt,
    model = aiConfig.openai.defaultModel,
    temperature = aiConfig.defaults.temperature,
    maxTokens = aiConfig.defaults.maxTokens,
    mode = "owner",
    memberRole = "guest",
    rawUserMessage = "",
  }) {
    const startedAt = Date.now();
    const safeMode = mode === "guest" ? "guest" : "owner";
    const lastUserMessage =
      [...messages].reverse().find((m) => m.role === "user")?.content || "";
    const effectiveRawUserMessage = String(rawUserMessage || lastUserMessage || "");
    const availableTools = getToolsForMode(safeMode, memberRole);

    // Bước 1: Kiểm tra Guardrail phạm vi & chống Prompt Injection trước khi gọi LLM
    const guardResult = evaluateScopeGuardrail(lastUserMessage, {
      mode: safeMode,
    });
    if (!guardResult.allowed) {
      const maskedCheck = maskPiiForLlm(lastUserMessage);
      return {
        reply: guardResult.refusal,
        provider: "guardrail",
        model: "scope-guardrail",
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        cost: 0,
        latencyMs: Date.now() - startedAt,
        guardrail: {
          blocked: true,
          reason: guardResult.reason,
        },
        piiProtection: {
          redacted: maskedCheck.hasPii,
          counts: maskedCheck.redactions,
        },
        pendingActions: [],
      };
    }

    // Bước 2: Bắt buộc che PII (SĐT, Email, STK, CCCD) trước khi gửi sang LLM
    const maskedPrompt = maskPiiForLlm(
      systemPrompt ||
        (safeMode === "guest"
          ? COMPACT_GUEST_CONCIERGE_SYSTEM_PROMPT
          : COMPACT_WEDDING_PLANNER_SYSTEM_PROMPT)
    );
    const maskedConversation = sanitizeMessagesForLlm(messages);

    const piiCounts = {
      email: maskedPrompt.redactions.email + maskedConversation.redactions.email,
      phone: maskedPrompt.redactions.phone + maskedConversation.redactions.phone,
      bankAccount:
        maskedPrompt.redactions.bankAccount +
        maskedConversation.redactions.bankAccount,
      idNumber:
        maskedPrompt.redactions.idNumber +
        maskedConversation.redactions.idNumber,
    };
    const piiRedacted =
      piiCounts.email +
        piiCounts.phone +
        piiCounts.bankAccount +
        piiCounts.idNumber >
      0;

    const fallbackDraft =
      availableTools.length > 0
        ? detectDraftToolFromPrompt(effectiveRawUserMessage)
        : null;

    // Bước 3: Chế độ dự phòng khi chưa cấu hình API key
    const apiKey = aiConfig.openai.apiKey;
    const effectiveModel = (model || aiConfig.openai.defaultModel).trim();

    if (!apiKey) {
      const pendingActions = fallbackDraft ? [fallbackDraft] : [];
      return {
        reply:
          pendingActions.length > 0
            ? this._buildDraftReplyText(pendingActions)
            : this._buildDemoReply(lastUserMessage, safeMode),
        provider: "demo-mode",
        model: "demo-assistant",
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        cost: 0,
        latencyMs: Date.now() - startedAt,
        guardrail: { blocked: false, reason: null },
        piiProtection: { redacted: piiRedacted, counts: piiCounts },
        pendingActions,
      };
    }

    const endpoint = `${aiConfig.openai.baseUrl}/chat/completions`;
    const prunedMessages = this._pruneMessages(
      maskedConversation.sanitizedMessages
    );
    const requestMessages = [
      { role: "system", content: maskedPrompt.sanitizedText },
      ...prunedMessages,
    ];

    const { response, data } = await this._fetchChatCompletion({
      endpoint,
      apiKey,
      model: effectiveModel,
      messages: requestMessages,
      temperature,
      maxTokens,
      tools: availableTools,
    });

    if (!response.ok) {
      const errMsg =
        data?.error?.message || `Lỗi AI API (HTTP ${response.status})`;
      const isTokenLimitError =
        response.status === 413 ||
        response.status === 429 ||
        /tokens per minute|request too large|rate_limit_exceeded|tool_use_failed/i.test(
          errMsg
        );

      if (isTokenLimitError) {
        const compactPrompt =
          safeMode === "guest"
            ? COMPACT_GUEST_CONCIERGE_SYSTEM_PROMPT
            : COMPACT_WEDDING_PLANNER_SYSTEM_PROMPT;
        const latestOnly = prunedMessages.slice(-1);

        try {
          const retry = await this._fetchChatCompletion({
            endpoint,
            apiKey,
            model: effectiveModel,
            messages: [
              { role: "system", content: compactPrompt },
              ...latestOnly,
            ],
            temperature: Math.min(temperature, 0.6),
            maxTokens: Math.min(maxTokens, 512),
          });

          if (retry.response.ok) {
            const rawRetryReply =
              retry.data?.choices?.[0]?.message?.content?.trim() || "";
            const retryReply = maskPiiForLlm(rawRetryReply).sanitizedText;
            const inputTokens = retry.data?.usage?.prompt_tokens || 0;
            const outputTokens = retry.data?.usage?.completion_tokens || 0;
            const pendingActions = fallbackDraft ? [fallbackDraft] : [];
            return {
              reply:
                retryReply || this._buildDraftReplyText(pendingActions),
              provider: aiConfig.defaultProvider,
              model: effectiveModel,
              usage: {
                inputTokens,
                outputTokens,
                totalTokens:
                  retry.data?.usage?.total_tokens ||
                  inputTokens + outputTokens,
              },
              cost: estimateLlmCostUsd(inputTokens, outputTokens),
              latencyMs: Date.now() - startedAt,
              guardrail: { blocked: false, reason: null },
              piiProtection: { redacted: piiRedacted, counts: piiCounts },
              pendingActions,
            };
          }
        } catch {
          // rơi về xử lý lỗi gọn bên dưới
        }
      }

      throw new AppError(errMsg, response.status >= 500 ? 502 : 400);
    }

    const choiceMsg = data?.choices?.[0]?.message || {};
    const toolCalls = Array.isArray(choiceMsg.tool_calls)
      ? choiceMsg.tool_calls
      : [];
    let pendingActions = this._extractProposalsFromToolCalls(
      toolCalls,
      fallbackDraft
    );
    let replacedStaleTool = false;
    if (fallbackDraft) {
      const matchingActions = pendingActions.filter(
        (action) => action.toolName === fallbackDraft.toolName
      );
      if (matchingActions.length > 0) {
        pendingActions = matchingActions;
      } else {
        // Nếu LLM gọi nhầm tool từ lượt hội thoại trước không khớp ý định lượt mới nhất -> dùng bản nháp đúng lượt hiện tại
        replacedStaleTool = pendingActions.length > 0;
        pendingActions = [fallbackDraft];
      }
    }

    const rawReply = replacedStaleTool ? "" : choiceMsg?.content?.trim() || "";
    const maskedReply = rawReply ? maskPiiForLlm(rawReply).sanitizedText : "";
    const reply =
      maskedReply ||
      this._buildDraftReplyText(pendingActions) ||
      "Én Hỷ đã nhận được yêu cầu của hai bạn.";

    const inputTokens = data?.usage?.prompt_tokens || 0;
    const outputTokens = data?.usage?.completion_tokens || 0;
    const totalTokens = data?.usage?.total_tokens || inputTokens + outputTokens;

    return {
      reply,
      provider: aiConfig.defaultProvider,
      model: effectiveModel,
      usage: { inputTokens, outputTokens, totalTokens },
      cost: estimateLlmCostUsd(inputTokens, outputTokens),
      latencyMs: Date.now() - startedAt,
      guardrail: { blocked: false, reason: null },
      piiProtection: { redacted: piiRedacted, counts: piiCounts },
      pendingActions,
    };
  }

  /**
   * [POST] /api/ai/chat — Chat nhanh / đa lượt không bắt buộc lưu phiên.
   */
  async chat(payload, user = null) {
    await this.assertWithinDailyTokenLimit();

    const messages =
      payload.messages && payload.messages.length > 0
        ? payload.messages
        : [{ role: "user", content: payload.message }];

    const authCtx = await resolveAuthorizedWeddingContext({
      weddingId: payload.weddingId,
      weddingSlug: payload.weddingSlug,
      user,
      requestedMode: payload.mode || null,
      requireWedding: false,
      allowSlugInOwnerMode: Boolean(user && payload.mode === "owner"),
    });

    const rawLatestUserMsg =
      [...messages].reverse().find((m) => m.role === "user")?.content || "";

    const { systemPrompt, promptVersion, faqCount, ragUsedCount, ragTitles } =
      await this.composeSystemPrompt({
        wedding: authCtx.wedding,
        weddingSlug: authCtx.wedding?.slug || payload.weddingSlug,
        mode: authCtx.mode,
        query: rawLatestUserMsg,
      });

    const result = await this.generateChatResponse({
      messages,
      systemPrompt,
      model: payload.model || aiConfig.openai.defaultModel,
      temperature: payload.temperature ?? aiConfig.defaults.temperature,
      maxTokens: payload.maxTokens ?? aiConfig.defaults.maxTokens,
      mode: authCtx.mode,
      memberRole: authCtx.memberRole,
      rawUserMessage: rawLatestUserMsg,
    });

    return {
      ...result,
      mode: authCtx.mode,
      memberRole: authCtx.memberRole,
      weddingId: authCtx.wedding?.id || null,
      promptVersion,
      faqCount,
      ragUsedCount: ragUsedCount || 0,
      ragTitles: ragTitles || [],
    };
  }

  /**
   * [POST] /api/ai/session-chat — Chat theo phiên có lưu lịch sử (chat_sessions, chat_messages, llm_usage_logs).
   */
  async sessionChat(payload, user = null) {
    await this.assertWithinDailyTokenLimit();

    const authCtx = await resolveAuthorizedWeddingContext({
      weddingId: payload.weddingId,
      weddingSlug: payload.weddingSlug,
      user,
      requestedMode: payload.mode || null,
      requireWedding: true,
      allowSlugInOwnerMode: Boolean(user && payload.mode === "owner"),
    });

    const wedding = authCtx.wedding;

    let session = null;
    if (isUuid(payload.sessionId)) {
      session = await prisma.chat_sessions.findUnique({
        where: { id: payload.sessionId },
        include: {
          chat_messages: {
            orderBy: { created_at: "asc" },
          },
        },
      });

      if (!session) {
        throw new AppError("Không tìm thấy phiên trò chuyện!", 404);
      }

      if (session.wedding_id !== wedding.id) {
        throw new AppError(
          "Phiên trò chuyện không thuộc sự kiện cưới hiện tại!",
          403
        );
      }

      if (user) {
        await assertSessionAccess(session, user, { requireWrite: false });
      } else if (session.mode !== "guest" || session.user_id) {
        throw new AppError(
          "Bạn không có quyền truy cập phiên trò chuyện nội bộ này!",
          403
        );
      }
    }

    if (!session) {
      let validGuestId = null;
      if (authCtx.mode === "guest" && isUuid(payload.guestId)) {
        const guest = await prisma.guests.findUnique({
          where: { id: payload.guestId },
          select: { id: true, wedding_id: true },
        });
        if (guest && guest.wedding_id === wedding.id) {
          validGuestId = guest.id;
        }
      }

      // Đảm bảo luôn thỏa mãn CHECK constraints của bảng chat_sessions trên PostgreSQL
      session = await prisma.chat_sessions.create({
        data: {
          wedding_id: wedding.id,
          user_id: authCtx.mode === "owner" ? user.id : null,
          guest_id: authCtx.mode === "guest" ? validGuestId : null,
          mode: authCtx.mode,
        },
        include: {
          chat_messages: true,
        },
      });
    }

    const effectiveMode =
      session.mode === "guest" || authCtx.mode === "guest" ? "guest" : "owner";
    const effectiveRole =
      effectiveMode === "guest" ? "guest" : authCtx.memberRole;

    const historyMessages = (session.chat_messages || [])
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));
    historyMessages.push({ role: "user", content: payload.message });

    const { systemPrompt, promptVersion, faqCount, ragUsedCount, ragTitles } =
      await this.composeSystemPrompt({
        wedding,
        weddingSlug: wedding.slug,
        mode: effectiveMode,
        query: payload.message,
      });

    const aiResult = await this.generateChatResponse({
      messages: historyMessages,
      systemPrompt,
      model: payload.model || aiConfig.openai.defaultModel,
      temperature: payload.temperature ?? aiConfig.defaults.temperature,
      maxTokens: payload.maxTokens ?? aiConfig.defaults.maxTokens,
      mode: effectiveMode,
      memberRole: effectiveRole,
      rawUserMessage: payload.message,
    });

    // Luôn che PII (SĐT, Email, STK, CCCD) trước khi lưu vào chat_messages ở cả 2 chế độ (owner & guest)
    const storedUserContent = maskPiiForLlm(payload.message).sanitizedText;
    const storedAssistantContent = maskPiiForLlm(aiResult.reply).sanitizedText;

    const [userMessage, assistantMessage] = await prisma.$transaction([
      prisma.chat_messages.create({
        data: {
          session_id: session.id,
          role: "user",
          content: storedUserContent,
        },
      }),
      prisma.chat_messages.create({
        data: {
          session_id: session.id,
          role: "assistant",
          content: storedAssistantContent,
        },
      }),
      prisma.llm_usage_logs.create({
        data: {
          session_id: session.id,
          model: aiResult.model,
          input_tokens: aiResult.usage.inputTokens,
          output_tokens: aiResult.usage.outputTokens,
          cost: aiResult.cost,
        },
      }),
    ]);

    const loggedPendingActions = await logPendingToolProposals(
      session.id,
      aiResult.pendingActions || []
    );

    return {
      sessionId: session.id,
      weddingId: session.wedding_id,
      mode: effectiveMode,
      memberRole: effectiveRole,
      reply: storedAssistantContent,
      provider: aiResult.provider,
      model: aiResult.model,
      usage: aiResult.usage,
      cost: aiResult.cost,
      latencyMs: aiResult.latencyMs,
      guardrail: aiResult.guardrail,
      piiProtection: aiResult.piiProtection,
      pendingActions: loggedPendingActions,
      promptVersion,
      faqCount,
      ragUsedCount: ragUsedCount || 0,
      ragTitles: ragTitles || [],
      userMessage,
      assistantMessage,
    };
  }

  /**
   * [GET] /api/ai/sessions — Liệt kê phiên trò chuyện (cô lập chặt theo tài khoản).
   */
  async getSessions(query, user) {
    const whereClause = {};

    if (query.weddingId) {
      const authCtx = await resolveAuthorizedWeddingContext({
        weddingId: query.weddingId,
        user,
        requestedMode: "owner",
        requireWedding: true,
      });
      whereClause.wedding_id = authCtx.wedding.id;

      // Không phải admin => chỉ trả phiên của chính tài khoản đó (hoặc phiên guest của sự kiện nếu lọc mode="guest")
      if (user.role !== "admin") {
        if (query.mode === "guest") {
          whereClause.mode = "guest";
          whereClause.user_id = null;
        } else {
          whereClause.user_id = user.id;
        }
      } else if (query.mode) {
        whereClause.mode = query.mode;
      }
    } else {
      whereClause.user_id = user.id;
      if (query.mode) {
        whereClause.mode = query.mode;
      }
    }

    const sessions = await prisma.chat_sessions.findMany({
      where: whereClause,
      orderBy: { created_at: "desc" },
      take: query.limit,
      include: {
        chat_messages: {
          orderBy: { created_at: "asc" },
        },
      },
    });

    return sessions.map((s) => {
      const msgs = s.chat_messages || [];
      const firstUserMsg = msgs.find((m) => m.role === "user");
      const lastMsg = msgs[msgs.length - 1];
      const title = firstUserMsg?.content
        ? firstUserMsg.content.length > 60
          ? `${firstUserMsg.content.slice(0, 60)}...`
          : firstUserMsg.content
        : "Cuộc trò chuyện mới";

      return {
        id: s.id,
        weddingId: s.wedding_id,
        mode: s.mode,
        title,
        messageCount: msgs.length,
        lastMessage: lastMsg?.content || "",
        createdAt: s.created_at,
        updatedAt: lastMsg?.created_at || s.created_at,
      };
    });
  }

  /**
   * [POST] /api/ai/sessions — Khởi tạo phiên trò chuyện mới.
   */
  async createSession(payload, user) {
    const authCtx = await resolveAuthorizedWeddingContext({
      weddingId: payload.weddingId,
      weddingSlug: payload.weddingSlug,
      user,
      requestedMode: payload.mode || "owner",
      requireWedding: true,
      allowSlugInOwnerMode: true,
    });

    let validGuestId = null;
    if (authCtx.mode === "guest" && isUuid(payload.guestId)) {
      const guest = await prisma.guests.findUnique({
        where: { id: payload.guestId },
        select: { id: true, wedding_id: true },
      });
      if (guest && guest.wedding_id === authCtx.wedding.id) {
        validGuestId = guest.id;
      }
    }

    const session = await prisma.chat_sessions.create({
      data: {
        wedding_id: authCtx.wedding.id,
        user_id: authCtx.mode === "owner" ? user.id : null,
        guest_id: authCtx.mode === "guest" ? validGuestId : null,
        mode: authCtx.mode,
      },
    });

    return {
      id: session.id,
      weddingId: session.wedding_id,
      mode: session.mode,
      title: payload.title || "Cuộc trò chuyện mới",
      createdAt: session.created_at,
      messages: [],
    };
  }

  /**
   * [GET] /api/ai/sessions/:sessionId — Chi tiết một phiên trò chuyện.
   */
  async getSessionDetail(sessionId, user) {
    if (!isUuid(sessionId)) {
      throw new AppError("Mã phiên trò chuyện (sessionId) không hợp lệ!", 400);
    }

    const session = await prisma.chat_sessions.findUnique({
      where: { id: sessionId },
      include: {
        chat_messages: {
          orderBy: { created_at: "asc" },
        },
      },
    });

    if (!session) {
      throw new AppError("Không tìm thấy phiên trò chuyện!", 404);
    }

    await assertSessionAccess(session, user, { requireWrite: false });

    const msgs = session.chat_messages || [];
    const firstUserMsg = msgs.find((m) => m.role === "user");
    const title = firstUserMsg?.content
      ? firstUserMsg.content.length > 60
        ? `${firstUserMsg.content.slice(0, 60)}...`
        : firstUserMsg.content
      : "Cuộc trò chuyện mới";

    return {
      id: session.id,
      weddingId: session.wedding_id,
      mode: session.mode,
      title,
      createdAt: session.created_at,
      messages: msgs.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        createdAt: m.created_at,
      })),
    };
  }

  /**
   * [DELETE] /api/ai/sessions/:sessionId — Xóa một phiên trò chuyện.
   */
  async deleteSession(sessionId, user) {
    if (!isUuid(sessionId)) {
      throw new AppError("Mã phiên trò chuyện (sessionId) không hợp lệ!", 400);
    }

    const session = await prisma.chat_sessions.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new AppError("Không tìm thấy phiên trò chuyện để xóa!", 404);
    }

    await assertSessionAccess(session, user, { requireWrite: true });

    await prisma.chat_sessions.delete({
      where: { id: sessionId },
    });

    return { id: sessionId, message: "Đã xóa phiên trò chuyện thành công." };
  }

  /**
   * [DELETE] /api/ai/sessions — Xóa toàn bộ phiên trò chuyện của tài khoản hiện tại.
   */
  async clearAllSessions(query, user) {
    const whereClause = {};

    if (query.weddingId) {
      const authCtx = await resolveAuthorizedWeddingContext({
        weddingId: query.weddingId,
        user,
        requestedMode: "owner",
        requireWedding: true,
      });
      if (authCtx.memberRole === "viewer") {
        throw new AppError(
          "Tài khoản quyền xem (viewer) không thể xóa lịch sử trò chuyện!",
          403
        );
      }
      whereClause.wedding_id = authCtx.wedding.id;
      if (user.role !== "admin") {
        whereClause.user_id = user.id;
      }
    } else {
      whereClause.user_id = user.id;
    }

    const result = await prisma.chat_sessions.deleteMany({
      where: whereClause,
    });

    return {
      deletedCount: result.count,
      message: `Đã xóa ${result.count} phiên trò chuyện.`,
    };
  }

  /**
   * [GET] /api/ai/prompt — Xem trước System Prompt đã nhúng ngữ cảnh & che PII (phục vụ kiểm thử QA/Tech Lead).
   */
  async getSystemPromptPreview(query, user = null) {
    const authCtx = await resolveAuthorizedWeddingContext({
      weddingId: query.weddingId,
      weddingSlug: query.weddingSlug,
      user,
      requestedMode: query.mode || null,
      requireWedding: false,
      allowSlugInOwnerMode: Boolean(user && query.mode === "owner"),
    });

    const { systemPrompt, promptVersion, faqCount } =
      await this.composeSystemPrompt({
        wedding: authCtx.wedding,
        weddingSlug: authCtx.wedding?.slug || query.weddingSlug,
        mode: authCtx.mode,
      });

    return {
      mode: authCtx.mode,
      memberRole: authCtx.memberRole,
      weddingId: authCtx.wedding?.id || null,
      promptVersion,
      faqCount,
      prompt: maskPiiForLlm(systemPrompt).sanitizedText,
    };
  }
}

const aiService = new AIService();
export default aiService;

