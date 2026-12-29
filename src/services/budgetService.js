import prisma from "../config/db.js";
import budgetRepository from "../repositories/budgetRepository.js";
import {
  BUDGET_ALERT_THRESHOLDS,
  BUDGET_CATEGORY_TEMPLATES,
  BUDGET_TIER_PRESETS,
  allocateBudgetByTemplates,
} from "../constants/budgetCategoryTemplates.js";
import { recordAuditLog } from "../utils/auditLogger.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WARNING_PERCENT = BUDGET_ALERT_THRESHOLDS.WARNING_PERCENT;
const EXCEEDED_PERCENT = BUDGET_ALERT_THRESHOLDS.EXCEEDED_PERCENT;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

const toMoney = (value) => Math.round(Number(value || 0));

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
      "Bạn không có quyền quản trị ngân sách của đám cưới này!",
      403
    );
  }

  const isViewer = !isOwner && member?.member_role === "viewer";
  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa ngân sách!",
      403
    );
  }

  return { wedding, isAdmin: false, isOwner, isViewer };
};

export const computeEffectiveExpenseAmount = (expense) => {
  const actual = toMoney(expense?.actual_amount);
  const estimated = toMoney(expense?.estimated_amount);
  const paid = toMoney(expense?.paid_amount);
  const base = actual > 0 ? actual : estimated;
  return Math.max(base, paid);
};

export const derivePaymentStatus = ({
  paymentStatus,
  paidAmount,
  actualAmount,
  estimatedAmount,
}) => {
  if (paymentStatus) {
    return paymentStatus === "partial" ? "deposit" : paymentStatus;
  }
  const target =
    actualAmount > 0
      ? actualAmount
      : estimatedAmount > 0
        ? estimatedAmount
        : paidAmount;
  if (paidAmount <= 0) return "unpaid";
  if (target > 0 && paidAmount >= target) return "paid";
  return "deposit";
};

export const evaluateBudgetAlert = (spentAmount, budgetLimit) => {
  const spent = toMoney(spentAmount);
  const limit = toMoney(budgetLimit);

  if (limit <= 0) {
    if (spent > 0) {
      return {
        usagePercent: 100,
        alertLevel: "exceeded",
        isWarning: true,
        isExceeded: true,
        overAmount: spent,
        remainingAmount: -spent,
      };
    }
    return {
      usagePercent: 0,
      alertLevel: "safe",
      isWarning: false,
      isExceeded: false,
      overAmount: 0,
      remainingAmount: 0,
    };
  }

  // So sánh chính xác bằng phép nhân chéo để tránh làm tròn (84.999% -> 85%, 99.999% -> 100%) gây báo nhầm ngưỡng
  const isExceeded = spent * 100 >= limit * EXCEEDED_PERCENT;
  const isWarning = spent * 100 >= limit * WARNING_PERCENT;
  let usagePercent = Math.round((spent / limit) * 10000) / 100;

  if (!isExceeded && usagePercent >= EXCEEDED_PERCENT) {
    usagePercent = Number((EXCEEDED_PERCENT - 0.01).toFixed(2));
  } else if (!isWarning && usagePercent >= WARNING_PERCENT) {
    usagePercent = Number((WARNING_PERCENT - 0.01).toFixed(2));
  }

  const alertLevel = isExceeded ? "exceeded" : isWarning ? "warning" : "safe";

  return {
    usagePercent,
    alertLevel,
    isWarning,
    isExceeded,
    overAmount: Math.max(0, spent - limit),
    remainingAmount: limit - spent,
  };
};

const serializeExpense = (expense) => ({
  id: expense.id,
  wedding_id: expense.wedding_id,
  category_id: expense.category_id,
  vendor_id: expense.vendor_id ?? null,
  title: expense.title,
  estimated_amount: toMoney(expense.estimated_amount),
  actual_amount: toMoney(expense.actual_amount),
  paid_amount: toMoney(expense.paid_amount),
  effective_amount: computeEffectiveExpenseAmount(expense),
  due_date: expense.due_date ?? null,
  payment_status: expense.payment_status,
  ...(expense.budget_categories
    ? {
        budget_categories: {
          id: expense.budget_categories.id,
          name: expense.budget_categories.name,
          planned_amount: toMoney(expense.budget_categories.planned_amount),
        },
      }
    : {}),
  ...(expense.vendors !== undefined ? { vendors: expense.vendors } : {}),
});

const serializeCategoryWithStats = (category) => {
  const expenses = Array.isArray(category.expenses) ? category.expenses : [];
  const plannedAmount = toMoney(category.planned_amount);

  let estimatedAmount = 0;
  let actualAmount = 0;
  let paidAmount = 0;
  let spentAmount = 0;

  for (const exp of expenses) {
    estimatedAmount += toMoney(exp.estimated_amount);
    actualAmount += toMoney(exp.actual_amount);
    paidAmount += toMoney(exp.paid_amount);
    spentAmount += computeEffectiveExpenseAmount(exp);
  }

  const status = evaluateBudgetAlert(spentAmount, plannedAmount);

  return {
    id: category.id,
    wedding_id: category.wedding_id,
    name: category.name,
    planned_amount: plannedAmount,
    estimatedAmount,
    actualAmount,
    paidAmount,
    spentAmount,
    remainingAmount: status.remainingAmount,
    overAmount: status.overAmount,
    usagePercent: status.usagePercent,
    alertLevel: status.alertLevel,
    expenseCount: expenses.length,
  };
};

export const buildBudgetSummaryAndAlerts = (wedding, rawCategories) => {
  const categories = rawCategories.map(serializeCategoryWithStats);
  const weddingTotalBudget = toMoney(wedding.total_budget);
  const totalPlanned = categories.reduce((sum, c) => sum + c.planned_amount, 0);
  const totalEstimated = categories.reduce(
    (sum, c) => sum + c.estimatedAmount,
    0
  );
  const totalActual = categories.reduce((sum, c) => sum + c.actualAmount, 0);
  const totalPaid = categories.reduce((sum, c) => sum + c.paidAmount, 0);
  const totalSpent = categories.reduce((sum, c) => sum + c.spentAmount, 0);
  const totalExpenses = categories.reduce((sum, c) => sum + c.expenseCount, 0);

  const effectiveTotalBudget =
    weddingTotalBudget > 0 ? weddingTotalBudget : totalPlanned;
  const overallStatus = evaluateBudgetAlert(totalSpent, effectiveTotalBudget);

  const alerts = [];

  if (overallStatus.alertLevel !== "safe") {
    alerts.push({
      scope: "overall",
      targetId: wedding.id,
      targetName: wedding.title,
      level: overallStatus.alertLevel,
      thresholdPercent: overallStatus.isExceeded
        ? EXCEEDED_PERCENT
        : WARNING_PERCENT,
      usagePercent: overallStatus.usagePercent,
      budgetLimit: effectiveTotalBudget,
      spentAmount: totalSpent,
      overAmount: overallStatus.overAmount,
      message: overallStatus.isExceeded
        ? overallStatus.overAmount > 0
          ? `Tổng chi tiêu đám cưới đã vượt hạn mức ngân sách (${overallStatus.usagePercent}%).`
          : `Tổng chi tiêu đám cưới đã chạm trần ngân sách (${overallStatus.usagePercent}%).`
        : `Tổng chi tiêu đám cưới đã đạt ${overallStatus.usagePercent}% ngân sách (cảnh báo ≥ ${WARNING_PERCENT}%).`,
    });
  }

  for (const cat of categories) {
    if (cat.alertLevel !== "safe") {
      alerts.push({
        scope: "category",
        targetId: cat.id,
        targetName: cat.name,
        level: cat.alertLevel,
        thresholdPercent:
          cat.alertLevel === "exceeded" ? EXCEEDED_PERCENT : WARNING_PERCENT,
        usagePercent: cat.usagePercent,
        budgetLimit: cat.planned_amount,
        spentAmount: cat.spentAmount,
        overAmount: cat.overAmount,
        message:
          cat.alertLevel === "exceeded"
            ? cat.overAmount > 0
              ? `Danh mục "${cat.name}" đã vượt hạn mức ngân sách (${cat.usagePercent}%).`
              : `Danh mục "${cat.name}" đã chạm trần hạn mức ngân sách (${cat.usagePercent}%).`
            : `Danh mục "${cat.name}" đã sử dụng ${cat.usagePercent}% hạn mức (cảnh báo ≥ ${WARNING_PERCENT}%).`,
      });
    }
  }

  return {
    weddingId: wedding.id,
    totalBudget: weddingTotalBudget,
    effectiveTotalBudget,
    totalPlanned,
    unallocatedBudget: weddingTotalBudget - totalPlanned,
    totalEstimated,
    totalActual,
    totalPaid,
    totalUnpaid: Math.max(0, totalSpent - totalPaid),
    totalSpent,
    remainingBudget: overallStatus.remainingAmount,
    overBudgetAmount: overallStatus.overAmount,
    usagePercent: overallStatus.usagePercent,
    alertLevel: overallStatus.alertLevel,
    thresholds: {
      warningPercent: WARNING_PERCENT,
      exceededPercent: EXCEEDED_PERCENT,
    },
    categoryCount: categories.length,
    expenseCount: totalExpenses,
    warningCategoryCount: categories.filter((c) => c.alertLevel === "warning")
      .length,
    exceededCategoryCount: categories.filter((c) => c.alertLevel === "exceeded")
      .length,
    alerts,
    categories,
  };
};

const emitAlertNotifications = async (wedding, alerts) => {
  if (!wedding?.owner_id || !Array.isArray(alerts) || alerts.length === 0) {
    return;
  }

  for (const alert of alerts) {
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
};

const budgetService = {
  async getTemplates() {
    const dbTemplates = await budgetRepository.findTemplates();
    const templates =
      dbTemplates.length > 0
        ? dbTemplates.map((row) => {
            const meta = BUDGET_CATEGORY_TEMPLATES.find(
              (item) => item.name === row.name
            );
            return {
              id: row.id,
              code: meta?.code || null,
              name: row.name,
              nameEn: meta?.nameEn || null,
              suggested_percent: Number(row.suggested_percent),
              min_percent: meta?.min_percent ?? null,
              max_percent: meta?.max_percent ?? null,
              description: meta?.description || null,
            };
          })
        : BUDGET_CATEGORY_TEMPLATES.map((item) => ({
            id: null,
            code: item.code,
            name: item.name,
            nameEn: item.nameEn,
            suggested_percent: Number(item.suggested_percent),
            min_percent: item.min_percent,
            max_percent: item.max_percent,
            description: item.description,
          }));

    return {
      thresholds: {
        warningPercent: WARNING_PERCENT,
        exceededPercent: EXCEEDED_PERCENT,
      },
      tiers: Object.values(BUDGET_TIER_PRESETS),
      templates,
    };
  },

  async getSummary(weddingId, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user);
    const categories = await budgetRepository.findCategoriesByWedding(weddingId);
    return buildBudgetSummaryAndAlerts(wedding, categories);
  },

  async getAlerts(weddingId, user) {
    const summary = await this.getSummary(weddingId, user);
    return {
      weddingId: summary.weddingId,
      overallAlertLevel: summary.alertLevel,
      overallUsagePercent: summary.usagePercent,
      thresholds: summary.thresholds,
      alertCount: summary.alerts.length,
      alerts: summary.alerts,
    };
  },

  async updateTotalBudget(weddingId, totalBudget, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user, {
      requireWrite: true,
    });
    const normalizedBudget = toMoney(totalBudget);
    await budgetRepository.updateWeddingTotalBudget(
      weddingId,
      normalizedBudget
    );
    const categories = await budgetRepository.findCategoriesByWedding(weddingId);
    const summary = buildBudgetSummaryAndAlerts(
      { ...wedding, total_budget: normalizedBudget },
      categories
    );
    await emitAlertNotifications(wedding, summary.alerts);
    return summary;
  },

  async initCategoriesFromTemplates(
    weddingId,
    { total_budget, tier = "standard" } = {},
    user
  ) {
    const { wedding } = await assertWeddingAccess(weddingId, user, {
      requireWrite: true,
    });

    const preset = BUDGET_TIER_PRESETS[tier] || BUDGET_TIER_PRESETS.standard;
    const effectiveBudget =
      total_budget !== undefined
        ? toMoney(total_budget)
        : toMoney(wedding.total_budget) > 0
          ? toMoney(wedding.total_budget)
          : preset.defaultBudgetVnd;

    if (
      total_budget !== undefined ||
      toMoney(wedding.total_budget) === 0
    ) {
      await budgetRepository.updateWeddingTotalBudget(
        weddingId,
        effectiveBudget
      );
    }

    const dbTemplates = await budgetRepository.findTemplates();
    const templateInput =
      dbTemplates.length > 0
        ? dbTemplates.map((row) => {
            const meta = BUDGET_CATEGORY_TEMPLATES.find(
              (item) => item.name === row.name
            );
            const code = meta?.code || row.name;
            const tierPercent =
              meta?.code && preset.percentagesByCode[meta.code] !== undefined
                ? preset.percentagesByCode[meta.code]
                : Number(row.suggested_percent);
            return {
              code,
              name: row.name,
              suggested_percent: tierPercent,
            };
          })
        : BUDGET_CATEGORY_TEMPLATES.map((item) => ({
            code: item.code,
            name: item.name,
            suggested_percent:
              preset.percentagesByCode[item.code] ?? item.suggested_percent,
          }));

    const allocations = allocateBudgetByTemplates(
      effectiveBudget,
      templateInput
    );

    const existing = await budgetRepository.findCategoriesByWedding(weddingId);
    const existingNames = new Set(
      existing.map((item) => item.name.trim().toLowerCase())
    );

    let createdCount = 0;
    for (const item of allocations) {
      if (existingNames.has(item.name.trim().toLowerCase())) continue;
      await budgetRepository.createCategory({
        wedding_id: weddingId,
        name: item.name,
        planned_amount: toMoney(item.planned_amount),
      });
      createdCount += 1;
    }

    const summary = await this.getSummary(weddingId, user);
    return {
      tier: preset.id,
      createdCount,
      summary,
    };
  },

  async getCategories(weddingId, user) {
    await assertWeddingAccess(weddingId, user);
    const categories = await budgetRepository.findCategoriesByWedding(weddingId);
    return categories.map(serializeCategoryWithStats);
  },

  async createCategory(weddingId, categoryData, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    const duplicate = await budgetRepository.findCategoryByWeddingAndName(
      weddingId,
      categoryData.name
    );
    if (duplicate) {
      throw new AppError("Danh mục ngân sách này đã tồn tại trong sự kiện!", 409);
    }

    const created = await budgetRepository.createCategory({
      wedding_id: weddingId,
      name: categoryData.name,
      planned_amount: toMoney(categoryData.planned_amount),
    });

    return serializeCategoryWithStats(created);
  },

  async updateCategory(categoryId, updateData, user) {
    assertValidUuid(categoryId, "ID danh mục ngân sách");
    const existing = await budgetRepository.findCategoryById(categoryId);
    if (!existing) {
      throw new AppError("Không tìm thấy danh mục ngân sách!", 404);
    }

    const { wedding } = await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (
      updateData.name &&
      updateData.name.toLowerCase() !== existing.name.toLowerCase()
    ) {
      const duplicate = await budgetRepository.findCategoryByWeddingAndName(
        existing.wedding_id,
        updateData.name
      );
      if (duplicate && duplicate.id !== categoryId) {
        throw new AppError(
          "Danh mục ngân sách này đã tồn tại trong sự kiện!",
          409
        );
      }
    }

    const updated = await budgetRepository.updateCategory(categoryId, {
      ...(updateData.name !== undefined ? { name: updateData.name } : {}),
      ...(updateData.planned_amount !== undefined
        ? { planned_amount: toMoney(updateData.planned_amount) }
        : {}),
    });

    const categories = await budgetRepository.findCategoriesByWedding(
      existing.wedding_id
    );
    const summary = buildBudgetSummaryAndAlerts(wedding, categories);
    await emitAlertNotifications(wedding, summary.alerts);

    await recordAuditLog({
      actorId: user?.id || null,
      action: "UPDATE_EXPENSE",
      entityType: "expense",
      entityId: expenseId,
      oldValue: {
        title: existing.title,
        actual_amount: toMoney(existing.actual_amount),
        paid_amount: toMoney(existing.paid_amount),
        payment_status: existing.payment_status,
      },
      newValue: {
        title: updated.title,
        actual_amount: nextActual,
        paid_amount: nextPaid,
        payment_status: paymentStatus,
      },
    });

    return {
      category: serializeCategoryWithStats(updated),
      budgetAlerts: summary.alerts,
    };
  },

  async deleteCategory(categoryId, user) {
    assertValidUuid(categoryId, "ID danh mục ngân sách");
    const existing = await budgetRepository.findCategoryById(categoryId);
    if (!existing) {
      throw new AppError("Không tìm thấy danh mục ngân sách!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (existing.expenses && existing.expenses.length > 0) {
      throw new AppError(
        `Không thể xóa danh mục "${existing.name}" vì đang có ${existing.expenses.length} khoản chi. Vui lòng chuyển hoặc xóa các khoản chi trước!`,
        409
      );
    }

    await budgetRepository.deleteCategory(categoryId);
    return { id: categoryId, message: "Xóa danh mục ngân sách thành công." };
  },

  async getExpenses(weddingId, queryParams, user) {
    await assertWeddingAccess(weddingId, user);
    const result = await budgetRepository.findExpenses({
      weddingId,
      categoryId: queryParams.category_id,
      vendorId: queryParams.vendor_id,
      paymentStatus: queryParams.payment_status,
      search: queryParams.search,
      page: queryParams.page,
      limit: queryParams.limit,
    });

    return {
      items: result.items.map(serializeExpense),
      pagination: result.pagination,
    };
  },

  async getExpenseById(expenseId, user) {
    assertValidUuid(expenseId, "ID khoản chi");
    const expense = await budgetRepository.findExpenseById(expenseId);
    if (!expense) {
      throw new AppError("Không tìm thấy khoản chi!", 404);
    }

    await assertWeddingAccess(expense.wedding_id, user);
    return serializeExpense(expense);
  },

  async createExpense(weddingId, expenseData, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user, {
      requireWrite: true,
    });

    const category = await budgetRepository.findCategoryById(
      expenseData.category_id
    );
    if (!category || category.wedding_id !== weddingId) {
      throw new AppError(
        "Danh mục ngân sách không tồn tại hoặc không thuộc đám cưới này!",
        404
      );
    }

    if (expenseData.vendor_id) {
      const vendor = await prisma.vendors.findUnique({
        where: { id: expenseData.vendor_id },
        select: { id: true, wedding_id: true },
      });
      if (!vendor || vendor.wedding_id !== weddingId) {
        throw new AppError(
          "Nhà cung cấp không tồn tại hoặc không thuộc đám cưới này!",
          404
        );
      }
    }

    const estimatedAmount = toMoney(expenseData.estimated_amount);
    const actualAmount = toMoney(expenseData.actual_amount);
    const paidAmount = toMoney(expenseData.paid_amount);
    const paymentStatus = derivePaymentStatus({
      paymentStatus: expenseData.payment_status,
      paidAmount,
      actualAmount,
      estimatedAmount,
    });

    const created = await budgetRepository.createExpense({
      wedding_id: weddingId,
      category_id: expenseData.category_id,
      vendor_id: expenseData.vendor_id || null,
      title: expenseData.title,
      estimated_amount: estimatedAmount,
      actual_amount: actualAmount,
      paid_amount: paidAmount,
      due_date: expenseData.due_date ? new Date(expenseData.due_date) : null,
      payment_status: paymentStatus,
    });

    const categories = await budgetRepository.findCategoriesByWedding(weddingId);
    const summary = buildBudgetSummaryAndAlerts(wedding, categories);
    await emitAlertNotifications(wedding, summary.alerts);

    await recordAuditLog({
      actorId: user?.id || null,
      action: "CREATE_EXPENSE",
      entityType: "expense",
      entityId: created.id,
      newValue: {
        wedding_id: weddingId,
        title: created.title,
        estimated_amount: estimatedAmount,
        actual_amount: actualAmount,
        paid_amount: paidAmount,
        payment_status: paymentStatus,
      },
    });

    return {
      expense: serializeExpense(created),
      budgetAlerts: summary.alerts,
      overallUsagePercent: summary.usagePercent,
      overallAlertLevel: summary.alertLevel,
    };
  },

  async updateExpense(expenseId, updateData, user) {
    assertValidUuid(expenseId, "ID khoản chi");
    const existing = await budgetRepository.findExpenseById(expenseId);
    if (!existing) {
      throw new AppError("Không tìm thấy khoản chi!", 404);
    }

    const { wedding } = await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (updateData.category_id) {
      const category = await budgetRepository.findCategoryById(
        updateData.category_id
      );
      if (!category || category.wedding_id !== existing.wedding_id) {
        throw new AppError(
          "Danh mục ngân sách không tồn tại hoặc không thuộc đám cưới này!",
          404
        );
      }
    }

    if (updateData.vendor_id !== undefined && updateData.vendor_id !== null) {
      const vendor = await prisma.vendors.findUnique({
        where: { id: updateData.vendor_id },
        select: { id: true, wedding_id: true },
      });
      if (!vendor || vendor.wedding_id !== existing.wedding_id) {
        throw new AppError(
          "Nhà cung cấp không tồn tại hoặc không thuộc đám cưới này!",
          404
        );
      }
    }

    const nextEstimated =
      updateData.estimated_amount !== undefined
        ? toMoney(updateData.estimated_amount)
        : toMoney(existing.estimated_amount);
    const nextActual =
      updateData.actual_amount !== undefined
        ? toMoney(updateData.actual_amount)
        : toMoney(existing.actual_amount);
    const nextPaid =
      updateData.paid_amount !== undefined
        ? toMoney(updateData.paid_amount)
        : toMoney(existing.paid_amount);

    const hasAmountChange =
      updateData.estimated_amount !== undefined ||
      updateData.actual_amount !== undefined ||
      updateData.paid_amount !== undefined;

    const paymentStatus =
      updateData.payment_status !== undefined || hasAmountChange
        ? derivePaymentStatus({
            paymentStatus: updateData.payment_status,
            paidAmount: nextPaid,
            actualAmount: nextActual,
            estimatedAmount: nextEstimated,
          })
        : existing.payment_status;

    const updated = await budgetRepository.updateExpense(expenseId, {
      ...(updateData.category_id !== undefined
        ? { category_id: updateData.category_id }
        : {}),
      ...(updateData.vendor_id !== undefined
        ? { vendor_id: updateData.vendor_id }
        : {}),
      ...(updateData.title !== undefined ? { title: updateData.title } : {}),
      ...(updateData.estimated_amount !== undefined
        ? { estimated_amount: nextEstimated }
        : {}),
      ...(updateData.actual_amount !== undefined
        ? { actual_amount: nextActual }
        : {}),
      ...(updateData.paid_amount !== undefined
        ? { paid_amount: nextPaid }
        : {}),
      ...(updateData.due_date !== undefined
        ? {
            due_date: updateData.due_date
              ? new Date(updateData.due_date)
              : null,
          }
        : {}),
      payment_status: paymentStatus,
    });

    const categories = await budgetRepository.findCategoriesByWedding(
      existing.wedding_id
    );
    const summary = buildBudgetSummaryAndAlerts(wedding, categories);
    await emitAlertNotifications(wedding, summary.alerts);

    await recordAuditLog({
      actorId: user?.id || null,
      action: "UPDATE_EXPENSE",
      entityType: "expense",
      entityId: expenseId,
      oldValue: {
        title: existing.title,
        actual_amount: toMoney(existing.actual_amount),
        paid_amount: toMoney(existing.paid_amount),
        payment_status: existing.payment_status,
      },
      newValue: {
        title: updated.title,
        actual_amount: nextActual,
        paid_amount: nextPaid,
        payment_status: paymentStatus,
      },
    });

    return {
      expense: serializeExpense(updated),
      budgetAlerts: summary.alerts,
      overallUsagePercent: summary.usagePercent,
      overallAlertLevel: summary.alertLevel,
    };
  },

  async deleteExpense(expenseId, user) {
    assertValidUuid(expenseId, "ID khoản chi");
    const existing = await budgetRepository.findExpenseById(expenseId);
    if (!existing) {
      throw new AppError("Không tìm thấy khoản chi!", 404);
    }

    const { wedding } = await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    await budgetRepository.deleteExpense(expenseId);

    await recordAuditLog({
      actorId: user?.id || null,
      action: "DELETE_EXPENSE",
      entityType: "expense",
      entityId: expenseId,
      oldValue: {
        wedding_id: existing.wedding_id,
        title: existing.title,
        actual_amount: toMoney(existing.actual_amount),
      },
      newValue: { deleted: true },
    });

    const categories = await budgetRepository.findCategoriesByWedding(
      existing.wedding_id
    );
    const summary = buildBudgetSummaryAndAlerts(wedding, categories);

    return {
      id: expenseId,
      message: "Xóa khoản chi thành công.",
      budgetAlerts: summary.alerts,
      overallUsagePercent: summary.usagePercent,
      overallAlertLevel: summary.alertLevel,
    };
  },
};

export default budgetService;
