import prisma from "../config/db.js";
import { maskPiiForLlm } from "./aiGuardrail.js";
import AppError from "../utils/AppError.js";

/**
 * EW-91: Dịch vụ quản trị System Prompt, Kho tri thức cưới hỏi (RAG) & Xuất Dataset JSONL cho Admin.
 * - Quản lý phiên bản System Prompt trên bảng `chatbot_prompts` theo từng chế độ (`owner` | `guest`).
 * - Quản lý Kho tri thức cưới hỏi trên bảng `ai_knowledge_docs` (tự khởi tạo bảng & seed tri thức nền EverWedding).
 * - Tích hợp truy xuất RAG trực tiếp vào `aiService.composeSystemPrompt` (có cache TTL 30 giây).
 * - Xuất tập dữ liệu hội thoại & tri thức chuẩn OpenAI/LoRA `.jsonl` đã che PII tuân thủ Luật BVDLCN 2025.
 */

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id).trim())) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
  return String(id).trim();
};

const DEFAULT_KNOWLEDGE_SEED = [
  {
    title: "Nghi lễ cưới hỏi Việt Nam (Dạm ngõ, Ăn hỏi, Rước dâu)",
    category: "wedding_etiquette",
    mode: "owner",
    keywords:
      "dam ngo an hoi ruoc dau trap le vat phong tuc gia tien bac trung nam nghi le",
    content:
      "Quy trình cưới truyền thống Việt Nam gồm 3 mốc chính: (1) Lễ Dạm ngõ gặp mặt hai gia đình thống nhất ngày cưới và sính lễ; (2) Lễ Ăn hỏi/Đính hôn trao mâm quả (miền Bắc thường 5/7/9 tráp lẻ, miền Nam 6/8 tráp chẵn); (3) Lễ Vu Quy/Thành Hôn rước dâu, thắp hương gia tiên và tiệc báo hỷ chiêu đãi khách.",
  },
  {
    title: "Tỷ lệ phân bổ ngân sách cưới chuẩn & Cảnh báo vượt hạn mức",
    category: "wedding_etiquette",
    mode: "owner",
    keywords:
      "ngan sach chi phi du toan phan bo tien cuoi nha hang vay chup anh du phong 85% 100%",
    content:
      "Công thức phân bổ an toàn: Tiệc cưới & Địa điểm 45-50%; Chụp ảnh & Phóng sự 10-15%; Trang phục & Trang điểm 10-12%; Trang trí tiệc & Gia tiên 10%; Nhẫn cưới & Lễ vật 5-8%; Thiệp cưới & Quà cảm ơn 3-5%; Quỹ dự phòng bắt buộc 5-10%. Trên EverWedding, hệ thống tự động cảnh báo khi chi tiêu chạm mốc 85% và vượt 100% hạn mức.",
  },
  {
    title: "Hướng dẫn quản lý khách mời, phân nhóm & Nhập/Xuất Excel",
    category: "everwedding_guide",
    mode: "owner",
    keywords:
      "khach moi excel nhap xuat rsvp nhom khach them khach moi thu moi smtp",
    content:
      "Tại mục Danh sách khách mời (Guest List), cặp đôi có thể tải file Excel mẫu 2 sheet, nhập hàng loạt khách mời từ .xlsx, lọc theo nhóm nhà trai/nhà gái và trạng thái RSVP (Tham dự, Từ chối, Chờ phản hồi), đồng thời gửi thư mời HTML kèm mã thiệp riêng qua Gmail SMTP.",
  },
  {
    title: "Hướng dẫn Sơ đồ bàn tiệc thông minh & Ràng buộc sức chứa",
    category: "everwedding_guide",
    mode: "owner",
    keywords:
      "so do ban tiec xep ban chuyen ban them ban ghe suc chua ban vip",
    content:
      "Trong mục Sơ đồ bàn tiệc (Seating Chart), cặp đôi có thể tạo bàn tròn/bàn dài với sức chứa tùy chỉnh, kéo thả tọa độ và xếp khách vào từng bàn. Hệ thống tự động kiểm tra sức chứa chống xếp quá số ghế của bàn và thống kê ghế trống theo thời gian thực.",
  },
  {
    title: "Bộ sưu tập 5 mẫu thiệp cưới 3D (N00 - N04) & Album ảnh Cloudinary",
    category: "everwedding_guide",
    mode: "owner",
    keywords:
      "thiep dien tu mau thiep n00 n01 n02 n03 n04 3d ruy bang song hy cloudinary album anh",
    content:
      "EverWedding cung cấp 5 mẫu thiệp số tương tác 3D: N00 Ngoại Cảnh Biển, N01 Song Hỷ Truyền Thống, N02 Tạp Chí Minimalist, N03 Vòm Hoa Botanical và N04 Ruy-băng Xanh Navy. Album ảnh Cloudinary hỗ trợ khách mời tải ảnh lên trạng thái chờ duyệt (is_approved) để cô dâu chú rể kiểm duyệt trước khi hiển thị công khai.",
  },
  {
    title: "Hộp quà mừng VietQR & Sổ vàng mừng cưới",
    category: "everwedding_guide",
    mode: "all",
    keywords:
      "qua mung tien mung vietqr so vang mung cuoi tai khoan ngan hang cam on",
    content:
      "Tính năng Quà mừng (Registry) cho phép cài đặt mã VietQR cho nhà trai/nhà gái để khách ở xa gửi lời chúc và quà mừng thuận tiện. Trên trang công khai, hệ thống chỉ hiển thị lời chúc đã duyệt và ẩn hoàn toàn số tiền mừng để bảo vệ riêng tư.",
  },
  {
    title: "Bảng giá các gói dịch vụ EverWedding (Free / Pro / VIP)",
    category: "pricing",
    mode: "all",
    keywords:
      "gia goi dich vu free pro vip mien phi thanh toan nang cap ma uu dai",
    content:
      "EverWedding có 3 gói dịch vụ: Gói Free (khởi tạo website cưới & quản lý khách mời cơ bản), Gói Pro (mở khóa trọn bộ 5 mẫu thiệp 3D, gửi email hàng loạt, Hộp quà VietQR và AI trợ lý đầy đủ), Gói VIP (tăng hạn mức album ảnh Cloudinary, hỗ trợ ưu tiên và quản trị nhiều cộng tác viên).",
  },
  {
    title: "Hướng dẫn khách mời xác nhận tham dự (RSVP) & Quy định trang cưới",
    category: "faq",
    mode: "guest",
    keywords:
      "xac nhan tham du rsvp khach moi an chay di ung nguoi di cung gui xe dresscode",
    content:
      "Khách mời có thể mở biểu mẫu RSVP trực tiếp trên trang cưới công khai (/w/:slug) hoặc đường dẫn thiệp cá nhân để xác nhận tham dự, điền số người đi cùng, yêu cầu khẩu phần ăn/dị ứng và gửi lời chúc phúc tới cô dâu chú rể.",
  },
];

let knowledgeTableEnsured = false;
let knowledgeSeedChecked = false;
const TRAINING_CACHE_TTL_MS = 30_000;
const activePromptCache = new Map();
const activeKnowledgeCache = new Map();

export function invalidatePromptCache() {
  activePromptCache.clear();
}

export function invalidateKnowledgeCache() {
  activeKnowledgeCache.clear();
}

function normalizeText(str = "") {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function writeAdminAuditLog({ actorId, action, entityType, entityId, oldValue = null, newValue = null }) {
  try {
    await prisma.audit_logs.create({
      data: {
        actor_id: actorId || null,
        action,
        entity_type: entityType,
        entity_id: entityId || null,
        old_value: oldValue,
        new_value: newValue,
      },
    });
  } catch {
    // Không chặn luồng chính nếu ghi audit_logs gặp sự cố phụ
  }
}

/**
 * Đảm bảo bảng `ai_knowledge_docs` tồn tại trên PostgreSQL và có sẵn 8 tài liệu tri thức cưới hỏi nền tảng.
 */
export async function ensureKnowledgeTableReady(seedOwnerId = null) {
  if (!knowledgeTableEnsured) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS ai_knowledge_docs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title VARCHAR(255) NOT NULL,
        category VARCHAR(50) NOT NULL DEFAULT 'faq',
        mode VARCHAR(10) NOT NULL DEFAULT 'all',
        keywords TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_by UUID NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    knowledgeTableEnsured = true;
  }

  if (knowledgeSeedChecked) return;

  const countRows = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM ai_knowledge_docs`
  );
  const total = Number(countRows?.[0]?.total || 0);

  if (total === 0) {
    for (const item of DEFAULT_KNOWLEDGE_SEED) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO ai_knowledge_docs (title, category, mode, keywords, content, is_active, created_by)
         VALUES ($1, $2, $3, $4, $5, true, $6::uuid)`,
        item.title,
        item.category,
        item.mode,
        item.keywords,
        item.content,
        seedOwnerId || null
      );
    }
  }
  knowledgeSeedChecked = true;
}

/**
 * Đọc System Prompt đang kích hoạt từ `chatbot_prompts` theo chế độ (`owner` | `guest`) với cache 30s.
 */
export async function getActiveTrainedPrompt(mode = "owner") {
  const safeMode = mode === "guest" ? "guest" : "owner";
  const cached = activePromptCache.get(safeMode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const active = await prisma.chatbot_prompts.findFirst({
      where: { mode: safeMode, is_active: true },
      orderBy: { version: "desc" },
      select: { id: true, mode: true, version: true, content: true, is_active: true },
    });
    const val = active || null;
    activePromptCache.set(safeMode, {
      value: val,
      expiresAt: Date.now() + TRAINING_CACHE_TTL_MS,
    });
    return val;
  } catch {
    return null;
  }
}

const VI_STOP_WORDS = new Set([
  "cho", "toi", "minh", "ban", "em", "anh", "chi", "hoi", "ve", "trong", "cua",
  "cac", "nhung", "mot", "hai", "la", "gi", "co", "khong", "duoc", "voi", "va",
  "de", "khi", "hay", "nhu", "the", "nao", "nay", "kia", "do", "day", "tai",
  "sao", "thi", "ma", "tu", "den", "ra", "vao", "len", "xuong", "can", "muon",
  "giup", "xin", "vui", "long", "ke", "hoach",
]);

/**
 * Truy xuất tối đa `limit` tài liệu tri thức phù hợp nhất từ `ai_knowledge_docs` cho RAG.
 */
export async function retrieveRelevantKnowledge(query = "", mode = "owner", limit = 3) {
  await ensureKnowledgeTableReady();
  const safeMode = mode === "guest" ? "guest" : "owner";
  const safeLimit = Math.max(1, Math.min(10, Number(limit) || 3));

  let rows;
  const cached = activeKnowledgeCache.get(safeMode);
  if (cached && cached.expiresAt > Date.now()) {
    rows = cached.value;
  } else {
    rows = await prisma.$queryRawUnsafe(
      `SELECT id, title, category, mode, keywords, content
       FROM ai_knowledge_docs
       WHERE is_active = true AND (mode = 'all' OR mode = $1)
       ORDER BY updated_at DESC`,
      safeMode
    );
    activeKnowledgeCache.set(safeMode, {
      value: rows,
      expiresAt: Date.now() + TRAINING_CACHE_TTL_MS,
    });
  }

  if (!rows.length) return [];

  const qNorm = normalizeText(query);
  const rawTokens = qNorm.split(" ").filter((t) => t.length >= 2);
  const meaningfulTokens = rawTokens.filter((t) => !VI_STOP_WORDS.has(t));
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;
  if (tokens.length === 0) {
    return rows.slice(0, Math.min(2, safeLimit)).map((doc) => ({ ...doc, score: 1 }));
  }

  const scored = rows
    .map((doc) => {
      const titleNorm = normalizeText(doc.title);
      const kwNorm = normalizeText(doc.keywords);
      const kwSet = new Set(kwNorm.split(" ").filter(Boolean));
      const contentNorm = normalizeText(doc.content);

      let score = 0;
      if (qNorm.length >= 4 && (titleNorm.includes(qNorm) || contentNorm.includes(qNorm))) {
        score += 6;
      }
      for (const tok of tokens) {
        if (kwSet.has(tok)) score += 6;
        else if (kwNorm.includes(tok)) score += 3;
        if (titleNorm.includes(tok)) score += 3;
        if (contentNorm.includes(tok)) score += 1;
      }
      return { ...doc, score };
    })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, safeLimit);
}

/**
 * [GET] /api/ai/training/prompts — Liệt kê lịch sử phiên bản System Prompt.
 */
export async function listPromptVersions(mode) {
  const where = mode && ["owner", "guest"].includes(mode) ? { mode } : {};
  return prisma.chatbot_prompts.findMany({
    where,
    orderBy: [{ mode: "asc" }, { version: "desc" }],
    include: {
      users: { select: { id: true, email: true, full_name: true } },
    },
  });
}

/**
 * [POST] /api/ai/training/prompts — Tạo phiên bản System Prompt mới (tự tăng version & tùy chọn kích hoạt ngay).
 */
export async function createPromptVersion({
  mode = "owner",
  content,
  activate = true,
  userId,
}) {
  const safeMode = mode === "guest" ? "guest" : "owner";
  const cleanContent = String(content || "").trim();
  if (!cleanContent) {
    throw new AppError("Nội dung System Prompt không được để trống!", 400);
  }

  let creatorId = userId;
  if (!creatorId) {
    const adminUser = await prisma.user.findFirst({
      where: { role: "admin" },
      select: { id: true },
    });
    creatorId = adminUser?.id;
  }
  if (!creatorId) {
    throw new AppError("Không xác định được tài khoản Quản trị viên tạo prompt!", 400);
  }

  const latest = await prisma.chatbot_prompts.findFirst({
    where: { mode: safeMode },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const nextVersion = (latest?.version || 0) + 1;

  const created = await prisma.$transaction(async (tx) => {
    if (activate) {
      await tx.chatbot_prompts.updateMany({
        where: { mode: safeMode, is_active: true },
        data: { is_active: false },
      });
    }
    return tx.chatbot_prompts.create({
      data: {
        created_by: creatorId,
        mode: safeMode,
        content: cleanContent,
        version: nextVersion,
        is_active: Boolean(activate),
      },
      include: {
        users: { select: { id: true, email: true, full_name: true } },
      },
    });
  });

  invalidatePromptCache();
  await writeAdminAuditLog({
    actorId: creatorId,
    action: "CREATE_AI_PROMPT",
    entityType: "chatbot_prompt",
    entityId: created.id,
    newValue: { mode: safeMode, version: created.version, is_active: created.is_active },
  });

  return created;
}

/**
 * [PATCH] /api/ai/training/prompts/:id/activate — Chuyển phiên bản System Prompt đang chạy.
 */
export async function activatePromptVersion(id, actorId = null) {
  const cleanId = assertValidUuid(id, "ID phiên bản prompt");
  const target = await prisma.chatbot_prompts.findUnique({
    where: { id: cleanId },
  });
  if (!target) {
    throw new AppError("Không tìm thấy phiên bản System Prompt!", 404);
  }

  await prisma.$transaction([
    prisma.chatbot_prompts.updateMany({
      where: { mode: target.mode, is_active: true },
      data: { is_active: false },
    }),
    prisma.chatbot_prompts.update({
      where: { id: cleanId },
      data: { is_active: true },
    }),
  ]);

  invalidatePromptCache();
  const updated = await prisma.chatbot_prompts.findUnique({
    where: { id: cleanId },
    include: {
      users: { select: { id: true, email: true, full_name: true } },
    },
  });

  await writeAdminAuditLog({
    actorId,
    action: "ACTIVATE_AI_PROMPT",
    entityType: "chatbot_prompt",
    entityId: cleanId,
    oldValue: { is_active: target.is_active },
    newValue: { mode: target.mode, version: target.version, is_active: true },
  });

  return updated;
}

/**
 * [GET] /api/ai/training/knowledge — Liệt kê kho tri thức cưới hỏi (RAG).
 */
export async function listKnowledgeDocs({ category, mode, search } = {}) {
  await ensureKnowledgeTableReady();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, title, category, mode, keywords, content, is_active, created_at, updated_at
     FROM ai_knowledge_docs
     ORDER BY is_active DESC, updated_at DESC`
  );

  return rows.filter((doc) => {
    if (category && category !== "all" && doc.category !== category) return false;
    if (mode && mode !== "all" && doc.mode !== mode) return false;
    if (search && String(search).trim()) {
      const q = normalizeText(search);
      const hay = `${normalizeText(doc.title)} ${normalizeText(doc.keywords)} ${normalizeText(doc.content)}`;
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * [POST] /api/ai/training/knowledge — Bổ sung tài liệu vào kho tri thức cưới hỏi.
 */
export async function createKnowledgeDoc({
  title,
  category = "faq",
  mode = "all",
  keywords = "",
  content,
  is_active = true,
  userId = null,
}) {
  await ensureKnowledgeTableReady(userId);
  const cleanTitle = String(title || "").trim();
  const cleanContent = String(content || "").trim();
  if (!cleanTitle || !cleanContent) {
    throw new AppError("Vui lòng nhập đầy đủ Tiêu đề và Nội dung tri thức!", 400);
  }
  const safeMode = ["all", "owner", "guest"].includes(mode) ? mode : "all";
  const rows = await prisma.$queryRawUnsafe(
    `INSERT INTO ai_knowledge_docs (title, category, mode, keywords, content, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::uuid)
     RETURNING id, title, category, mode, keywords, content, is_active, created_at, updated_at`,
    cleanTitle.slice(0, 255),
    String(category || "faq").slice(0, 50),
    safeMode,
    String(keywords || "").trim(),
    cleanContent,
    Boolean(is_active),
    userId || null
  );

  invalidateKnowledgeCache();
  await writeAdminAuditLog({
    actorId: userId,
    action: "CREATE_AI_KNOWLEDGE",
    entityType: "ai_knowledge_doc",
    entityId: rows[0]?.id,
    newValue: { title: rows[0]?.title, category: rows[0]?.category, mode: safeMode },
  });

  return rows[0];
}

/**
 * [PATCH] /api/ai/training/knowledge/:id — Cập nhật hoặc bật/tắt tài liệu tri thức.
 */
export async function updateKnowledgeDoc(id, payload = {}, actorId = null) {
  const cleanId = assertValidUuid(id, "ID tài liệu tri thức");
  await ensureKnowledgeTableReady();

  const existingRows = await prisma.$queryRawUnsafe(
    `SELECT id, title, category, mode, keywords, content, is_active
     FROM ai_knowledge_docs WHERE id = $1::uuid LIMIT 1`,
    cleanId
  );
  if (!existingRows.length) {
    throw new AppError("Không tìm thấy tài liệu tri thức!", 404);
  }

  const cur = existingRows[0];
  const nextTitle =
    payload.title !== undefined ? String(payload.title).trim().slice(0, 255) : cur.title;
  const nextCategory =
    payload.category !== undefined ? String(payload.category).trim().slice(0, 50) : cur.category;
  const nextMode =
    payload.mode !== undefined && ["all", "owner", "guest"].includes(payload.mode)
      ? payload.mode
      : cur.mode;
  const nextKeywords =
    payload.keywords !== undefined ? String(payload.keywords).trim() : cur.keywords;
  const nextContent =
    payload.content !== undefined ? String(payload.content).trim() : cur.content;
  const nextActive =
    payload.is_active !== undefined ? Boolean(payload.is_active) : cur.is_active;

  if (!nextTitle || !nextContent) {
    throw new AppError("Tiêu đề và Nội dung tri thức không được để trống!", 400);
  }

  const updated = await prisma.$queryRawUnsafe(
    `UPDATE ai_knowledge_docs
     SET title = $1, category = $2, mode = $3, keywords = $4, content = $5, is_active = $6, updated_at = NOW()
     WHERE id = $7::uuid
     RETURNING id, title, category, mode, keywords, content, is_active, created_at, updated_at`,
    nextTitle,
    nextCategory,
    nextMode,
    nextKeywords,
    nextContent,
    nextActive,
    cleanId
  );

  invalidateKnowledgeCache();
  await writeAdminAuditLog({
    actorId,
    action: "UPDATE_AI_KNOWLEDGE",
    entityType: "ai_knowledge_doc",
    entityId: cleanId,
    oldValue: { title: cur.title, is_active: cur.is_active },
    newValue: { title: nextTitle, category: nextCategory, mode: nextMode, is_active: nextActive },
  });

  return updated[0];
}

/**
 * [DELETE] /api/ai/training/knowledge/:id — Xóa tài liệu khỏi kho tri thức.
 */
export async function deleteKnowledgeDoc(id, actorId = null) {
  const cleanId = assertValidUuid(id, "ID tài liệu tri thức");
  await ensureKnowledgeTableReady();

  const deleted = await prisma.$queryRawUnsafe(
    `DELETE FROM ai_knowledge_docs WHERE id = $1::uuid RETURNING id, title`,
    cleanId
  );
  if (!deleted.length) {
    throw new AppError("Không tìm thấy tài liệu tri thức để xóa!", 404);
  }

  invalidateKnowledgeCache();
  await writeAdminAuditLog({
    actorId,
    action: "DELETE_AI_KNOWLEDGE",
    entityType: "ai_knowledge_doc",
    entityId: cleanId,
    oldValue: { title: deleted[0].title },
  });

  return { id: cleanId, message: "Đã xóa tài liệu tri thức thành công." };
}

/**
 * [GET] /api/ai/training/export-jsonl — Xuất dữ liệu tri thức RAG + lịch sử hội thoại dạng JSONL (đã che PII).
 */
export async function exportTrainingDatasetJsonl({
  mode = "all",
  includeKnowledge = true,
  includeConversations = true,
  limit = 100,
} = {}) {
  await ensureKnowledgeTableReady();
  const safeMode = ["all", "owner", "guest"].includes(mode) ? mode : "all";
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));

  const [ownerPrompt, guestPrompt, docs, sessions] = await Promise.all([
    getActiveTrainedPrompt("owner"),
    getActiveTrainedPrompt("guest"),
    includeKnowledge ? listKnowledgeDocs() : Promise.resolve([]),
    includeConversations
      ? prisma.chat_sessions.findMany({
          where: safeMode === "all" ? {} : { mode: safeMode },
          take: safeLimit,
          orderBy: { created_at: "desc" },
          include: { chat_messages: { orderBy: { created_at: "asc" } } },
        })
      : Promise.resolve([]),
  ]);

  const ownerSystem = maskPiiForLlm(
    ownerPrompt?.content ||
      "Bạn là Trợ lý Kế hoạch Cưới EverWedding AI đồng hành cùng cặp đôi lập kế hoạch cưới."
  ).sanitizedText;
  const guestSystem = maskPiiForLlm(
    guestPrompt?.content ||
      "Bạn là Trợ lý Lễ tân EverWedding AI hỗ trợ khách mời 24/7 trên trang cưới công khai."
  ).sanitizedText;

  const lines = [];
  let knowledgeSamples = 0;
  let conversationSamples = 0;

  if (includeKnowledge) {
    const activeDocs = docs.filter((d) => {
      if (!d.is_active) return false;
      if (safeMode === "all") return true;
      return d.mode === "all" || d.mode === safeMode;
    });

    for (const doc of activeDocs) {
      const sys = doc.mode === "guest" ? guestSystem : ownerSystem;
      lines.push(
        JSON.stringify({
          messages: [
            { role: "system", content: sys },
            {
              role: "user",
              content: `Hãy giải đáp hoặc hướng dẫn chi tiết về: ${maskPiiForLlm(doc.title).sanitizedText}`,
            },
            {
              role: "assistant",
              content: maskPiiForLlm(doc.content).sanitizedText,
            },
          ],
        })
      );
      knowledgeSamples += 1;
    }
  }

  if (includeConversations) {
    for (const s of sessions) {
      const msgs = (s.chat_messages || []).filter(
        (m) => m.content && String(m.content).trim()
      );
      if (msgs.length < 2) continue;

      const sys = s.mode === "guest" ? guestSystem : ownerSystem;
      const conversation = [{ role: "system", content: sys }];

      for (const m of msgs) {
        const cleanText = maskPiiForLlm(String(m.content).trim()).sanitizedText;
        if (!cleanText) continue;
        conversation.push({
          role: m.role === "assistant" ? "assistant" : "user",
          content: cleanText,
        });
      }

      if (
        conversation.length >= 3 &&
        conversation[conversation.length - 1].role === "assistant"
      ) {
        lines.push(JSON.stringify({ messages: conversation }));
        conversationSamples += 1;
      }
    }
  }

  return {
    mode: safeMode,
    totalSamples: lines.length,
    knowledgeSamples,
    conversationSamples,
    exportedAt: new Date().toISOString(),
    piiSanitized: true,
    jsonl: lines.join("\n"),
  };
}

const aiTrainingService = {
  ensureKnowledgeTableReady,
  getActiveTrainedPrompt,
  retrieveRelevantKnowledge,
  listPromptVersions,
  createPromptVersion,
  activatePromptVersion,
  listKnowledgeDocs,
  createKnowledgeDoc,
  updateKnowledgeDoc,
  deleteKnowledgeDoc,
  exportTrainingDatasetJsonl,
  invalidatePromptCache,
  invalidateKnowledgeCache,
};

export default aiTrainingService;
