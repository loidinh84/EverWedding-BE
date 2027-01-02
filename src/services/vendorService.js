import prisma from "../config/db.js";
import vendorRepository from "../repositories/vendorRepository.js";
import budgetRepository from "../repositories/budgetRepository.js";
import {
  buildBudgetSummaryAndAlerts,
  computeEffectiveExpenseAmount,
  derivePaymentStatus,
} from "./budgetService.js";
import { recordAuditLog } from "../utils/auditLogger.js";
import AppError from "../utils/AppError.js";

const toDbVendorStatus = (status = "considering") => {
  const normalized = String(status || "considering").trim().toLowerCase();
  if (normalized === "completed") return "booked";
  if (normalized === "cancelled") return "rejected";
  if (["considering", "contacted", "booked", "rejected"].includes(normalized)) {
    return normalized;
  }
  return "considering";
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CONTRACT_MARKER = "\n\n<!--EW_CONTRACT-->";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

const toMoney = (value) => Math.round(Number(value || 0));

const toDateOnlyString = (dateValue) => {
  if (!dateValue) return null;
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
};

const getUtcStartOfDayMs = (dateValue = new Date()) => {
  const d = dateValue instanceof Date ? dateValue : new Date(dateValue);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

const computeDaysUntilDue = (dueDate) => {
  const dateStr = toDateOnlyString(dueDate);
  if (!dateStr) return null;
  const [y, m, day] = dateStr.split("-").map(Number);
  const dueMs = Date.UTC(y, m - 1, day);
  const todayMs = getUtcStartOfDayMs(new Date());
  return Math.round((dueMs - todayMs) / MS_PER_DAY);
};

const classifyUrgency = (daysUntilDue) => {
  if (daysUntilDue < 0) return "overdue";
  if (daysUntilDue === 0) return "due_today";
  if (daysUntilDue <= 3) return "urgent";
  return "upcoming";
};

const normalizeContractObject = (raw = null) => {
  if (!raw || typeof raw !== "object") return null;
  const normalized = {
    contract_code: raw.contract_code ? String(raw.contract_code).trim() : null,
    signed_date: toDateOnlyString(raw.signed_date),
    contract_value:
      raw.contract_value !== undefined && raw.contract_value !== null
        ? toMoney(raw.contract_value)
        : 0,
    deposit_amount:
      raw.deposit_amount !== undefined && raw.deposit_amount !== null
        ? toMoney(raw.deposit_amount)
        : 0,
    deposit_due_date: toDateOnlyString(raw.deposit_due_date),
    final_due_date: toDateOnlyString(raw.final_due_date),
    contract_url: raw.contract_url ? String(raw.contract_url).trim() : null,
    contact_person: raw.contact_person
      ? String(raw.contact_person).trim()
      : null,
    terms: raw.terms ? String(raw.terms).trim() : null,
    status: raw.status || "draft",
  };

  const hasContent =
    normalized.contract_code ||
    normalized.signed_date ||
    normalized.contract_value > 0 ||
    normalized.deposit_amount > 0 ||
    normalized.deposit_due_date ||
    normalized.final_due_date ||
    normalized.contract_url ||
    normalized.contact_person ||
    normalized.terms ||
    raw.status;

  return hasContent ? normalized : null;
};

const parseNoteAndContract = (rawNote) => {
  if (!rawNote || typeof rawNote !== "string") {
    return { note: null, contract: null };
  }
  const idx = rawNote.indexOf(CONTRACT_MARKER);
  if (idx === -1) {
    return { note: rawNote.trim() || null, contract: null };
  }
  const plainNote = rawNote.slice(0, idx).trim() || null;
  const jsonPart = rawNote.slice(idx + CONTRACT_MARKER.length).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    return { note: plainNote, contract: normalizeContractObject(parsed) };
  } catch {
    return { note: plainNote, contract: null };
  }
};

const encodeNoteAndContract = (plainNote, contract) => {
  const cleanNote = plainNote ? String(plainNote).trim() : "";
  const normalizedContract = normalizeContractObject(contract);
  if (!normalizedContract) {
    return cleanNote || null;
  }
  return `${cleanNote}${CONTRACT_MARKER}${JSON.stringify(normalizedContract)}`;
};

const assertWeddingAccess = async (
  weddingId,
  user,
  { requireWrite = false } = {}
) => {
  assertValidUuid(weddingId, "Thông tin đám cưới");

  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    select: {
      id: true,
      owner_id: true,
      title: true,
      total_budget: true,
      wedding_members: {
        select: { user_id: true, member_role: true },
      },
    },
  });

  if (!wedding) {
    throw new AppError("Không tìm thấy thông tin đám cưới!", 404);
  }

  if (user?.role === "admin") {
    return { wedding, isAdmin: true, isOwner: false, isViewer: false };
  }

  const isOwner = wedding.owner_id === user?.id;
  const member = wedding.wedding_members.find((m) => m.user_id === user?.id);

  if (!isOwner && !member) {
    throw new AppError(
      "Bạn không có quyền quản trị nhà cung cấp của đám cưới này!",
      403
    );
  }

  const isViewer = !isOwner && member?.member_role === "viewer";
  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa nhà cung cấp & hợp đồng!",
      403
    );
  }

  return { wedding, isAdmin: false, isOwner, isViewer };
};

const serializePayment = (expense) => {
  const effectiveAmount = computeEffectiveExpenseAmount(expense);
  const paidAmount = toMoney(expense.paid_amount);
  const remainingAmount = Math.max(0, effectiveAmount - paidAmount);
  const dueDateStr = toDateOnlyString(expense.due_date);
  const daysUntilDue =
    expense.payment_status !== "paid" && dueDateStr
      ? computeDaysUntilDue(dueDateStr)
      : null;

  return {
    id: expense.id,
    wedding_id: expense.wedding_id,
    category_id: expense.category_id,
    vendor_id: expense.vendor_id ?? null,
    title: expense.title,
    estimated_amount: toMoney(expense.estimated_amount),
    actual_amount: toMoney(expense.actual_amount),
    paid_amount: paidAmount,
    effective_amount: effectiveAmount,
    remaining_amount: remainingAmount,
    due_date: dueDateStr,
    payment_status: expense.payment_status,
    days_until_due: daysUntilDue,
    urgency: daysUntilDue !== null ? classifyUrgency(daysUntilDue) : null,
    ...(expense.budget_categories
      ? {
          budget_categories: {
            id: expense.budget_categories.id,
            name: expense.budget_categories.name,
            planned_amount: toMoney(expense.budget_categories.planned_amount),
          },
        }
      : {}),
    ...(expense.vendors ? { vendors: expense.vendors } : {}),
  };
};

const serializeVendor = (vendor) => {
  const { note, contract } = parseNoteAndContract(vendor.note);
  const payments = Array.isArray(vendor.expenses)
    ? vendor.expenses.map(serializePayment)
    : [];

  const expensesTotal = payments.reduce(
    (sum, item) => sum + item.effective_amount,
    0
  );
  const totalPaid = payments.reduce((sum, item) => sum + item.paid_amount, 0);
  const contractValue =
    contract?.contract_value && contract.contract_value > 0
      ? contract.contract_value
      : expensesTotal;
  const totalRemaining = Math.max(0, contractValue - totalPaid);

  let overdueCount = 0;
  let upcomingCount = 0;
  let nextDueDate = null;

  for (const item of payments) {
    if (item.payment_status === "paid" || item.days_until_due === null) {
      continue;
    }
    if (item.days_until_due < 0) {
      overdueCount += 1;
    } else if (item.days_until_due <= 14) {
      upcomingCount += 1;
    }
    if (!nextDueDate || (item.due_date && item.due_date < nextDueDate)) {
      nextDueDate = item.due_date;
    }
  }

  const paymentStatus =
    contractValue <= 0 && totalPaid <= 0
      ? "unpaid"
      : totalPaid <= 0
        ? "unpaid"
        : totalPaid >= contractValue && contractValue > 0
          ? "paid"
          : "deposit";

  return {
    id: vendor.id,
    wedding_id: vendor.wedding_id,
    service_category_id: vendor.service_category_id ?? null,
    name: vendor.name,
    phone: vendor.phone ?? null,
    email: vendor.email ?? null,
    address: vendor.address ?? null,
    note,
    status: vendor.status,
    service_categories: vendor.service_categories ?? null,
    contract,
    payments,
    tasks: Array.isArray(vendor.tasks) ? vendor.tasks : [],
    paymentSummary: {
      contractValue,
      expensesTotal,
      totalPaid,
      totalRemaining,
      paymentStatus,
      paymentCount: payments.length,
      overdueCount,
      upcomingCount,
      nextDueDate,
    },
  };
};

const collectRemindersForVendors = (
  vendors,
  { daysAhead = 14, includeOverdue = true } = {}
) => {
  const reminders = [];

  for (const rawVendor of vendors) {
    if (rawVendor.status === "cancelled" || rawVendor.status === "rejected") {
      continue;
    }
    const vendor = serializeVendor(rawVendor);

    const coveredDates = new Set();

    for (const payment of vendor.payments) {
      if (payment.payment_status === "paid" || !payment.due_date) continue;
      const daysUntilDue = computeDaysUntilDue(payment.due_date);
      if (daysUntilDue === null) continue;
      if (daysUntilDue < 0 && !includeOverdue) continue;
      if (daysUntilDue > daysAhead) continue;

      coveredDates.add(payment.due_date);
      const urgency = classifyUrgency(daysUntilDue);
      const isDeposit = payment.payment_status === "unpaid" && /cọc|deposit/i.test(payment.title);

      reminders.push({
        source: "expense",
        reminderType: isDeposit ? "deposit" : "payment",
        expenseId: payment.id,
        vendorId: vendor.id,
        vendorName: vendor.name,
        serviceCategory: vendor.service_categories?.name || null,
        title: payment.title,
        dueDate: payment.due_date,
        daysUntilDue,
        urgency,
        paymentStatus: payment.payment_status,
        totalAmount: payment.effective_amount,
        paidAmount: payment.paid_amount,
        remainingAmount: payment.remaining_amount,
        message:
          urgency === "overdue"
            ? `Quá hạn ${Math.abs(daysUntilDue)} ngày: "${payment.title}" (${vendor.name}) còn thiếu ${payment.remaining_amount.toLocaleString("vi-VN")} VNĐ.`
            : urgency === "due_today"
              ? `Đến hạn hôm nay: "${payment.title}" (${vendor.name}) cần thanh toán ${payment.remaining_amount.toLocaleString("vi-VN")} VNĐ.`
              : `Còn ${daysUntilDue} ngày đến hạn: "${payment.title}" (${vendor.name}) cần thanh toán ${payment.remaining_amount.toLocaleString("vi-VN")} VNĐ.`,
      });
    }

    const contract = vendor.contract;
    if (contract && contract.status !== "cancelled" && contract.status !== "completed") {
      let emittedDepositReminder = false;

      if (
        contract.deposit_due_date &&
        !coveredDates.has(contract.deposit_due_date) &&
        contract.deposit_amount > 0 &&
        vendor.paymentSummary.totalPaid < contract.deposit_amount
      ) {
        const daysUntilDue = computeDaysUntilDue(contract.deposit_due_date);
        if (
          daysUntilDue !== null &&
          (daysUntilDue >= 0 || includeOverdue) &&
          daysUntilDue <= daysAhead
        ) {
          emittedDepositReminder = true;
          const remaining = Math.max(
            0,
            contract.deposit_amount - vendor.paymentSummary.totalPaid
          );
          const urgency = classifyUrgency(daysUntilDue);
          reminders.push({
            source: "contract",
            reminderType: "deposit",
            expenseId: null,
            vendorId: vendor.id,
            vendorName: vendor.name,
            serviceCategory: vendor.service_categories?.name || null,
            title: `Đặt cọc hợp đồng${contract.contract_code ? ` (${contract.contract_code})` : ""}`,
            dueDate: contract.deposit_due_date,
            daysUntilDue,
            urgency,
            paymentStatus: vendor.paymentSummary.totalPaid > 0 ? "deposit" : "unpaid",
            totalAmount: contract.deposit_amount,
            paidAmount: vendor.paymentSummary.totalPaid,
            remainingAmount: remaining,
            message:
              urgency === "overdue"
                ? `Quá hạn đặt cọc ${Math.abs(daysUntilDue)} ngày với nhà cung cấp "${vendor.name}" (${remaining.toLocaleString("vi-VN")} VNĐ).`
                : urgency === "due_today"
                  ? `Hôm nay là hạn đặt cọc với nhà cung cấp "${vendor.name}" (${remaining.toLocaleString("vi-VN")} VNĐ).`
                  : `Còn ${daysUntilDue} ngày đến hạn đặt cọc với nhà cung cấp "${vendor.name}" (${remaining.toLocaleString("vi-VN")} VNĐ).`,
          });
        }
      }

      if (
        contract.final_due_date &&
        !coveredDates.has(contract.final_due_date) &&
        contract.contract_value > 0 &&
        vendor.paymentSummary.totalPaid < contract.contract_value
      ) {
        const daysUntilDue = computeDaysUntilDue(contract.final_due_date);
        if (
          daysUntilDue !== null &&
          (daysUntilDue >= 0 || includeOverdue) &&
          daysUntilDue <= daysAhead
        ) {
          const alreadyAccounted = emittedDepositReminder
            ? Math.max(vendor.paymentSummary.totalPaid, contract.deposit_amount)
            : vendor.paymentSummary.totalPaid;
          const remaining = Math.max(0, contract.contract_value - alreadyAccounted);
          const urgency = classifyUrgency(daysUntilDue);
          reminders.push({
            source: "contract",
            reminderType: "final_payment",
            expenseId: null,
            vendorId: vendor.id,
            vendorName: vendor.name,
            serviceCategory: vendor.service_categories?.name || null,
            title: `Thanh toán tất toán hợp đồng${contract.contract_code ? ` (${contract.contract_code})` : ""}`,
            dueDate: contract.final_due_date,
            daysUntilDue,
            urgency,
            paymentStatus: vendor.paymentSummary.totalPaid > 0 ? "deposit" : "unpaid",
            totalAmount: contract.contract_value,
            paidAmount: vendor.paymentSummary.totalPaid,
            remainingAmount: remaining,
            message:
              urgency === "overdue"
                ? `Quá hạn thanh toán cuối ${Math.abs(daysUntilDue)} ngày với nhà cung cấp "${vendor.name}" (${remaining.toLocaleString("vi-VN")} VNĐ).`
                : urgency === "due_today"
                  ? `Hôm nay là hạn thanh toán cuối với nhà cung cấp "${vendor.name}" (${remaining.toLocaleString("vi-VN")} VNĐ).`
                  : `Còn ${daysUntilDue} ngày đến hạn thanh toán cuối với nhà cung cấp "${vendor.name}" (${remaining.toLocaleString("vi-VN")} VNĐ).`,
          });
        }
      }
    }
  }

  reminders.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

  return {
    totalReminders: reminders.length,
    overdueCount: reminders.filter((r) => r.urgency === "overdue").length,
    dueTodayCount: reminders.filter((r) => r.urgency === "due_today").length,
    urgentCount: reminders.filter((r) => r.urgency === "urgent").length,
    upcomingCount: reminders.filter((r) => r.urgency === "upcoming").length,
    totalRemainingDue: reminders.reduce((sum, r) => sum + r.remainingAmount, 0),
    reminders,
  };
};

const emitBudgetAlertsIfAny = async (wedding) => {
  const categories = await budgetRepository.findCategoriesByWedding(wedding.id);
  const summary = buildBudgetSummaryAndAlerts(wedding, categories);
  if (wedding.owner_id && summary.alerts.length > 0) {
    for (const alert of summary.alerts) {
      const type =
        alert.level === "exceeded" ? "BUDGET_EXCEEDED" : "BUDGET_WARNING";
      await budgetRepository
        .createNotificationIfNew({
          userId: wedding.owner_id,
          type,
          content: alert.message,
        })
        .catch(() => {});
    }
  }
  return summary.alerts;
};

const vendorService = {
  async getServiceCategories() {
    return vendorRepository.ensureDefaultServiceCategories();
  },

  async createServiceCategory(payload) {
    const existing = await vendorRepository.findServiceCategoryByName(
      payload.name
    );
    if (existing) {
      throw new AppError("Danh mục dịch vụ này đã tồn tại!", 409);
    }

    return vendorRepository.createServiceCategory({
      name: payload.name,
      icon: payload.icon || null,
    });
  },

  async getVendors(weddingId, queryParams, user) {
    await assertWeddingAccess(weddingId, user);
    const result = await vendorRepository.findAll({
      weddingId,
      serviceCategoryId: queryParams.service_category_id,
      status: queryParams.status,
      search: queryParams.search,
      page: queryParams.page,
      limit: queryParams.limit,
    });

    return {
      items: result.items.map(serializeVendor),
      pagination: result.pagination,
    };
  },

  async getVendorById(vendorId, user) {
    assertValidUuid(vendorId, "ID nhà cung cấp");
    const vendor = await vendorRepository.findById(vendorId);
    if (!vendor) {
      throw new AppError("Không tìm thấy nhà cung cấp!", 404);
    }

    await assertWeddingAccess(vendor.wedding_id, user);
    return serializeVendor(vendor);
  },

  async createVendor(weddingId, payload, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    if (payload.service_category_id) {
      const category = await vendorRepository.findServiceCategoryById(
        payload.service_category_id
      );
      if (!category) {
        throw new AppError("Danh mục dịch vụ không tồn tại!", 404);
      }
    }

    const encodedNote = encodeNoteAndContract(payload.note, payload.contract);
    const nextStatus =
      payload.contract?.status === "signed" && payload.status === "considering"
        ? "booked"
        : payload.status || "considering";

    const created = await vendorRepository.create({
      wedding_id: weddingId,
      service_category_id: payload.service_category_id || null,
      name: payload.name,
      phone: payload.phone || null,
      email: payload.email || null,
      address: payload.address || null,
      note: encodedNote,
      status: toDbVendorStatus(nextStatus),
    });

    await recordAuditLog({
      actorId: user?.id || null,
      action: "CREATE_VENDOR",
      entityType: "vendor",
      entityId: created.id,
      newValue: {
        wedding_id: weddingId,
        name: created.name,
        status: created.status,
      },
    });

    return serializeVendor(created);
  },

  async updateVendor(vendorId, payload, user) {
    assertValidUuid(vendorId, "ID nhà cung cấp");
    const existing = await vendorRepository.findById(vendorId);
    if (!existing) {
      throw new AppError("Không tìm thấy nhà cung cấp!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (
      payload.service_category_id !== undefined &&
      payload.service_category_id !== null
    ) {
      const category = await vendorRepository.findServiceCategoryById(
        payload.service_category_id
      );
      if (!category) {
        throw new AppError("Danh mục dịch vụ không tồn tại!", 404);
      }
    }

    const parsedExisting = parseNoteAndContract(existing.note);
    const nextNote =
      payload.note !== undefined ? payload.note : parsedExisting.note;
    const nextContract =
      payload.contract !== undefined
        ? payload.contract === null
          ? null
          : { ...(parsedExisting.contract || {}), ...payload.contract }
        : parsedExisting.contract;

    const updateData = {};
    if (payload.service_category_id !== undefined) {
      updateData.service_category_id = payload.service_category_id;
    }
    if (payload.name !== undefined) updateData.name = payload.name;
    if (payload.phone !== undefined) updateData.phone = payload.phone;
    if (payload.email !== undefined) updateData.email = payload.email;
    if (payload.address !== undefined) updateData.address = payload.address;
    if (payload.status !== undefined) {
      updateData.status = toDbVendorStatus(payload.status);
    }
    if (payload.note !== undefined || payload.contract !== undefined) {
      updateData.note = encodeNoteAndContract(nextNote, nextContract);
    }

    const updated = await vendorRepository.update(vendorId, updateData);
    return serializeVendor(updated);
  },

  async deleteVendor(vendorId, user) {
    assertValidUuid(vendorId, "ID nhà cung cấp");
    const existing = await vendorRepository.findById(vendorId);
    if (!existing) {
      throw new AppError("Không tìm thấy nhà cung cấp!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    await vendorRepository.deleteWithDetach(vendorId);
    return { id: vendorId, message: "Xóa nhà cung cấp thành công." };
  },

  async upsertContract(vendorId, contractPayload, user) {
    assertValidUuid(vendorId, "ID nhà cung cấp");
    const existing = await vendorRepository.findById(vendorId);
    if (!existing) {
      throw new AppError("Không tìm thấy nhà cung cấp!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    const parsedExisting = parseNoteAndContract(existing.note);
    const mergedContract = normalizeContractObject({
      ...(parsedExisting.contract || {}),
      ...contractPayload,
    });

    const nextVendorStatus =
      (mergedContract?.status === "signed" ||
        mergedContract?.status === "completed") &&
      (existing.status === "considering" || existing.status === "contacted")
        ? "booked"
        : toDbVendorStatus(existing.status);

    const updated = await vendorRepository.update(vendorId, {
      note: encodeNoteAndContract(parsedExisting.note, mergedContract),
      status: nextVendorStatus,
    });

    await recordAuditLog({
      actorId: user?.id || null,
      action: "UPSERT_VENDOR_CONTRACT",
      entityType: "vendor",
      entityId: vendorId,
      oldValue: parsedExisting.contract || null,
      newValue: mergedContract,
    });

    return serializeVendor(updated);
  },

  async getVendorPayments(vendorId, user) {
    assertValidUuid(vendorId, "ID nhà cung cấp");
    const vendor = await vendorRepository.findById(vendorId);
    if (!vendor) {
      throw new AppError("Không tìm thấy nhà cung cấp!", 404);
    }

    await assertWeddingAccess(vendor.wedding_id, user);
    const payments = await vendorRepository.findPaymentsByVendor(vendorId);
    return payments.map(serializePayment);
  },

  async createVendorPayment(vendorId, payload, user) {
    assertValidUuid(vendorId, "ID nhà cung cấp");
    const vendor = await vendorRepository.findById(vendorId);
    if (!vendor) {
      throw new AppError("Không tìm thấy nhà cung cấp!", 404);
    }

    const { wedding } = await assertWeddingAccess(vendor.wedding_id, user, {
      requireWrite: true,
    });

    let targetCategoryId = payload.category_id || null;
    if (targetCategoryId) {
      const category = await budgetRepository.findCategoryById(targetCategoryId);
      if (!category || category.wedding_id !== wedding.id) {
        throw new AppError(
          "Danh mục ngân sách không tồn tại hoặc không thuộc đám cưới này!",
          404
        );
      }
    } else {
      const categories = await budgetRepository.findCategoriesByWedding(
        wedding.id
      );
      if (categories.length === 0) {
        throw new AppError(
          "Chưa có danh mục ngân sách nào cho đám cưới này. Vui lòng tạo hoặc khởi tạo danh mục ngân sách trước!",
          400
        );
      }
      const vendorCatName = vendor.service_categories?.name?.toLowerCase() || "";
      const matched = categories.find(
        (c) =>
          vendorCatName &&
          (c.name.toLowerCase().includes(vendorCatName.split(" ")[0]) ||
            vendorCatName.includes(c.name.toLowerCase().split(" ")[0]))
      );
      targetCategoryId = (matched || categories[0]).id;
    }

    const estimatedAmount = toMoney(payload.estimated_amount);
    const actualAmount = toMoney(payload.actual_amount);
    const paidAmount = toMoney(payload.paid_amount);
    const paymentStatus = derivePaymentStatus({
      paymentStatus: payload.payment_status,
      paidAmount,
      actualAmount,
      estimatedAmount,
    });

    const created = await vendorRepository.createPayment({
      wedding_id: wedding.id,
      category_id: targetCategoryId,
      vendor_id: vendor.id,
      title: payload.title,
      estimated_amount: estimatedAmount,
      actual_amount: actualAmount,
      paid_amount: paidAmount,
      due_date: payload.due_date ? new Date(payload.due_date) : null,
      payment_status: paymentStatus,
    });

    if (
      paidAmount > 0 &&
      (vendor.status === "considering" || vendor.status === "contacted")
    ) {
      await vendorRepository.update(vendor.id, { status: "booked" });
    }

    const budgetAlerts = await emitBudgetAlertsIfAny(wedding);

    await recordAuditLog({
      actorId: user?.id || null,
      action: "CREATE_VENDOR_PAYMENT",
      entityType: "vendor",
      entityId: vendor.id,
      newValue: {
        expense_id: created.id,
        title: created.title,
        paid_amount: paidAmount,
        estimated_amount: estimatedAmount,
        payment_status: paymentStatus,
      },
    });

    return {
      payment: serializePayment(created),
      budgetAlerts,
    };
  },

  async updateVendorPayment(expenseId, payload, user) {
    assertValidUuid(expenseId, "ID đợt thanh toán");
    const existing = await vendorRepository.findPaymentById(expenseId);
    if (!existing || !existing.vendor_id) {
      throw new AppError("Không tìm thấy đợt thanh toán của nhà cung cấp!", 404);
    }

    const { wedding } = await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (payload.category_id) {
      const category = await budgetRepository.findCategoryById(
        payload.category_id
      );
      if (!category || category.wedding_id !== wedding.id) {
        throw new AppError(
          "Danh mục ngân sách không tồn tại hoặc không thuộc đám cưới này!",
          404
        );
      }
    }

    const nextEstimated =
      payload.estimated_amount !== undefined
        ? toMoney(payload.estimated_amount)
        : toMoney(existing.estimated_amount);
    const nextActual =
      payload.actual_amount !== undefined
        ? toMoney(payload.actual_amount)
        : toMoney(existing.actual_amount);
    const nextPaid =
      payload.paid_amount !== undefined
        ? toMoney(payload.paid_amount)
        : toMoney(existing.paid_amount);

    const hasAmountChange =
      payload.estimated_amount !== undefined ||
      payload.actual_amount !== undefined ||
      payload.paid_amount !== undefined;

    const paymentStatus =
      payload.payment_status !== undefined || hasAmountChange
        ? derivePaymentStatus({
            paymentStatus: payload.payment_status,
            paidAmount: nextPaid,
            actualAmount: nextActual,
            estimatedAmount: nextEstimated,
          })
        : existing.payment_status;

    const updated = await vendorRepository.updatePayment(expenseId, {
      ...(payload.category_id ? { category_id: payload.category_id } : {}),
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.estimated_amount !== undefined
        ? { estimated_amount: nextEstimated }
        : {}),
      ...(payload.actual_amount !== undefined
        ? { actual_amount: nextActual }
        : {}),
      ...(payload.paid_amount !== undefined
        ? { paid_amount: nextPaid }
        : {}),
      ...(payload.due_date !== undefined
        ? { due_date: payload.due_date ? new Date(payload.due_date) : null }
        : {}),
      payment_status: paymentStatus,
    });

    const budgetAlerts = await emitBudgetAlertsIfAny(wedding);

    return {
      payment: serializePayment(updated),
      budgetAlerts,
    };
  },

  async getSummary(weddingId, user) {
    await assertWeddingAccess(weddingId, user);
    const rawVendors =
      await vendorRepository.findAllByWeddingUnpaginated(weddingId);
    const vendors = rawVendors.map(serializeVendor);
    const reminderStats = collectRemindersForVendors(rawVendors, {
      daysAhead: 14,
      includeOverdue: true,
    });

    const countsByStatus = {
      considering: 0,
      contacted: 0,
      booked: 0,
      rejected: 0,
      completed: 0,
      cancelled: 0,
    };

    let signedContractsCount = 0;
    let totalContractValue = 0;
    let totalPaid = 0;
    let totalRemaining = 0;

    for (const v of vendors) {
      if (countsByStatus[v.status] !== undefined) {
        countsByStatus[v.status] += 1;
      }
      if (v.contract?.status === "signed" || v.contract?.status === "completed") {
        signedContractsCount += 1;
      }
      if (v.status !== "cancelled" && v.status !== "rejected") {
        totalContractValue += v.paymentSummary.contractValue;
        totalPaid += v.paymentSummary.totalPaid;
        totalRemaining += v.paymentSummary.totalRemaining;
      }
    }

    return {
      weddingId,
      totalVendors: vendors.length,
      countsByStatus,
      signedContractsCount,
      totalContractValue,
      totalPaid,
      totalRemaining,
      overduePaymentsCount: reminderStats.overdueCount,
      dueTodayPaymentsCount: reminderStats.dueTodayCount,
      upcomingPaymentsCount:
        reminderStats.urgentCount + reminderStats.upcomingCount,
      totalRemainingDueWithin14Days: reminderStats.totalRemainingDue,
    };
  },

  async getPaymentReminders(weddingId, { days = 14, include_overdue = true } = {}, user) {
    await assertWeddingAccess(weddingId, user);
    const rawVendors =
      await vendorRepository.findAllByWeddingUnpaginated(weddingId);
    const stats = collectRemindersForVendors(rawVendors, {
      daysAhead: days,
      includeOverdue: include_overdue,
    });

    return {
      weddingId,
      daysAhead: days,
      includeOverdue: include_overdue,
      ...stats,
    };
  },

  async dispatchPaymentReminderNotifications(weddingId, { days = 7 } = {}, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user, {
      requireWrite: true,
    });
    const rawVendors =
      await vendorRepository.findAllByWeddingUnpaginated(weddingId);
    const stats = collectRemindersForVendors(rawVendors, {
      daysAhead: days,
      includeOverdue: true,
    });

    let createdNotificationsCount = 0;
    const notifications = [];

    for (const reminder of stats.reminders) {
      const type =
        reminder.urgency === "overdue"
          ? "VENDOR_PAYMENT_OVERDUE"
          : reminder.reminderType === "deposit"
            ? "VENDOR_DEPOSIT_DUE"
            : "VENDOR_PAYMENT_DUE";

      const result = await vendorRepository.createNotificationIfNew({
        userId: wedding.owner_id,
        type,
        content: reminder.message,
      });

      if (result?.notification) {
        notifications.push(result.notification);
        if (result.created) {
          createdNotificationsCount += 1;
        }
      }
    }

    return {
      weddingId,
      daysAhead: days,
      matchedRemindersCount: stats.totalReminders,
      createdNotificationsCount,
      reminders: stats.reminders,
    };
  },
};

export default vendorService;
