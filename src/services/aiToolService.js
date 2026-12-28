import prisma from "../config/db.js";
import budgetRepository from "../repositories/budgetRepository.js";
import budgetService from "./budgetService.js";
import guestService from "./guestService.js";
import taskService from "./taskService.js";
import weddingService from "./weddingService.js";
import { maskPiiForLlm } from "./aiGuardrail.js";
import {
  assertSessionAccess,
  isUuid,
  resolveAuthorizedWeddingContext,
} from "./aiService.js";
import { validateAndNormalizePhone } from "../utils/phoneValidator.js";
import { recordAuditLog } from "../utils/auditLogger.js";
import AppError from "../utils/AppError.js";

/**
 * EW-90: Cơ chế Tool Calling (Draft & Confirm) cho Chatbot AI EverWedding.
 * - Chỉ hoạt động ở chế độ Trợ lý cặp đôi (mode = "owner") với vai trò có quyền ghi (owner, editor, admin).
 * - Mọi thao tác ghi đều tạo bản ghi nháp (pendingActions) dưới dạng thẻ xác nhận ở FE.
 * - Chỉ thực thi ghi thật vào CSDL khi người dùng xác nhận rõ ràng (confirmedByUser = true) qua POST /api/ai/tools/execute.
 * - Mọi lượt đề xuất, xác nhận, hủy bỏ hoặc lỗi đều được ghi vết vào bảng `chat_tool_logs` (đã che PII đầu vào).
 */

const WRITE_ROLES = new Set(["owner", "editor", "admin"]);

const TOOL_ALIASES = {
  add_guest_draft: "add_guest_draft",
  add_guest: "add_guest_draft",
  create_guest: "add_guest_draft",
  add_expense_draft: "add_expense_draft",
  add_expense: "add_expense_draft",
  create_expense: "add_expense_draft",
  update_wedding_draft: "update_wedding_draft",
  update_wedding: "update_wedding_draft",
  update_wedding_info: "update_wedding_draft",
  add_task_draft: "add_task_draft",
  add_task: "add_task_draft",
  create_task: "add_task_draft",
};

const TOOL_META = {
  add_guest_draft: {
    actionType: "ADD_GUEST",
    domain: "guests",
    title: "Đề xuất thêm khách mời (Chờ xác nhận)",
    riskLevel: "normal",
  },
  add_expense_draft: {
    actionType: "ADD_EXPENSE",
    domain: "budgets",
    title: "Đề xuất thêm khoản chi nháp (Chờ xác nhận)",
    riskLevel: "normal",
  },
  update_wedding_draft: {
    actionType: "UPDATE_WEDDING",
    domain: "weddings",
    title: "Đề xuất cập nhật hồ sơ sự kiện (Chờ xác nhận)",
    riskLevel: "high",
  },
  add_task_draft: {
    actionType: "ADD_TASK",
    domain: "tasks",
    title: "Đề xuất thêm đầu việc Checklist (Chờ xác nhận)",
    riskLevel: "normal",
  },
};

export const OWNER_TOOL_SPECS = [
  {
    type: "function",
    function: {
      name: "add_guest_draft",
      description:
        "Đề xuất thêm một khách mời mới vào danh sách đám cưới dưới dạng thẻ bản nháp chờ cặp đôi xác nhận (KHÔNG tự lưu cho tới khi người dùng bấm Xác nhận).",
      parameters: {
        type: "object",
        properties: {
          full_name: {
            type: "string",
            description: "Họ và tên khách mời cần thêm",
          },
          phone: {
            type: "string",
            description: "Số điện thoại khách mời (tùy chọn)",
          },
          email: {
            type: "string",
            description: "Email khách mời (tùy chọn)",
          },
          group_name: {
            type: "string",
            description:
              "Tên nhóm khách mời (ví dụ: Nhà trai, Nhà gái, Bạn đại học, Đồng nghiệp)",
          },
          max_companions: {
            type: "integer",
            description: "Số người đi cùng tối đa (mặc định 0)",
          },
        },
        required: ["full_name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_expense_draft",
      description:
        "Đề xuất thêm một khoản chi tiêu/đặt cọc nháp vào sổ ngân sách cưới dưới dạng thẻ xác nhận (KHÔNG tự lưu cho tới khi người dùng bấm Xác nhận).",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Tên khoản chi tiêu hoặc đặt cọc (ví dụ: Đặt cọc trang điểm cô dâu)",
          },
          category_name: {
            type: "string",
            description:
              "Tên hạng mục ngân sách (ví dụ: Nhà hàng & Tiệc cưới, Trang phục & Làm đẹp, Chụp ảnh & Quay phim, Chi phí khác)",
          },
          estimated_amount: {
            type: "number",
            description: "Số tiền dự kiến theo VNĐ",
          },
          actual_amount: {
            type: "number",
            description: "Số tiền thực chi theo VNĐ",
          },
          paid_amount: {
            type: "number",
            description: "Số tiền đã thanh toán hoặc đã đặt cọc theo VNĐ",
          },
          due_date: {
            type: "string",
            description: "Hạn thanh toán định dạng YYYY-MM-DD (tùy chọn)",
          },
          payment_status: {
            type: "string",
            enum: ["unpaid", "deposit", "paid"],
            description: "Trạng thái thanh toán: unpaid, deposit hoặc paid",
          },
        },
        required: ["title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_wedding_draft",
      description:
        "Đề xuất cập nhật thông tin chính của hồ sơ sự kiện cưới (tên sự kiện, tên cô dâu/chú rể, ngày cưới, địa điểm, địa chỉ, tổng ngân sách) dưới dạng thẻ xác nhận.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Tên tiêu đề hồ sơ đám cưới" },
          bride_name: { type: "string", description: "Tên cô dâu" },
          groom_name: { type: "string", description: "Tên chú rể" },
          wedding_date: {
            type: "string",
            description: "Ngày cưới dự kiến định dạng YYYY-MM-DD",
          },
          venue_name: { type: "string", description: "Tên nhà hàng / địa điểm tổ chức" },
          venue_address: { type: "string", description: "Địa chỉ địa điểm tổ chức" },
          total_budget: { type: "number", description: "Tổng ngân sách cưới theo VNĐ" },
          status: {
            type: "string",
            enum: ["draft", "active", "completed"],
            description: "Trạng thái hồ sơ cưới",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "add_task_draft",
      description:
        "Đề xuất thêm một đầu việc mới vào Checklist chuẩn bị cưới dưới dạng thẻ xác nhận.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Tiêu đề đầu việc cần làm" },
          description: { type: "string", description: "Mô tả chi tiết (tùy chọn)" },
          due_date: {
            type: "string",
            description: "Hạn hoàn thành định dạng YYYY-MM-DD (tùy chọn)",
          },
          priority: {
            type: "string",
            enum: ["low", "medium", "high"],
            description: "Mức ưu tiên (mặc định medium)",
          },
          category: { type: "string", description: "Nhóm công việc (tùy chọn)" },
        },
        required: ["title"],
      },
    },
  },
];

export function resolveCanonicalToolName(rawName = "") {
  const key = String(rawName || "").trim().toLowerCase();
  return TOOL_ALIASES[key] || null;
}

export function getToolsForMode(mode = "guest", memberRole = "guest") {
  if (mode !== "owner") return [];
  if (!WRITE_ROLES.has(String(memberRole || "").toLowerCase())) return [];
  return OWNER_TOOL_SPECS;
}

function normalizeVi(str = "") {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseVietnameseMoney(raw) {
  if (raw === undefined || raw === null || raw === "") return 0;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  }

  const text = normalizeVi(String(raw)).replace(/vnd|dong|đ/g, "").trim();
  const unitMatch = text.match(
    /([\d]+(?:[.,]\d+)?)\s*(ty|trieu|tr|nghin|ngan|k)\b/
  );
  if (unitMatch) {
    const val = Number(unitMatch[1].replace(",", "."));
    if (!Number.isFinite(val) || val <= 0) return 0;
    const unit = unitMatch[2];
    if (unit === "ty") return Math.round(val * 1_000_000_000);
    if (unit === "trieu" || unit === "tr") return Math.round(val * 1_000_000);
    return Math.round(val * 1_000);
  }

  const digits = text.replace(/[^\d]/g, "");
  const num = Number(digits);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

export function parseFlexibleDate(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  if (!text) return null;

  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const candidate = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    return Number.isNaN(new Date(candidate).getTime()) ? null : candidate;
  }

  const dmyMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    const candidate = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    return Number.isNaN(new Date(candidate).getTime()) ? null : candidate;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function formatMoneyVnd(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "0 VNĐ";
  return `${Math.round(num).toLocaleString("vi-VN")} VNĐ`;
}

/**
 * Che toàn bộ PII (SĐT, Email, STK, CCCD) trước khi ghi vào `chat_tool_logs.input` / `output`.
 */
export function sanitizeToolPayloadForLog(payload) {
  if (payload === null || payload === undefined) return null;
  if (typeof payload === "string") {
    return maskPiiForLlm(payload).sanitizedText;
  }
  if (typeof payload !== "object") return payload;
  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizeToolPayloadForLog(item));
  }

  const result = {};
  for (const [key, val] of Object.entries(payload)) {
    const lowerKey = key.toLowerCase();
    if (lowerKey === "phone" && val) {
      result[key] = "[PHONE_REDACTED]";
    } else if (lowerKey === "email" && val) {
      result[key] = "[EMAIL_REDACTED]";
    } else if (lowerKey === "invite_token" && val) {
      result[key] = "[TOKEN_REDACTED]";
    } else {
      result[key] = sanitizeToolPayloadForLog(val);
    }
  }
  return result;
}

function isRedactedPlaceholder(value) {
  return /\[(?:PHONE|EMAIL|BANK_ACCOUNT|ID)_REDACTED\]/i.test(String(value || ""));
}

function normalizeGuestInput(raw = {}) {
  const fullName = String(
    raw.full_name ?? raw.fullName ?? raw.name ?? ""
  ).trim();
  const rawPhone = String(raw.phone ?? "").trim();
  const rawEmail = String(raw.email ?? "").trim();
  const groupName = String(raw.group_name ?? raw.groupName ?? "").trim();
  const groupId = isUuid(raw.group_id ?? raw.groupId)
    ? String(raw.group_id ?? raw.groupId).trim()
    : null;
  const maxCompanions = Math.max(
    0,
    Math.min(20, Number.parseInt(raw.max_companions ?? raw.maxCompanions ?? 0, 10) || 0)
  );

  return {
    full_name: fullName,
    phone: rawPhone && !isRedactedPlaceholder(rawPhone) ? rawPhone : null,
    email: rawEmail && !isRedactedPlaceholder(rawEmail) ? rawEmail : null,
    group_id: groupId,
    group_name: groupName || null,
    max_companions: maxCompanions,
  };
}

function normalizeExpenseInput(raw = {}) {
  const title = String(raw.title ?? raw.name ?? "").trim();
  const categoryName = String(
    raw.category_name ?? raw.categoryName ?? "Chi phí khác"
  ).trim();
  const categoryId = isUuid(raw.category_id ?? raw.categoryId)
    ? String(raw.category_id ?? raw.categoryId).trim()
    : null;

  const fallbackAmount = parseVietnameseMoney(raw.amount);
  const rawActual = parseVietnameseMoney(
    raw.actual_amount ?? raw.actualAmount ?? fallbackAmount
  );
  const estimatedAmount = parseVietnameseMoney(
    raw.estimated_amount ?? raw.estimatedAmount ?? rawActual
  );
  const rawStatus = String(
    raw.payment_status ?? raw.paymentStatus ?? ""
  )
    .trim()
    .toLowerCase();

  let paidAmount = parseVietnameseMoney(raw.paid_amount ?? raw.paidAmount);
  if (
    raw.paid_amount === undefined &&
    raw.paidAmount === undefined &&
    (rawStatus === "paid" || rawStatus === "deposit")
  ) {
    paidAmount = rawActual || estimatedAmount;
  }

  const actualAmount =
    rawActual > 0
      ? rawActual
      : paidAmount > 0
        ? Math.max(paidAmount, estimatedAmount)
        : 0;

  let paymentStatus = ["unpaid", "deposit", "paid", "partial"].includes(rawStatus)
    ? rawStatus === "partial"
      ? "deposit"
      : rawStatus
    : null;

  if (!paymentStatus) {
    if (paidAmount <= 0) {
      paymentStatus = "unpaid";
    } else if (actualAmount > 0 && paidAmount >= actualAmount) {
      paymentStatus = "paid";
    } else {
      paymentStatus = "deposit";
    }
  }

  const dueDate = parseFlexibleDate(raw.due_date ?? raw.dueDate);

  return {
    title,
    category_id: categoryId,
    category_name: categoryName || "Chi phí khác",
    estimated_amount: estimatedAmount,
    actual_amount: actualAmount,
    paid_amount: paidAmount,
    due_date: dueDate,
    payment_status: paymentStatus,
  };
}

function normalizeWeddingUpdateInput(raw = {}) {
  const out = {};
  const title = raw.title !== undefined ? String(raw.title || "").trim() : undefined;
  const brideName =
    raw.bride_name ?? raw.brideName;
  const groomName =
    raw.groom_name ?? raw.groomName;
  const venueName =
    raw.venue_name ?? raw.venueName;
  const venueAddress =
    raw.venue_address ?? raw.venueAddress;
  const weddingDate = parseFlexibleDate(raw.wedding_date ?? raw.weddingDate);
  const rawBudget = raw.total_budget ?? raw.totalBudget;
  const status = raw.status !== undefined ? String(raw.status || "").trim().toLowerCase() : undefined;

  if (title) out.title = title;
  if (brideName !== undefined && String(brideName).trim()) {
    out.bride_name = String(brideName).trim();
  }
  if (groomName !== undefined && String(groomName).trim()) {
    out.groom_name = String(groomName).trim();
  }
  if (venueName !== undefined && String(venueName).trim()) {
    out.venue_name = String(venueName).trim();
  }
  if (venueAddress !== undefined && String(venueAddress).trim()) {
    out.venue_address = String(venueAddress).trim();
  }
  if (weddingDate) out.wedding_date = weddingDate;
  if (rawBudget !== undefined && rawBudget !== null && rawBudget !== "") {
    const parsedBudget = parseVietnameseMoney(rawBudget);
    if (parsedBudget > 0) out.total_budget = parsedBudget;
  }
  if (status && ["draft", "active", "completed"].includes(status)) {
    out.status = status;
  }
  return out;
}

function normalizeTaskInput(raw = {}) {
  const title = String(raw.title ?? raw.name ?? "").trim();
  const description =
    raw.description !== undefined && String(raw.description || "").trim()
      ? String(raw.description).trim()
      : null;
  const dueDate = parseFlexibleDate(raw.due_date ?? raw.dueDate);
  const rawPriority = String(raw.priority || "medium").trim().toLowerCase();
  const priority = ["low", "medium", "high"].includes(rawPriority)
    ? rawPriority
    : "medium";
  const category =
    raw.category !== undefined && String(raw.category || "").trim()
      ? String(raw.category).trim()
      : null;

  return {
    title,
    description,
    due_date: dueDate,
    priority,
    status: "todo",
    category,
  };
}

/**
 * Xây dựng thẻ bản ghi nháp chờ xác nhận (pendingAction) gửi về Frontend.
 */
export function buildToolProposal(toolName, rawArgs = {}, toolCallId = null) {
  const canonical = resolveCanonicalToolName(toolName);
  if (!canonical) return null;

  const meta = TOOL_META[canonical];
  const proposalId =
    toolCallId || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (canonical === "add_guest_draft") {
    const params = normalizeGuestInput(rawArgs);
    if (!params.full_name) return null;

    const fields = [
      { label: "Họ và tên", value: params.full_name },
      params.phone ? { label: "Số điện thoại", value: params.phone } : null,
      params.email ? { label: "Email", value: params.email } : null,
      params.group_name ? { label: "Nhóm khách", value: params.group_name } : null,
      params.max_companions > 0
        ? { label: "Người đi cùng tối đa", value: `${params.max_companions} người` }
        : null,
    ].filter(Boolean);

    return {
      id: proposalId,
      type: meta.actionType,
      domain: meta.domain,
      toolName: canonical,
      title: meta.title,
      summary: `Thêm khách mời "${params.full_name}"${
        params.group_name ? ` (nhóm ${params.group_name})` : ""
      } vào danh sách cưới.`,
      fields,
      params,
      riskLevel: meta.riskLevel,
      requiresConfirmation: true,
      status: "pending",
    };
  }

  if (canonical === "add_expense_draft") {
    const params = normalizeExpenseInput(rawArgs);
    if (!params.title) return null;

    const statusLabel =
      params.payment_status === "paid"
        ? "Đã thanh toán"
        : params.payment_status === "deposit"
          ? "Đã đặt cọc"
          : "Chưa thanh toán";

    const fields = [
      { label: "Khoản chi", value: params.title },
      { label: "Hạng mục", value: params.category_name },
      params.estimated_amount > 0
        ? { label: "Dự kiến", value: formatMoneyVnd(params.estimated_amount) }
        : null,
      params.actual_amount > 0
        ? { label: "Thực tế", value: formatMoneyVnd(params.actual_amount) }
        : null,
      params.paid_amount > 0
        ? { label: "Đã trả / Cọc", value: formatMoneyVnd(params.paid_amount) }
        : null,
      params.due_date ? { label: "Hạn thanh toán", value: params.due_date } : null,
      { label: "Trạng thái", value: statusLabel },
    ].filter(Boolean);

    const displayAmount =
      params.actual_amount || params.estimated_amount || params.paid_amount;

    return {
      id: proposalId,
      type: meta.actionType,
      domain: meta.domain,
      toolName: canonical,
      title: meta.title,
      summary: `Thêm khoản chi "${params.title}" (${formatMoneyVnd(displayAmount)}) vào mục "${params.category_name}".`,
      fields,
      params,
      riskLevel: meta.riskLevel,
      requiresConfirmation: true,
      status: "pending",
    };
  }

  if (canonical === "update_wedding_draft") {
    const params = normalizeWeddingUpdateInput(rawArgs);
    if (Object.keys(params).length === 0) return null;

    const fields = [
      params.title ? { label: "Tên sự kiện", value: params.title } : null,
      params.groom_name ? { label: "Chú rể", value: params.groom_name } : null,
      params.bride_name ? { label: "Cô dâu", value: params.bride_name } : null,
      params.wedding_date ? { label: "Ngày cưới", value: params.wedding_date } : null,
      params.venue_name ? { label: "Địa điểm tiệc", value: params.venue_name } : null,
      params.venue_address ? { label: "Địa chỉ", value: params.venue_address } : null,
      params.total_budget
        ? { label: "Tổng ngân sách", value: formatMoneyVnd(params.total_budget) }
        : null,
      params.status ? { label: "Trạng thái", value: params.status } : null,
    ].filter(Boolean);

    return {
      id: proposalId,
      type: meta.actionType,
      domain: meta.domain,
      toolName: canonical,
      title: meta.title,
      summary: `Cập nhật ${fields.length} thông tin chính cho hồ sơ sự kiện cưới.`,
      fields,
      params,
      riskLevel: meta.riskLevel,
      requiresConfirmation: true,
      status: "pending",
    };
  }

  if (canonical === "add_task_draft") {
    const params = normalizeTaskInput(rawArgs);
    if (!params.title) return null;

    const priorityLabel =
      params.priority === "high"
        ? "Cao"
        : params.priority === "low"
          ? "Thấp"
          : "Trung bình";

    const fields = [
      { label: "Đầu việc", value: params.title },
      params.due_date ? { label: "Hạn hoàn thành", value: params.due_date } : null,
      { label: "Mức ưu tiên", value: priorityLabel },
      params.category ? { label: "Nhóm công việc", value: params.category } : null,
    ].filter(Boolean);

    return {
      id: proposalId,
      type: meta.actionType,
      domain: meta.domain,
      toolName: canonical,
      title: meta.title,
      summary: `Thêm công việc "${params.title}" vào Checklist cưới.`,
      fields,
      params,
      riskLevel: meta.riskLevel,
      requiresConfirmation: true,
      status: "pending",
    };
  }

  return null;
}

/**
 * Bộ nhận diện ý định đề xuất bản nháp dự phòng (Deterministic Fallback)
 * khi LLM chạy chế độ demo hoặc không phát sinh native `tool_calls`.
 */
export function detectDraftToolFromPrompt(rawMessage = "") {
  const prompt = String(rawMessage || "").trim();
  if (!prompt) return null;
  const norm = normalizeVi(prompt);

  // 1. Thêm khách mời: "Thêm khách mời Nguyễn Văn A, SĐT 0909123456, email a@b.com, nhóm Bạn đại học, đi cùng 2 người"
  const guestMatch = prompt.match(
    /(?:thêm|them|tạo|tao|đề\s*xuất\s*thêm|de\s*xuat\s*them)\s+(?:nháp\s+|nhap\s+)?(?:khách\s*mời|khach\s*moi|khách|khach)\s+(.+)$/i
  );
  if (guestMatch) {
    const rest = guestMatch[1].trim();
    const phoneMatch = rest.match(
      /(?:sđt|sdt|điện\s*thoại|dien\s*thoai|phone)?[:\s]*((?:\+84|84|0)[35789][\d\s.-]{8,11})\b/i
    );
    const emailMatch = rest.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
    const groupMatch = rest.match(
      /(?:nhóm|nhom|thuộc\s*nhóm|thuoc\s*nhom)\s+([^,.;\n]+)/i
    );
    const compMatch = rest.match(
      /(?:đi\s*cùng|di\s*cung|kèm|kem)\s*(\d+)\s*(?:người|nguoi|khách|khach)?/i
    );

    let fullName = rest
      .replace(/(?:sđt|sdt|điện\s*thoại|dien\s*thoai|phone)[:\s]*(?:\+84|84|0)[35789][\d\s.-]{8,11}/gi, "")
      .replace(/(?:\+84|84|0)[35789][\d\s.-]{8,11}/g, "")
      .replace(/(?:email)[:\s]*[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, "")
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "")
      .replace(/(?:thuộc\s*)?(?:nhóm|nhom)\s+[^,.;\n]+/gi, "")
      .replace(/(?:đi\s*cùng|di\s*cung|kèm|kem)\s*\d+\s*(?:người|nguoi|khách|khach)?/gi, "")
      .replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, "")
      .split(/[,.;\n]/)[0]
      .trim();

    if (fullName.length >= 2) {
      return buildToolProposal("add_guest_draft", {
        full_name: fullName,
        phone: phoneMatch ? phoneMatch[1].replace(/[\s.-]/g, "") : undefined,
        email: emailMatch ? emailMatch[1] : undefined,
        group_name: groupMatch ? groupMatch[1].trim() : undefined,
        max_companions: compMatch ? Number(compMatch[1]) : 0,
      });
    }
  }

  // 2. Thêm khoản chi nháp: "Thêm khoản chi 5 triệu đặt cọc makeup vào mục Trang phục" / "Ghi chi 30 triệu cọc nhà hàng"
  const expenseTrigger =
    /(?:thêm|them|tạo|tao|ghi(?:\s*nhận|\s*nhan|\s*note)?|đề\s*xuất|de\s*xuat)\s+(?:khoản\s*chi|khoan\s*chi|chi\s*phí|chi\s*phi|mục\s*chi|muc\s*chi|chi)/i.test(
      prompt
    ) || /^chi\s+[\d.,]+/i.test(norm);

  if (expenseTrigger) {
    const amountMatch = prompt.match(
      /([\d]+(?:[.,]\d+)?\s*(?:tỷ|ty|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)\b|[\d]{1,3}(?:[.,]\d{3})+(?:\s*(?:vnđ|vnd|đồng|dong|đ))?)/i
    );
    const amount = amountMatch ? parseVietnameseMoney(amountMatch[1]) : 0;
    const catMatch = prompt.match(
      /(?:vào|vao|thuộc|thuoc)\s+(?:hạng\s*mục|hang\s*muc|danh\s*mục|danh\s*muc|mục|muc)\s+([^,.;\n]+)/i
    );
    const dueMatch = prompt.match(
      /(?:hạn|han|ngày|ngay)\s+(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i
    );

    let title = prompt
      .replace(
        /^(?:hãy|hay|giúp\s*mình|giup\s*minh|vui\s*lòng|vui\s*long)?\s*(?:thêm|them|tạo|tao|ghi(?:\s*nhận|\s*nhan|\s*note)?|đề\s*xuất(?:\s*thêm)?|de\s*xuat(?:\s*them)?)\s*(?:nháp|nhap)?\s*(?:khoản\s*chi|khoan\s*chi|chi\s*phí|chi\s*phi|mục\s*chi|muc\s*chi|chi)?\s*(?:nháp|nhap)?\s*/i,
        ""
      )
      .replace(/(?:vào|vao|thuộc|thuoc)\s+(?:hạng\s*mục|hang\s*muc|danh\s*mục|danh\s*muc|mục|muc)\s+[^,.;\n]+/gi, "")
      .replace(/(?:hạn|han|ngày|ngay)\s+(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/gi, "");

    if (amountMatch) {
      title = title.replace(amountMatch[0], "");
    }
    title = title
      .replace(/\b(?:cho|với|voi|số\s*tiền|so\s*tien|giá|gia)\b/gi, " ")
      .replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (amount > 0 || title.length >= 2) {
      const isDeposit = /\b(coc|dat coc)\b/i.test(norm);
      const isUnpaid = /\b(chua tra|chua thanh toan|du kien|nhap)\b/i.test(norm);
      const paymentStatus = isDeposit
        ? "deposit"
        : isUnpaid
          ? "unpaid"
          : "paid";
      return buildToolProposal("add_expense_draft", {
        title: title || "Khoản chi đám cưới",
        category_name: catMatch ? catMatch[1].trim() : "Chi phí khác",
        estimated_amount: amount,
        actual_amount: isUnpaid ? 0 : amount,
        paid_amount: isUnpaid ? 0 : amount,
        due_date: dueMatch ? dueMatch[1] : undefined,
        payment_status: paymentStatus,
      });
    }
  }

  // 3. Cập nhật sự kiện cưới: "Cập nhật ngày cưới thành 2026-12-28 tại White Palace, ngân sách 250 triệu"
  const updateWeddingTrigger =
    /(?:cập\s*nhật|cap\s*nhat|đổi|doi|chỉnh\s*sửa|chinh\s*sua|sửa|sua)\s+(?:thông\s*tin\s+)?(?:sự\s*kiện|su\s*kien|đám\s*cưới|dam\s*cuoi|hồ\s*sơ|ho\s*so|ngày\s*cưới|ngay\s*cuoi|địa\s*điểm|dia\s*diem|ngân\s*sách|ngan\s*sach)/i.test(
      prompt
    );
  if (updateWeddingTrigger) {
    const dateMatch = prompt.match(
      /(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/
    );
    const venueMatch = prompt.match(
      /(?:địa\s*điểm(?:\s*cưới|\s*tiệc)?(?:\s*thành|\s*sang|\s*là)?|tại|tai)\s+([^,.;\n]+)/i
    );
    const addressMatch = prompt.match(/(?:địa\s*chỉ|dia\s*chi)(?:\s*là|\s*thành)?[:\s]+([^,.;\n]+)/i);
    const budgetMatch = prompt.match(
      /(?:tổng\s*)?(?:ngân\s*sách|ngan\s*sach)(?:\s*cưới)?(?:\s*thành|\s*lên|\s*là)?[:\s]+([\d]+(?:[.,]\d+)?\s*(?:tỷ|ty|triệu|trieu|tr|nghìn|nghin|k)\b|[\d.,]{6,})/i
    );
    const titleMatch = prompt.match(
      /(?:tên\s*sự\s*kiện|tiêu\s*đề)(?:\s*thành|\s*là)?[:\s]+([^,.;\n]+)/i
    );

    const updates = {
      ...(titleMatch ? { title: titleMatch[1].trim() } : {}),
      ...(dateMatch ? { wedding_date: dateMatch[1] } : {}),
      ...(venueMatch
        ? {
            venue_name: venueMatch[1]
              .replace(/\s*(?:ngân\s*sách|ngan\s*sach|địa\s*chỉ|dia\s*chi).*$/i, "")
              .trim(),
          }
        : {}),
      ...(addressMatch ? { venue_address: addressMatch[1].trim() } : {}),
      ...(budgetMatch ? { total_budget: parseVietnameseMoney(budgetMatch[1]) } : {}),
    };

    if (Object.keys(updates).length > 0) {
      return buildToolProposal("update_wedding_draft", updates);
    }
  }

  // 4. Thêm công việc Checklist: "Thêm công việc thử váy cưới vào checklist"
  const taskMatch = prompt.match(
    /(?:thêm|them|tạo|tao)\s+(?:công\s*việc|cong\s*viec|đầu\s*việc|dau\s*viec|việc|viec|task)\s+(.+?)(?:\s+(?:vào|vao)\s+checklist)?$/i
  );
  if (taskMatch) {
    const rawRest = taskMatch[1].trim();
    const dueMatch = rawRest.match(
      /(?:hạn|han|trước\s*ngày|truoc\s*ngay|ngày|ngay)\s+(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i
    );
    const title = rawRest
      .replace(/(?:hạn|han|trước\s*ngày|truoc\s*ngay|ngày|ngay)\s+(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/gi, "")
      .replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, "")
      .trim();
    if (title.length >= 2) {
      return buildToolProposal("add_task_draft", {
        title,
        due_date: dueMatch ? dueMatch[1] : undefined,
        priority: /\b(gap|khẩn|khan|quan trong|cao|high)\b/i.test(norm) ? "high" : "medium",
      });
    }
  }

  return null;
}

/**
 * Ghi log các thẻ bản ghi nháp đang chờ xác nhận (`status = "pending"`, `confirmed_by_user = false`)
 * vào bảng `chat_tool_logs` và gắn `toolLogId` vào từng proposal.
 */
export async function logPendingToolProposals(sessionId, proposals = []) {
  if (!isUuid(sessionId) || !Array.isArray(proposals) || proposals.length === 0) {
    return proposals;
  }

  const enriched = [];
  for (const proposal of proposals) {
    try {
      const logRow = await prisma.chat_tool_logs.create({
        data: {
          session_id: sessionId,
          tool_name: proposal.toolName,
          input: sanitizeToolPayloadForLog(proposal.params),
          output: {
            stage: "draft_proposed",
            actionType: proposal.type,
            summary: proposal.summary,
          },
          status: "pending",
          confirmed_by_user: false,
        },
      });
      enriched.push({ ...proposal, toolLogId: logRow.id });
    } catch {
      enriched.push(proposal);
    }
  }
  return enriched;
}

async function resolveOrCreateOwnerSession({ sessionId, weddingId, user }) {
  if (isUuid(sessionId)) {
    const session = await prisma.chat_sessions.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new AppError("Không tìm thấy phiên trò chuyện (sessionId)!", 404);
    }
    if (session.wedding_id !== weddingId) {
      throw new AppError(
        "Phiên trò chuyện không thuộc sự kiện cưới hiện tại!",
        403
      );
    }
    await assertSessionAccess(session, user, { requireWrite: false });
    return session.id;
  }

  const created = await prisma.chat_sessions.create({
    data: {
      wedding_id: weddingId,
      user_id: user.id,
      guest_id: null,
      mode: "owner",
    },
    select: { id: true },
  });
  return created.id;
}

async function persistToolLog({
  sessionId,
  toolLogId,
  toolName,
  sanitizedInput,
  output,
  status,
  confirmedByUser,
}) {
  if (isUuid(toolLogId)) {
    const existing = await prisma.chat_tool_logs.findUnique({
      where: { id: toolLogId },
      select: { id: true, session_id: true },
    });
    if (existing && (!sessionId || existing.session_id === sessionId)) {
      return prisma.chat_tool_logs.update({
        where: { id: toolLogId },
        data: {
          input: sanitizedInput,
          output,
          status,
          confirmed_by_user: Boolean(confirmedByUser),
        },
      });
    }
  }

  return prisma.chat_tool_logs.create({
    data: {
      session_id: sessionId,
      tool_name: toolName,
      input: sanitizedInput,
      output,
      status,
      confirmed_by_user: Boolean(confirmedByUser),
    },
  });
}

async function executeAddGuest(weddingId, rawInput, user) {
  const params = normalizeGuestInput(rawInput);
  if (!params.full_name) {
    throw new AppError("Vui lòng nhập họ và tên khách mời!", 400);
  }

  let normalizedPhone = null;
  if (params.phone) {
    const phoneCheck = validateAndNormalizePhone(params.phone);
    if (!phoneCheck.isValid) {
      throw new AppError(phoneCheck.error || "Số điện thoại khách mời không hợp lệ!", 400);
    }
    normalizedPhone = phoneCheck.normalized;
  }

  let resolvedGroupId = params.group_id;
  if (!resolvedGroupId && params.group_name) {
    const groups = await prisma.guest_groups.findMany({
      where: { wedding_id: weddingId },
      select: { id: true, name: true },
    });
    const targetNorm = normalizeVi(params.group_name);
    const matched = groups.find((g) => {
      const gNorm = normalizeVi(g.name);
      return gNorm === targetNorm || gNorm.includes(targetNorm) || targetNorm.includes(gNorm);
    });
    if (matched) {
      resolvedGroupId = matched.id;
    }
  }

  const created = await guestService.createGuest(
    weddingId,
    {
      full_name: params.full_name,
      phone: normalizedPhone,
      email: params.email || null,
      group_id: resolvedGroupId || null,
      max_companions: params.max_companions,
    },
    user
  );

  return {
    domain: "guests",
    actionType: "ADD_GUEST",
    record: {
      id: created.id,
      full_name: created.full_name,
      group_id: created.group_id,
      max_companions: created.max_companions,
      rsvp_status: created.rsvp_status,
    },
    detail: `Đã thêm khách mời "${created.full_name}" vào danh sách cưới thành công.`,
  };
}

async function executeAddExpense(weddingId, rawInput, user) {
  const params = normalizeExpenseInput(rawInput);
  if (!params.title) {
    throw new AppError("Vui lòng nhập tên khoản chi tiêu!", 400);
  }

  let targetCategoryId = params.category_id;
  let resolvedCategoryName = params.category_name;

  if (!targetCategoryId) {
    const categories = await budgetRepository.findCategoriesByWedding(weddingId);
    const targetNorm = normalizeVi(params.category_name);
    const matched = categories.find((c) => {
      const cNorm = normalizeVi(c.name);
      return cNorm === targetNorm || cNorm.includes(targetNorm) || targetNorm.includes(cNorm);
    });

    if (matched) {
      targetCategoryId = matched.id;
      resolvedCategoryName = matched.name;
    } else if (categories.length > 0 && targetNorm === "chi phi khac") {
      const fallbackCat =
        categories.find((c) => /khac|du phong/i.test(normalizeVi(c.name))) ||
        categories[0];
      targetCategoryId = fallbackCat.id;
      resolvedCategoryName = fallbackCat.name;
    } else {
      const createdCategory = await budgetRepository.createCategory({
        wedding_id: weddingId,
        name: params.category_name || "Chi phí khác",
        planned_amount: Math.max(params.estimated_amount, params.actual_amount, 0),
      });
      targetCategoryId = createdCategory.id;
      resolvedCategoryName = createdCategory.name;
    }
  }

  const createdResult = await budgetService.createExpense(
    weddingId,
    {
      category_id: targetCategoryId,
      title: params.title,
      estimated_amount: params.estimated_amount,
      actual_amount: params.actual_amount,
      paid_amount: params.paid_amount,
      due_date: params.due_date || null,
      payment_status: params.payment_status,
    },
    user
  );

  const amountUsed =
    params.actual_amount || params.estimated_amount || params.paid_amount;

  return {
    domain: "budgets",
    actionType: "ADD_EXPENSE",
    record: createdResult.expense,
    categoryName: resolvedCategoryName,
    budgetAlerts: createdResult.budgetAlerts || [],
    overallUsagePercent: createdResult.overallUsagePercent,
    overallAlertLevel: createdResult.overallAlertLevel,
    detail: `Đã lưu khoản chi "${params.title}" (${formatMoneyVnd(amountUsed)}) vào hạng mục "${resolvedCategoryName}".`,
  };
}

async function executeUpdateWedding(weddingId, rawInput, user) {
  const params = normalizeWeddingUpdateInput(rawInput);
  if (Object.keys(params).length === 0) {
    throw new AppError("Cần ít nhất một trường thông tin hợp lệ để cập nhật sự kiện!", 400);
  }

  const updated = await weddingService.updateWedding(weddingId, params, user);

  return {
    domain: "weddings",
    actionType: "UPDATE_WEDDING",
    record: {
      id: updated.id,
      title: updated.title,
      bride_name: updated.bride_name,
      groom_name: updated.groom_name,
      wedding_date: updated.wedding_date,
      venue_name: updated.venue_name,
      venue_address: updated.venue_address,
      total_budget: Number(updated.total_budget || 0),
      status: updated.status,
    },
    detail: `Đã cập nhật hồ sơ sự kiện "${updated.title}" thành công.`,
  };
}

async function executeAddTask(weddingId, rawInput, user) {
  const params = normalizeTaskInput(rawInput);
  if (!params.title) {
    throw new AppError("Vui lòng nhập tiêu đề công việc!", 400);
  }

  const created = await taskService.createTask(weddingId, params, user);

  return {
    domain: "tasks",
    actionType: "ADD_TASK",
    record: created,
    detail: `Đã thêm đầu việc "${created.title}" vào Checklist cưới.`,
  };
}

const TOOL_HANDLERS = {
  add_guest_draft: executeAddGuest,
  add_expense_draft: executeAddExpense,
  update_wedding_draft: executeUpdateWedding,
  add_task_draft: executeAddTask,
};

/**
 * [POST] /api/ai/tools/execute
 * Thực thi (hoặc ghi nhận hủy bỏ) một bản ghi nháp do AI đề xuất.
 * Bắt buộc: đăng nhập + chế độ owner + quyền ghi (owner/editor/admin) + confirmedByUser = true (trừ action="cancel").
 */
export async function executeAiTool({
  toolName,
  input = {},
  weddingId = null,
  weddingSlug = null,
  sessionId = null,
  toolLogId = null,
  confirmedByUser = false,
  action = "execute",
  user = null,
  mode = null,
} = {}) {
  if (!user) {
    throw new AppError(
      "Vui lòng đăng nhập tài khoản cặp đôi để thực thi thao tác từ Trợ lý AI!",
      401
    );
  }

  if (mode === "guest") {
    throw new AppError(
      "Chế độ Khách mời không có quyền thực thi công cụ ghi dữ liệu của sự kiện!",
      403
    );
  }

  const canonicalTool = resolveCanonicalToolName(toolName);
  if (!canonicalTool || !TOOL_HANDLERS[canonicalTool]) {
    throw new AppError(`AI Tool "${toolName}" không được hỗ trợ!`, 400);
  }

  const authCtx = await resolveAuthorizedWeddingContext({
    weddingId,
    weddingSlug,
    user,
    requestedMode: "owner",
    requireWedding: true,
    allowSlugInOwnerMode: true,
  });

  if (!WRITE_ROLES.has(authCtx.memberRole)) {
    throw new AppError(
      "Tài khoản quyền xem (viewer) không thể thực thi công cụ thay đổi dữ liệu đám cưới!",
      403
    );
  }

  const wedding = authCtx.wedding;
  const resolvedSessionId = await resolveOrCreateOwnerSession({
    sessionId,
    weddingId: wedding.id,
    user,
  });
  const sanitizedInput = sanitizeToolPayloadForLog(input);

  // Trường hợp người dùng bấm "Hủy bỏ" trên thẻ xác nhận -> ghi log cancelled, không đụng dữ liệu nghiệp vụ
  if (String(action || "").toLowerCase() === "cancel") {
    const cancelledLog = await persistToolLog({
      sessionId: resolvedSessionId,
      toolLogId,
      toolName: canonicalTool,
      sanitizedInput,
      output: {
        cancelled: true,
        detail: "Người dùng đã hủy đề xuất bản ghi nháp.",
      },
      status: "cancelled",
      confirmedByUser: false,
    });

    await recordAuditLog({
      actorId: user?.id || null,
      action: "AI_TOOL_CANCEL",
      entityType: "ai_tool",
      entityId: cancelledLog.id,
      newValue: {
        toolName: canonicalTool,
        weddingId: wedding.id,
        status: "cancelled",
      },
    });

    return {
      toolName: canonicalTool,
      toolLogId: cancelledLog.id,
      sessionId: resolvedSessionId,
      weddingId: wedding.id,
      status: "cancelled",
      confirmedByUser: false,
      detail: "Đã hủy đề xuất bản ghi nháp, không có dữ liệu nào bị thay đổi.",
    };
  }

  // Chốt chặn Draft & Confirm: cấm thực thi ghi nếu chưa có xác nhận rõ ràng từ người dùng
  if (confirmedByUser !== true) {
    throw new AppError(
      "Bản ghi nháp bắt buộc cần người dùng xác nhận (confirmedByUser = true) trước khi lưu vào hệ thống!",
      400
    );
  }

  try {
    const result = await TOOL_HANDLERS[canonicalTool](wedding.id, input, user);

    const logRow = await persistToolLog({
      sessionId: resolvedSessionId,
      toolLogId,
      toolName: canonicalTool,
      sanitizedInput,
      output: sanitizeToolPayloadForLog({
        domain: result.domain,
        actionType: result.actionType,
        recordId: result.record?.id || null,
        detail: result.detail,
        alertsCount: Array.isArray(result.budgetAlerts)
          ? result.budgetAlerts.length
          : 0,
      }),
      status: "success",
      confirmedByUser: true,
    });

    await recordAuditLog({
      actorId: user?.id || null,
      action: "AI_TOOL_EXECUTE",
      entityType: "ai_tool",
      entityId: logRow.id,
      newValue: {
        toolName: canonicalTool,
        domain: result.domain,
        recordId: result.record?.id || null,
        weddingId: wedding.id,
        confirmedByUser: true,
      },
    });

    return {
      toolName: canonicalTool,
      toolLogId: logRow.id,
      sessionId: resolvedSessionId,
      weddingId: wedding.id,
      status: "success",
      confirmedByUser: true,
      ...result,
    };
  } catch (err) {
    await persistToolLog({
      sessionId: resolvedSessionId,
      toolLogId,
      toolName: canonicalTool,
      sanitizedInput,
      output: { error: err.message },
      status: "error",
      confirmedByUser: true,
    }).catch(() => {});

    throw err;
  }
}

/**
 * [GET] /api/ai/tools/logs — Tra cứu nhật ký Tool Calling (`chat_tool_logs`) & thống kê `llm_usage_logs`.
 */
export async function getAiToolLogs(
  { weddingId = null, sessionId = null, limit = 30 } = {},
  user
) {
  if (!user) {
    throw new AppError("Vui lòng đăng nhập để xem nhật ký AI Tool!", 401);
  }

  const whereTool = {};
  const whereUsage = {};

  if (isUuid(sessionId)) {
    const session = await prisma.chat_sessions.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new AppError("Không tìm thấy phiên trò chuyện!", 404);
    }
    await assertSessionAccess(session, user, { requireWrite: false });
    whereTool.session_id = session.id;
    whereUsage.session_id = session.id;
  } else {
    const authCtx = await resolveAuthorizedWeddingContext({
      weddingId,
      user,
      requestedMode: "owner",
      requireWedding: true,
    });
    const sessionFilter = {
      wedding_id: authCtx.wedding.id,
      ...(user.role !== "admin" ? { user_id: user.id } : {}),
    };
    whereTool.chat_sessions = sessionFilter;
    whereUsage.chat_sessions = sessionFilter;
  }

  const [toolLogs, usageLogs, usageAgg] = await Promise.all([
    prisma.chat_tool_logs.findMany({
      where: whereTool,
      orderBy: { created_at: "desc" },
      take: limit,
    }),
    prisma.llm_usage_logs.findMany({
      where: whereUsage,
      orderBy: { created_at: "desc" },
      take: limit,
    }),
    prisma.llm_usage_logs.aggregate({
      where: whereUsage,
      _count: { id: true },
      _sum: { input_tokens: true, output_tokens: true, cost: true },
    }),
  ]);

  return {
    toolLogs,
    llmUsageSummary: {
      totalCalls: usageAgg._count?.id || 0,
      totalInputTokens: usageAgg._sum?.input_tokens || 0,
      totalOutputTokens: usageAgg._sum?.output_tokens || 0,
      totalCostUsd: Number(usageAgg._sum?.cost || 0),
    },
    recentUsageLogs: usageLogs,
  };
}

const aiToolService = {
  OWNER_TOOL_SPECS,
  resolveCanonicalToolName,
  getToolsForMode,
  buildToolProposal,
  detectDraftToolFromPrompt,
  logPendingToolProposals,
  executeAiTool,
  getAiToolLogs,
  sanitizeToolPayloadForLog,
};

export default aiToolService;
