import prisma from "../config/db.js";
import { TASK_MILESTONES } from "../constants/taskTemplates.js";
import { deleteImage } from "./uploadService.js";
import { extractCloudinaryPublicId } from "./albumService.js";
import { recordAuditLog } from "../utils/auditLogger.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_ROLES = new Set(["couple", "guest", "admin"]);

const BILLING_CYCLES = {
  event: { id: "event", label: "Theo 1 Sự kiện", durationDays: 180 },
  lifetime: { id: "lifetime", label: "Lưu trữ Vĩnh viễn", durationDays: null },
};

const PLAN_LABELS = {
  free: "Cơ Bản",
  pro: "Pro — Mùa Cưới",
  vip: "VIP — Trọn Gói",
};

const AI_KILL_SWITCH_KEY = "ai_chatbot_enabled";
const AI_KILL_SWITCH_REASON_KEY = "ai_kill_switch_reason";
const AI_BUDGET_KEY = "ai_monthly_budget_vnd";
const AI_DAILY_TOKEN_LIMIT_KEY = "llm_daily_token_limit";
const DEFAULT_AI_BUDGET_VND = 600000;

const PROTECTED_SETTING_KEYS = new Set([
  "maintenance_mode",
  AI_KILL_SWITCH_KEY,
  AI_BUDGET_KEY,
  AI_DAILY_TOKEN_LIMIT_KEY,
]);

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id).trim())) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
  return String(id).trim();
};

const buildDateBuckets = (days = 7) => {
  const buckets = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = `${String(d.getDate()).padStart(2, "0")}/${String(
      d.getMonth() + 1
    ).padStart(2, "0")}`;
    buckets.push({ key, label, users: 0, orders: 0, revenue: 0, aiCalls: 0 });
  }
  return buckets;
};

const buildAuditLogWhere = ({
  search = "",
  action = "all",
  entityType = "all",
  actorId = "",
  entityId = "",
  range = "all",
  from = "",
  to = "",
} = {}) => {
  const where = {};

  if (action && action !== "all") {
    where.action = String(action).trim();
  }
  if (entityType && entityType !== "all") {
    where.entity_type = String(entityType).trim();
  }
  if (actorId && UUID_REGEX.test(String(actorId).trim())) {
    where.actor_id = String(actorId).trim();
  }
  if (entityId && UUID_REGEX.test(String(entityId).trim())) {
    where.entity_id = String(entityId).trim();
  }

  const createdFilter = {};
  if (range === "24h" || range === "7d" || range === "30d") {
    const since = new Date();
    if (range === "24h") {
      since.setHours(since.getHours() - 24);
    } else {
      since.setDate(since.getDate() - (range === "7d" ? 7 : 30));
    }
    createdFilter.gte = since;
  }
  if (from) {
    const parsedFrom = new Date(from);
    if (!Number.isNaN(parsedFrom.getTime())) {
      createdFilter.gte = parsedFrom;
    }
  }
  if (to) {
    const parsedTo = new Date(to);
    if (!Number.isNaN(parsedTo.getTime())) {
      createdFilter.lte = parsedTo;
    }
  }
  if (Object.keys(createdFilter).length > 0) {
    where.created_at = createdFilter;
  }

  if (search && String(search).trim()) {
    const q = String(search).trim();
    const orList = [
      { action: { contains: q, mode: "insensitive" } },
      { entity_type: { contains: q, mode: "insensitive" } },
      { users: { full_name: { contains: q, mode: "insensitive" } } },
      { users: { email: { contains: q, mode: "insensitive" } } },
    ];
    if (UUID_REGEX.test(q)) {
      orList.push({ entity_id: q });
      orList.push({ actor_id: q });
    }
    where.OR = orList;
  }

  return where;
};

const escapeCsvCell = (value) => {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const upsertSettingRecord = async (tx, key, value, actorId) => {
  return tx.system_settings.upsert({
    where: { key },
    create: {
      key,
      value,
      updated_by: actorId,
    },
    update: {
      value,
      updated_by: actorId,
      updated_at: new Date(),
    },
  });
};

const adminService = {
  async isAiChatbotEnabled() {
    const setting = await prisma.system_settings.findUnique({
      where: { key: AI_KILL_SWITCH_KEY },
    });
    if (!setting) return true;
    return String(setting.value).trim().toLowerCase() !== "false";
  },

  async getOverviewStats() {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setHours(0, 0, 0, 0);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      totalUsers,
      activeUsers,
      adminCount,
      totalWeddings,
      publishedInvitations,
      totalGuests,
      rsvpGroups,
      orderStatusGroups,
      paidRevenueAgg,
      aiUsageAgg,
      aiSessionsCount,
      recentUsers7d,
      recentOrders7d,
      recentAi7d,
      latestOrders,
      latestWeddings,
      aiSetting,
      aiReasonSetting,
      budgetSetting,
      dailyTokenSetting,
      openPhotoReports,
      allFeedbackLogs,
      totalAuditLogs,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { is_active: true } }),
      prisma.user.count({ where: { role: "admin" } }),
      prisma.weddings.count(),
      prisma.invitations.count({ where: { is_published: true } }),
      prisma.guests.count(),
      prisma.guests.groupBy({
        by: ["rsvp_status"],
        _count: { _all: true },
      }),
      prisma.subscription_orders.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.subscription_orders.aggregate({
        where: { status: "paid" },
        _sum: { final_amount: true },
      }),
      prisma.llm_usage_logs.aggregate({
        _count: { _all: true },
        _sum: { input_tokens: true, output_tokens: true, cost: true },
      }),
      prisma.chat_sessions.count(),
      prisma.user.findMany({
        where: { created_at: { gte: sevenDaysAgo } },
        select: { created_at: true },
      }),
      prisma.subscription_orders.findMany({
        where: { created_at: { gte: sevenDaysAgo } },
        select: { created_at: true, status: true, final_amount: true },
      }),
      prisma.llm_usage_logs.findMany({
        where: { created_at: { gte: sevenDaysAgo } },
        select: { created_at: true },
      }),
      prisma.subscription_orders.findMany({
        orderBy: { created_at: "desc" },
        take: 5,
        include: {
          users: { select: { id: true, full_name: true, email: true } },
        },
      }),
      prisma.weddings.findMany({
        orderBy: { wedding_date: "desc" },
        take: 5,
        include: {
          users: { select: { full_name: true, email: true } },
          invitations: { select: { is_published: true } },
          _count: { select: { guests: true, tasks: true } },
        },
      }),
      prisma.system_settings.findUnique({ where: { key: AI_KILL_SWITCH_KEY } }),
      prisma.system_settings.findUnique({
        where: { key: AI_KILL_SWITCH_REASON_KEY },
      }),
      prisma.system_settings.findUnique({ where: { key: AI_BUDGET_KEY } }),
      prisma.system_settings.findUnique({
        where: { key: AI_DAILY_TOKEN_LIMIT_KEY },
      }),
      prisma.photo_reports.count({ where: { status: "open" } }),
      prisma.audit_logs.findMany({
        where: { action: "USER_FEEDBACK" },
        select: { new_value: true },
      }),
      prisma.audit_logs.count(),
    ]);

    const rsvpMap = { attending: 0, declined: 0, pending: 0 };
    for (const row of rsvpGroups) {
      const key = String(row.rsvp_status || "pending").toLowerCase();
      if (key === "attending" || key === "accepted") {
        rsvpMap.attending += row._count._all;
      } else if (key === "declined") {
        rsvpMap.declined += row._count._all;
      } else {
        rsvpMap.pending += row._count._all;
      }
    }

    const orderMap = { pending: 0, paid: 0, rejected: 0 };
    for (const row of orderStatusGroups) {
      const key = String(row.status || "pending").toLowerCase();
      orderMap[key] = (orderMap[key] || 0) + row._count._all;
    }

    const buckets = buildDateBuckets(7);
    const bucketIndex = new Map(buckets.map((b) => [b.key, b]));

    for (const u of recentUsers7d) {
      const key = u.created_at.toISOString().slice(0, 10);
      if (bucketIndex.has(key)) bucketIndex.get(key).users += 1;
    }
    for (const o of recentOrders7d) {
      const key = o.created_at.toISOString().slice(0, 10);
      if (bucketIndex.has(key)) {
        bucketIndex.get(key).orders += 1;
        if (o.status === "paid") {
          bucketIndex.get(key).revenue += Number(o.final_amount || 0);
        }
      }
    }
    for (const log of recentAi7d) {
      const key = log.created_at.toISOString().slice(0, 10);
      if (bucketIndex.has(key)) bucketIndex.get(key).aiCalls += 1;
    }

    const rsvpResponded = rsvpMap.attending + rsvpMap.declined;
    const rsvpRate =
      totalGuests > 0 ? Math.round((rsvpResponded / totalGuests) * 100) : 0;

    const openFeedbacks = allFeedbackLogs.filter(
      (row) => (row.new_value?.status || "open") !== "resolved"
    ).length;

    return {
      kpis: {
        totalUsers,
        activeUsers,
        lockedUsers: totalUsers - activeUsers,
        adminCount,
        totalWeddings,
        publishedInvitations,
        openPhotoReports,
        openFeedbacks,
        totalAuditLogs,
        totalGuests,
        rsvpAttending: rsvpMap.attending,
        rsvpDeclined: rsvpMap.declined,
        rsvpPending: rsvpMap.pending,
        rsvpRate,
        pendingOrders: orderMap.pending || 0,
        paidOrders: orderMap.paid || 0,
        rejectedOrders: orderMap.rejected || 0,
        totalRevenue: Number(paidRevenueAgg._sum.final_amount || 0),
        aiSessions: aiSessionsCount,
        aiCalls: aiUsageAgg._count._all || 0,
        aiTotalTokens:
          (aiUsageAgg._sum.input_tokens || 0) +
          (aiUsageAgg._sum.output_tokens || 0),
        aiTotalCostUsd: Number(aiUsageAgg._sum.cost || 0),
      },
      systemStatus: {
        apiHealthy: true,
        aiChatbotEnabled: aiSetting ? aiSetting.value !== "false" : true,
        reason: aiReasonSetting?.value || "",
        aiMonthlyBudgetVnd: budgetSetting
          ? Number(budgetSetting.value) || DEFAULT_AI_BUDGET_VND
          : DEFAULT_AI_BUDGET_VND,
        aiDailyTokenLimit: dailyTokenSetting
          ? Number(dailyTokenSetting.value) || 0
          : 0,
      },
      trend7d: buckets,
      latestOrders: latestOrders.map((o) => ({
        id: o.id,
        order_code: o.order_code,
        plan_id: o.plan_id,
        plan_name: PLAN_LABELS[o.plan_id] || o.plan_id,
        cycle_id: o.cycle_id,
        final_amount: Number(o.final_amount),
        status: o.status,
        transfer_note: o.transfer_note,
        created_at: o.created_at,
        user: o.users,
      })),
      latestWeddings: latestWeddings.map((w) => ({
        id: w.id,
        title: w.title,
        bride_name: w.bride_name,
        groom_name: w.groom_name,
        slug: w.slug,
        status: w.status,
        is_published: Boolean(w.invitations?.is_published),
        wedding_date: w.wedding_date,
        event_date: w.wedding_date,
        owner: w.users,
        guestCount: w._count.guests,
        taskCount: w._count.tasks,
      })),
    };
  },

  async listUsers({
    search = "",
    role = "all",
    status = "all",
    page = 1,
    limit = 12,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 12));
    const where = {};

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { full_name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ];
    }
    if (role && role !== "all" && ALLOWED_ROLES.has(role)) {
      where.role = role;
    }
    if (status === "active") where.is_active = true;
    if (status === "locked") where.is_active = false;

    const [total, rows] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: { created_at: "desc" },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        select: {
          id: true,
          email: true,
          full_name: true,
          role: true,
          is_active: true,
          created_at: true,
          subscriptions: {
            select: { plan_id: true, status: true, expires_at: true },
          },
          _count: {
            select: { weddings: true, subscription_orders: true },
          },
        },
      }),
    ]);

    return {
      items: rows.map((u) => ({
        id: u.id,
        email: u.email,
        full_name: u.full_name,
        role: u.role,
        is_active: u.is_active,
        created_at: u.created_at,
        plan_id: u.subscriptions?.plan_id || "free",
        plan_name: PLAN_LABELS[u.subscriptions?.plan_id || "free"] || "Cơ Bản",
        weddingCount: u._count.weddings,
        orderCount: u._count.subscription_orders,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async updateUser(actorId, userId, { role, is_active }) {
    const cleanId = assertValidUuid(userId, "ID người dùng");
    const existing = await prisma.user.findUnique({
      where: { id: cleanId },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        is_active: true,
      },
    });

    if (!existing) {
      throw new AppError("Không tìm thấy tài khoản người dùng.", 404);
    }

    if (actorId === cleanId) {
      if (is_active === false) {
        throw new AppError(
          "Bạn không thể tự khóa tài khoản Quản trị viên của chính mình.",
          400
        );
      }
      if (role && role !== "admin") {
        throw new AppError(
          "Bạn không thể tự hạ quyền Quản trị viên của chính mình.",
          400
        );
      }
    }

    const updateData = {};
    if (typeof role === "string") {
      updateData.role = role;
    }
    if (typeof is_active === "boolean") {
      updateData.is_active = is_active;
    }

    return prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: cleanId },
        data: updateData,
        select: {
          id: true,
          email: true,
          full_name: true,
          role: true,
          is_active: true,
          created_at: true,
        },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPDATE_USER",
        entityType: "user",
        entityId: cleanId,
        oldValue: { role: existing.role, is_active: existing.is_active },
        newValue: { role: user.role, is_active: user.is_active },
      });

      return user;
    });
  },

  async listWeddings({
    search = "",
    status = "all",
    page = 1,
    limit = 10,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 10));
    const where = {};

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { bride_name: { contains: q, mode: "insensitive" } },
        { groom_name: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
      ];
    }
    if (status && status !== "all") {
      where.status = status;
    }

    const [total, rows] = await Promise.all([
      prisma.weddings.count({ where }),
      prisma.weddings.findMany({
        where,
        orderBy: { wedding_date: "desc" },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: {
          users: { select: { id: true, full_name: true, email: true } },
          invitations: { select: { is_published: true } },
          _count: {
            select: {
              guests: true,
              tasks: true,
              expenses: true,
              wedding_members: true,
            },
          },
        },
      }),
    ]);

    return {
      items: rows.map((w) => ({
        id: w.id,
        title: w.title,
        bride_name: w.bride_name,
        groom_name: w.groom_name,
        wedding_date: w.wedding_date,
        event_date: w.wedding_date,
        venue_name: w.venue_name,
        slug: w.slug,
        status: w.status,
        total_budget: Number(w.total_budget || 0),
        is_published: Boolean(w.invitations?.is_published),
        owner: w.users,
        counts: w._count,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async listSubscriptionOrders({
    search = "",
    status = "all",
    page = 1,
    limit = 12,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 12));
    const where = {};

    if (status && status !== "all") {
      where.status = status;
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { order_code: { contains: q, mode: "insensitive" } },
        { transfer_note: { contains: q, mode: "insensitive" } },
        { users: { full_name: { contains: q, mode: "insensitive" } } },
        { users: { email: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [total, rows, statusSummary, revenueAgg] = await Promise.all([
      prisma.subscription_orders.count({ where }),
      prisma.subscription_orders.findMany({
        where,
        orderBy: { created_at: "desc" },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: {
          users: { select: { id: true, full_name: true, email: true } },
          weddings: { select: { id: true, title: true, slug: true } },
        },
      }),
      prisma.subscription_orders.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.subscription_orders.aggregate({
        where: { status: "paid" },
        _sum: { final_amount: true },
      }),
    ]);

    const counts = { all: 0, pending: 0, paid: 0, rejected: 0 };
    for (const s of statusSummary) {
      counts[s.status] = s._count._all;
      counts.all += s._count._all;
    }

    return {
      summary: {
        ...counts,
        totalRevenue: Number(revenueAgg._sum.final_amount || 0),
      },
      items: rows.map((o) => ({
        id: o.id,
        order_code: o.order_code,
        plan_id: o.plan_id,
        plan_name: PLAN_LABELS[o.plan_id] || o.plan_id,
        cycle_id: o.cycle_id,
        cycle_label: BILLING_CYCLES[o.cycle_id]?.label || o.cycle_id,
        promo_code: o.promo_code,
        discount_percent: o.discount_percent,
        original_amount: Number(o.original_amount),
        final_amount: Number(o.final_amount),
        payment_method: o.payment_method,
        transfer_note: o.transfer_note,
        status: o.status,
        paid_at: o.paid_at,
        created_at: o.created_at,
        user: o.users,
        wedding: o.weddings,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async approveSubscriptionOrder(actorId, orderId) {
    const cleanId = assertValidUuid(orderId, "ID đơn hàng");

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM subscription_orders WHERE id = ${cleanId}::uuid FOR UPDATE
      `;

      const order = await tx.subscription_orders.findUnique({
        where: { id: cleanId },
      });

      if (!order) {
        throw new AppError("Không tìm thấy đơn hàng cần duyệt.", 404);
      }
      if (order.status === "paid") {
        throw new AppError("Đơn hàng này đã được duyệt trước đó.", 400);
      }
      if (order.status === "rejected" || order.status === "cancelled") {
        throw new AppError(
          "Đơn hàng đã bị từ chối hoặc hủy, không thể phê duyệt.",
          400
        );
      }

      const cycle = BILLING_CYCLES[order.cycle_id] || BILLING_CYCLES.event;
      const now = new Date();
      const expiresAt = cycle.durationDays
        ? new Date(now.getTime() + cycle.durationDays * 24 * 60 * 60 * 1000)
        : null;

      const updatedOrder = await tx.subscription_orders.update({
        where: { id: order.id },
        data: {
          status: "paid",
          paid_at: now,
        },
      });

      const subscription = await tx.subscriptions.upsert({
        where: { user_id: order.user_id },
        create: {
          user_id: order.user_id,
          wedding_id: order.wedding_id || null,
          plan_id: order.plan_id,
          cycle_id: order.cycle_id,
          status: "active",
          started_at: now,
          expires_at: expiresAt,
        },
        update: {
          wedding_id: order.wedding_id || undefined,
          plan_id: order.plan_id,
          cycle_id: order.cycle_id,
          status: "active",
          started_at: now,
          expires_at: expiresAt,
        },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_APPROVE_ORDER",
        entityType: "subscription_order",
        entityId: order.id,
        oldValue: { status: order.status },
        newValue: {
          status: "paid",
          plan_id: order.plan_id,
          final_amount: Number(order.final_amount),
        },
      });

      return { updatedOrder, subscription };
    });

    return {
      orderId: result.updatedOrder.id,
      status: result.updatedOrder.status,
      paidAt: result.updatedOrder.paid_at,
      planId: result.subscription.plan_id,
    };
  },

  async rejectSubscriptionOrder(actorId, orderId, reason = "") {
    const cleanId = assertValidUuid(orderId, "ID đơn hàng");
    const order = await prisma.subscription_orders.findUnique({
      where: { id: cleanId },
    });

    if (!order) {
      throw new AppError("Không tìm thấy đơn hàng.", 404);
    }
    if (order.status !== "pending") {
      throw new AppError(
        "Chỉ có thể từ chối các đơn hàng đang ở trạng thái chờ duyệt.",
        400
      );
    }

    const updatedOrder = await prisma.$transaction(async (tx) => {
      const updated = await tx.subscription_orders.update({
        where: { id: order.id },
        data: { status: "rejected" },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_REJECT_ORDER",
        entityType: "subscription_order",
        entityId: order.id,
        oldValue: { status: order.status },
        newValue: {
          status: "rejected",
          reason: String(reason || "").trim() || null,
        },
      });

      return updated;
    });

    return {
      orderId: updatedOrder.id,
      status: updatedOrder.status,
    };
  },

  async getAiOpsOverview() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [
      usageAgg,
      todayUsageAgg,
      modelGroups,
      recentUsage,
      recentTools,
      toolStatusGroups,
      promptCount,
      sessionCount,
      aiSetting,
      aiReasonSetting,
      budgetSetting,
      dailyTokenSetting,
    ] = await Promise.all([
      prisma.llm_usage_logs.aggregate({
        _count: { _all: true },
        _sum: { input_tokens: true, output_tokens: true, cost: true },
      }),
      prisma.llm_usage_logs.aggregate({
        where: { created_at: { gte: startOfDay } },
        _sum: { input_tokens: true, output_tokens: true },
      }),
      prisma.llm_usage_logs.groupBy({
        by: ["model"],
        _count: { _all: true },
        _sum: { input_tokens: true, output_tokens: true, cost: true },
      }),
      prisma.llm_usage_logs.findMany({
        orderBy: { created_at: "desc" },
        take: 15,
        include: {
          chat_sessions: {
            select: {
              mode: true,
              weddings: { select: { title: true } },
            },
          },
        },
      }),
      prisma.chat_tool_logs.findMany({
        orderBy: { created_at: "desc" },
        take: 20,
        include: {
          chat_sessions: {
            select: {
              mode: true,
              weddings: { select: { title: true } },
            },
          },
        },
      }),
      prisma.chat_tool_logs.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.chatbot_prompts.count(),
      prisma.chat_sessions.count(),
      prisma.system_settings.findUnique({ where: { key: AI_KILL_SWITCH_KEY } }),
      prisma.system_settings.findUnique({
        where: { key: AI_KILL_SWITCH_REASON_KEY },
      }),
      prisma.system_settings.findUnique({ where: { key: AI_BUDGET_KEY } }),
      prisma.system_settings.findUnique({
        where: { key: AI_DAILY_TOKEN_LIMIT_KEY },
      }),
    ]);

    const totalCostUsd = Number(usageAgg._sum.cost || 0);
    const estimatedCostVnd = Math.round(totalCostUsd * 25500);
    const monthlyBudgetVnd = budgetSetting
      ? Number(budgetSetting.value) || DEFAULT_AI_BUDGET_VND
      : DEFAULT_AI_BUDGET_VND;
    const budgetPercent =
      monthlyBudgetVnd > 0
        ? Math.min(100, Math.round((estimatedCostVnd / monthlyBudgetVnd) * 100))
        : 0;

    const dailyTokenLimit = dailyTokenSetting
      ? Number(dailyTokenSetting.value) || 0
      : 0;
    const todayTokens =
      (todayUsageAgg._sum.input_tokens || 0) +
      (todayUsageAgg._sum.output_tokens || 0);

    const toolSummary = { success: 0, pending: 0, cancelled: 0, error: 0 };
    for (const g of toolStatusGroups) {
      const st = String(g.status || "").toLowerCase();
      if (st === "success") toolSummary.success += g._count._all;
      else if (st === "pending") toolSummary.pending += g._count._all;
      else if (st === "cancelled") toolSummary.cancelled += g._count._all;
      else toolSummary.error += g._count._all;
    }

    return {
      killSwitch: {
        enabled: aiSetting ? aiSetting.value !== "false" : true,
        reason: aiReasonSetting?.value || "",
        updatedAt: aiSetting?.updated_at || null,
      },
      budget: {
        monthlyBudgetVnd,
        estimatedCostVnd,
        totalCostUsd,
        budgetPercent,
        dailyTokenLimit,
        todayTokens,
      },
      totals: {
        sessions: sessionCount,
        prompts: promptCount,
        calls: usageAgg._count._all || 0,
        inputTokens: usageAgg._sum.input_tokens || 0,
        outputTokens: usageAgg._sum.output_tokens || 0,
        totalTokens:
          (usageAgg._sum.input_tokens || 0) +
          (usageAgg._sum.output_tokens || 0),
        toolSuccess: toolSummary.success,
        toolPending: toolSummary.pending,
        toolCancelled: toolSummary.cancelled,
        toolErrors: toolSummary.error,
      },
      byModel: modelGroups.map((m) => ({
        model: m.model,
        calls: m._count._all,
        inputTokens: m._sum.input_tokens || 0,
        outputTokens: m._sum.output_tokens || 0,
        costUsd: Number(m._sum.cost || 0),
      })),
      recentUsage: recentUsage.map((u) => ({
        id: u.id,
        model: u.model,
        input_tokens: u.input_tokens,
        output_tokens: u.output_tokens,
        cost: Number(u.cost || 0),
        created_at: u.created_at,
        mode: u.chat_sessions?.mode || "owner",
        weddingTitle: u.chat_sessions?.weddings?.title || "—",
      })),
      recentTools: recentTools.map((t) => ({
        id: t.id,
        tool_name: t.tool_name,
        status: t.status,
        confirmed_by_user: t.confirmed_by_user,
        input: t.input,
        created_at: t.created_at,
        mode: t.chat_sessions?.mode || "owner",
        weddingTitle: t.chat_sessions?.weddings?.title || "—",
      })),
    };
  },

  async updateAiSettings(
    actorId,
    { enabled, monthlyBudgetVnd, dailyTokenLimit, reason }
  ) {
    const [prevAi, prevReason, prevBudget, prevLimit] = await Promise.all([
      prisma.system_settings.findUnique({ where: { key: AI_KILL_SWITCH_KEY } }),
      prisma.system_settings.findUnique({
        where: { key: AI_KILL_SWITCH_REASON_KEY },
      }),
      prisma.system_settings.findUnique({ where: { key: AI_BUDGET_KEY } }),
      prisma.system_settings.findUnique({
        where: { key: AI_DAILY_TOKEN_LIMIT_KEY },
      }),
    ]);

    return prisma.$transaction(async (tx) => {
      if (typeof enabled === "boolean") {
        await upsertSettingRecord(
          tx,
          AI_KILL_SWITCH_KEY,
          enabled ? "true" : "false",
          actorId
        );
        if (enabled && reason === undefined) {
          await upsertSettingRecord(tx, AI_KILL_SWITCH_REASON_KEY, "", actorId);
        }
      }

      if (reason !== undefined) {
        await upsertSettingRecord(
          tx,
          AI_KILL_SWITCH_REASON_KEY,
          String(reason || "").trim().slice(0, 255),
          actorId
        );
      }

      if (monthlyBudgetVnd !== undefined) {
        await upsertSettingRecord(
          tx,
          AI_BUDGET_KEY,
          String(Math.round(Number(monthlyBudgetVnd))),
          actorId
        );
      }

      if (dailyTokenLimit !== undefined) {
        await upsertSettingRecord(
          tx,
          AI_DAILY_TOKEN_LIMIT_KEY,
          String(Math.round(Number(dailyTokenLimit))),
          actorId
        );
      }

      const [aiSetting, reasonSetting, budgetSetting, limitSetting] =
        await Promise.all([
          tx.system_settings.findUnique({ where: { key: AI_KILL_SWITCH_KEY } }),
          tx.system_settings.findUnique({
            where: { key: AI_KILL_SWITCH_REASON_KEY },
          }),
          tx.system_settings.findUnique({ where: { key: AI_BUDGET_KEY } }),
          tx.system_settings.findUnique({
            where: { key: AI_DAILY_TOKEN_LIMIT_KEY },
          }),
        ]);

      const nextState = {
        enabled: aiSetting ? aiSetting.value !== "false" : true,
        reason: reasonSetting?.value || "",
        monthlyBudgetVnd: budgetSetting
          ? Number(budgetSetting.value) || DEFAULT_AI_BUDGET_VND
          : DEFAULT_AI_BUDGET_VND,
        dailyTokenLimit: limitSetting ? Number(limitSetting.value) || 0 : 0,
      };

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPDATE_AI_SETTINGS",
        entityType: "system_settings",
        entityId: null,
        oldValue: {
          enabled: prevAi ? prevAi.value !== "false" : true,
          reason: prevReason?.value || "",
          monthlyBudgetVnd: prevBudget
            ? Number(prevBudget.value) || DEFAULT_AI_BUDGET_VND
            : DEFAULT_AI_BUDGET_VND,
          dailyTokenLimit: prevLimit ? Number(prevLimit.value) || 0 : 0,
        },
        newValue: nextState,
      });

      return {
        ...nextState,
        updatedAt: aiSetting?.updated_at || new Date(),
      };
    });
  },

  async listPhotoReports({
    status = "all",
    search = "",
    page = 1,
    limit = 12,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 12));
    const where = {};

    if (status && ["open", "resolved", "dismissed"].includes(status)) {
      where.status = status;
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { reason: { contains: q, mode: "insensitive" } },
        { reporter_name: { contains: q, mode: "insensitive" } },
        { photos: { caption: { contains: q, mode: "insensitive" } } },
        {
          photos: {
            albums: {
              weddings: { title: { contains: q, mode: "insensitive" } },
            },
          },
        },
      ];
    }

    const [total, rows, statusSummary] = await Promise.all([
      prisma.photo_reports.count({ where }),
      prisma.photo_reports.findMany({
        where,
        orderBy: [{ status: "asc" }, { created_at: "desc" }],
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: {
          photos: {
            include: {
              guests: { select: { id: true, full_name: true } },
              albums: {
                select: {
                  id: true,
                  title: true,
                  weddings: { select: { id: true, title: true, slug: true } },
                },
              },
            },
          },
        },
      }),
      prisma.photo_reports.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ]);

    const summary = { all: 0, open: 0, resolved: 0, dismissed: 0 };
    for (const s of statusSummary) {
      summary[s.status] = s._count._all;
      summary.all += s._count._all;
    }

    return {
      summary,
      items: rows.map((r) => ({
        id: r.id,
        photo_id: r.photo_id,
        reporter_name: r.reporter_name || "Khách ẩn danh",
        reason: r.reason,
        status: r.status,
        created_at: r.created_at,
        photo: r.photos
          ? {
              id: r.photos.id,
              url: r.photos.url,
              caption: r.photos.caption,
              is_approved: r.photos.is_approved,
              created_at: r.photos.created_at,
              uploaderName:
                r.photos.guests?.full_name || "Cặp đôi / Khách mời",
              albumTitle: r.photos.albums?.title || "Album ảnh",
              wedding: r.photos.albums?.weddings || null,
            }
          : null,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async resolvePhotoReport(actorId, reportId, { action }) {
    const cleanId = assertValidUuid(reportId, "ID báo cáo ảnh");
    const report = await prisma.photo_reports.findUnique({
      where: { id: cleanId },
      include: {
        photos: {
          select: { id: true, url: true, caption: true, is_approved: true },
        },
      },
    });

    if (!report) {
      throw new AppError("Không tìm thấy báo cáo ảnh cần xử lý.", 404);
    }

    if (action === "delete_photo") {
      const photoUrl = report.photos?.url || null;
      await prisma.$transaction(async (tx) => {
        if (report.photos) {
          await tx.photos.delete({ where: { id: report.photo_id } });
        } else {
          await tx.photo_reports.delete({ where: { id: report.id } });
        }

        await recordAuditLog({
          tx,
          actorId,
          action: "ADMIN_DELETE_PHOTO",
          entityType: "photo",
          entityId: report.photo_id,
          oldValue: {
            url: photoUrl,
            caption: report.photos?.caption || null,
            report_reason: report.reason,
          },
          newValue: { deleted: true },
        });
      });

      const publicId = extractCloudinaryPublicId(photoUrl);
      if (publicId) {
        await deleteImage(publicId).catch(() => {});
      }

      return {
        reportId: report.id,
        action,
        message: "Đã xóa vĩnh viễn ảnh vi phạm khỏi hệ thống.",
      };
    }

    if (action === "hide_photo") {
      await prisma.$transaction(async (tx) => {
        await tx.photos.update({
          where: { id: report.photo_id },
          data: { is_approved: false },
        });

        await tx.photo_reports.updateMany({
          where: { photo_id: report.photo_id, status: "open" },
          data: { status: "resolved" },
        });

        await tx.photo_reports.update({
          where: { id: report.id },
          data: { status: "resolved" },
        });

        await recordAuditLog({
          tx,
          actorId,
          action: "ADMIN_HIDE_PHOTO",
          entityType: "photo",
          entityId: report.photo_id,
          oldValue: {
            is_approved: report.photos?.is_approved ?? true,
            status: report.status,
          },
          newValue: {
            is_approved: false,
            status: "resolved",
            report_reason: report.reason,
          },
        });
      });

      return {
        reportId: report.id,
        action,
        message: "Đã ẩn ảnh khỏi album công khai và đánh dấu báo cáo đã xử lý.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.photo_reports.update({
        where: { id: report.id },
        data: { status: "dismissed" },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DISMISS_REPORT",
        entityType: "photo_report",
        entityId: report.id,
        oldValue: { status: report.status },
        newValue: { status: "dismissed", photo_id: report.photo_id },
      });
    });

    return {
      reportId: report.id,
      action,
      message: "Đã bỏ qua báo cáo và giữ nguyên ảnh.",
    };
  },

  async listAuditLogs(query = {}) {
    const safePage = Math.max(1, Number(query.page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(query.limit) || 15));
    const where = buildAuditLogWhere(query);

    const [total, rows, actionGroups, entityGroups] = await Promise.all([
      prisma.audit_logs.count({ where }),
      prisma.audit_logs.findMany({
        where,
        orderBy: { created_at: "desc" },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        include: {
          users: {
            select: { id: true, full_name: true, email: true, role: true },
          },
        },
      }),
      prisma.audit_logs.groupBy({
        by: ["action"],
        _count: { _all: true },
        orderBy: { action: "asc" },
      }),
      prisma.audit_logs.groupBy({
        by: ["entity_type"],
        _count: { _all: true },
        orderBy: { entity_type: "asc" },
      }),
    ]);

    return {
      filters: {
        actions: actionGroups.map((a) => ({
          value: a.action,
          count: a._count._all,
        })),
        entityTypes: entityGroups.map((e) => ({
          value: e.entity_type,
          count: e._count._all,
        })),
      },
      items: rows.map((log) => ({
        id: log.id,
        action: log.action,
        entity_type: log.entity_type,
        entity_id: log.entity_id,
        old_value: log.old_value,
        new_value: log.new_value,
        created_at: log.created_at,
        actor: log.users || null,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async getAuditLogById(id) {
    const cleanId = assertValidUuid(id, "ID nhật ký hệ thống");
    const log = await prisma.audit_logs.findUnique({
      where: { id: cleanId },
      include: {
        users: {
          select: { id: true, full_name: true, email: true, role: true },
        },
      },
    });
    if (!log) {
      throw new AppError("Không tìm thấy bản ghi audit_logs.", 404);
    }

    return {
      id: log.id,
      action: log.action,
      entity_type: log.entity_type,
      entity_id: log.entity_id,
      old_value: log.old_value,
      new_value: log.new_value,
      created_at: log.created_at,
      actor: log.users || null,
    };
  },

  async exportAuditLogsCsv(query = {}) {
    const safeLimit = Math.min(1000, Math.max(1, Number(query.limit) || 500));
    const where = buildAuditLogWhere(query);

    const rows = await prisma.audit_logs.findMany({
      where,
      orderBy: { created_at: "desc" },
      take: safeLimit,
      include: {
        users: {
          select: { id: true, full_name: true, email: true, role: true },
        },
      },
    });

    const headers = [
      "ID",
      "Timestamp",
      "Actor Name",
      "Actor Email",
      "Action",
      "Entity Type",
      "Entity ID",
      "Old Value",
      "New Value",
    ];

    const csvRows = rows.map((log) => [
      log.id,
      log.created_at instanceof Date
        ? log.created_at.toISOString()
        : String(log.created_at || ""),
      log.users?.full_name || "System",
      log.users?.email || "",
      log.action,
      log.entity_type,
      log.entity_id || "",
      log.old_value ? JSON.stringify(log.old_value) : "",
      log.new_value ? JSON.stringify(log.new_value) : "",
    ]);

    const csv =
      "\uFEFF" +
      [headers, ...csvRows]
        .map((row) => row.map(escapeCsvCell).join(","))
        .join("\r\n");

    return {
      totalExported: rows.length,
      filename: `everwedding-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    };
  },

  async listFeedbacks({
    status = "all",
    category = "all",
    search = "",
    page = 1,
    limit = 12,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(50, Math.max(1, Number(limit) || 12));

    const allRows = await prisma.audit_logs.findMany({
      where: { action: "USER_FEEDBACK" },
      orderBy: { created_at: "desc" },
      include: {
        users: {
          select: { id: true, full_name: true, email: true, role: true },
        },
      },
    });

    const normalized = allRows.map((row) => {
      const val =
        row.new_value && typeof row.new_value === "object" ? row.new_value : {};
      return {
        id: row.id,
        category: String(val.category || "Khác"),
        message: String(val.message || ""),
        status: val.status === "resolved" ? "resolved" : "open",
        admin_note: String(val.admin_note || ""),
        resolved_at: val.resolved_at || null,
        created_at: row.created_at,
        user: row.users || null,
      };
    });

    const summary = {
      all: normalized.length,
      open: normalized.filter((f) => f.status === "open").length,
      resolved: normalized.filter((f) => f.status === "resolved").length,
    };

    const categories = Array.from(
      new Set(normalized.map((f) => f.category))
    ).sort();

    let filtered = normalized;
    if (status === "open" || status === "resolved") {
      filtered = filtered.filter((f) => f.status === status);
    }
    if (category && category !== "all") {
      filtered = filtered.filter((f) => f.category === category);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      filtered = filtered.filter(
        (f) =>
          f.message.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q) ||
          (f.user?.full_name || "").toLowerCase().includes(q) ||
          (f.user?.email || "").toLowerCase().includes(q)
      );
    }

    const total = filtered.length;
    const start = (safePage - 1) * safeLimit;
    const items = filtered.slice(start, start + safeLimit);

    return {
      summary,
      categories,
      items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  },

  async updateFeedback(actorId, feedbackId, { status, admin_note }) {
    const cleanId = assertValidUuid(feedbackId, "ID phản hồi");
    const existing = await prisma.audit_logs.findUnique({
      where: { id: cleanId },
    });

    if (!existing || existing.action !== "USER_FEEDBACK") {
      throw new AppError("Không tìm thấy phản hồi cần cập nhật.", 404);
    }

    const prevVal =
      existing.new_value && typeof existing.new_value === "object"
        ? existing.new_value
        : {};

    const nextStatus = status === "resolved" ? "resolved" : "open";
    const nextNote =
      admin_note !== undefined
        ? String(admin_note || "").trim()
        : String(prevVal.admin_note || "");

    const updatedVal = {
      ...prevVal,
      status: nextStatus,
      admin_note: nextNote,
      resolved_by: nextStatus === "resolved" ? actorId : null,
      resolved_at: nextStatus === "resolved" ? new Date().toISOString() : null,
    };

    await prisma.$transaction(async (tx) => {
      await tx.audit_logs.update({
        where: { id: cleanId },
        data: { new_value: updatedVal },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPDATE_FEEDBACK",
        entityType: "feedback",
        entityId: cleanId,
        oldValue: { status: prevVal.status || "open" },
        newValue: { status: nextStatus, admin_note: nextNote || null },
      });
    });

    return {
      id: cleanId,
      status: nextStatus,
      admin_note: nextNote,
      resolved_at: updatedVal.resolved_at,
    };
  },

  async listInvitationTemplates() {
    const rows = await prisma.invitation_templates.findMany({
      orderBy: [{ is_active: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { invitations: true } },
      },
    });

    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      preview_url: t.preview_url || "",
      layout_config:
        t.layout_config && typeof t.layout_config === "object"
          ? t.layout_config
          : {},
      is_active: t.is_active,
      usageCount: t._count.invitations,
    }));
  },

  async createInvitationTemplate(actorId, payload = {}) {
    const previewUrl = String(payload.preview_url || "").trim() || null;
    const isActive = payload.is_active !== false;
    const layoutConfig =
      payload.layout_config && typeof payload.layout_config === "object"
        ? payload.layout_config
        : {
            theme: String(payload.theme || "modern").trim(),
            font: String(payload.font || "Cormorant Garamond").trim(),
            primaryColor: String(payload.primaryColor || "#9F584A").trim(),
            tier: String(payload.tier || "free").trim(),
          };

    const created = await prisma.$transaction(async (tx) => {
      const tpl = await tx.invitation_templates.create({
        data: {
          name: payload.name,
          preview_url: previewUrl,
          layout_config: layoutConfig,
          is_active: isActive,
        },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_CREATE_TEMPLATE",
        entityType: "invitation_template",
        entityId: tpl.id,
        newValue: {
          name: tpl.name,
          is_active: tpl.is_active,
          layout_config: layoutConfig,
        },
      });

      return tpl;
    });

    return {
      ...created,
      preview_url: created.preview_url || "",
      usageCount: 0,
    };
  },

  async updateInvitationTemplate(actorId, templateId, payload = {}) {
    const cleanId = assertValidUuid(templateId, "ID mẫu thiệp");
    const existing = await prisma.invitation_templates.findUnique({
      where: { id: cleanId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy mẫu thiệp cưới.", 404);
    }

    const updateData = {};
    if (payload.name !== undefined) updateData.name = payload.name;
    if (payload.preview_url !== undefined) {
      updateData.preview_url = String(payload.preview_url || "").trim() || null;
    }
    if (typeof payload.is_active === "boolean") {
      updateData.is_active = payload.is_active;
    }
    if (payload.layout_config && typeof payload.layout_config === "object") {
      updateData.layout_config = {
        ...(existing.layout_config && typeof existing.layout_config === "object"
          ? existing.layout_config
          : {}),
        ...payload.layout_config,
      };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const tpl = await tx.invitation_templates.update({
        where: { id: cleanId },
        data: updateData,
        include: { _count: { select: { invitations: true } } },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPDATE_TEMPLATE",
        entityType: "invitation_template",
        entityId: cleanId,
        oldValue: {
          name: existing.name,
          is_active: existing.is_active,
          layout_config: existing.layout_config,
        },
        newValue: {
          name: tpl.name,
          is_active: tpl.is_active,
          layout_config: tpl.layout_config,
        },
      });

      return tpl;
    });

    return {
      id: updated.id,
      name: updated.name,
      preview_url: updated.preview_url || "",
      layout_config: updated.layout_config,
      is_active: updated.is_active,
      usageCount: updated._count.invitations,
    };
  },

  async deleteInvitationTemplate(actorId, templateId) {
    const cleanId = assertValidUuid(templateId, "ID mẫu thiệp");
    const existing = await prisma.invitation_templates.findUnique({
      where: { id: cleanId },
      include: { _count: { select: { invitations: true } } },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy mẫu thiệp cưới.", 404);
    }
    if (existing._count.invitations > 0) {
      throw new AppError(
        `Không thể xóa vì đang có ${existing._count.invitations} thiệp cưới sử dụng mẫu này. Hãy tắt trạng thái hiển thị thay vì xóa.`,
        400
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.invitation_templates.delete({ where: { id: cleanId } });
      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DELETE_TEMPLATE",
        entityType: "invitation_template",
        entityId: cleanId,
        oldValue: { name: existing.name },
        newValue: { deleted: true },
      });
    });

    return { id: cleanId };
  },

  async listBudgetTemplates() {
    const rows = await prisma.budget_category_templates.findMany({
      orderBy: [{ suggested_percent: "desc" }, { name: "asc" }],
    });

    const items = rows.map((r) => ({
      id: r.id,
      name: r.name,
      suggested_percent: Number(r.suggested_percent),
    }));

    const totalPercent = Number(
      items.reduce((acc, item) => acc + item.suggested_percent, 0).toFixed(2)
    );

    return { items, totalPercent };
  },

  async createBudgetTemplate(actorId, { name, suggested_percent }) {
    const dup = await prisma.budget_category_templates.findUnique({
      where: { name },
    });
    if (dup) {
      throw new AppError(`Hạng mục "${name}" đã tồn tại.`, 409);
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.budget_category_templates.create({
        data: { name, suggested_percent },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_CREATE_BUDGET_TPL",
        entityType: "budget_category_template",
        entityId: row.id,
        newValue: { name, suggested_percent },
      });

      return row;
    });

    return {
      id: created.id,
      name: created.name,
      suggested_percent: Number(created.suggested_percent),
    };
  },

  async updateBudgetTemplate(actorId, id, { name, suggested_percent }) {
    const cleanId = assertValidUuid(id, "ID hạng mục ngân sách mẫu");
    const existing = await prisma.budget_category_templates.findUnique({
      where: { id: cleanId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy hạng mục ngân sách mẫu.", 404);
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (suggested_percent !== undefined) {
      updateData.suggested_percent = suggested_percent;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.budget_category_templates.update({
        where: { id: cleanId },
        data: updateData,
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPDATE_BUDGET_TPL",
        entityType: "budget_category_template",
        entityId: cleanId,
        oldValue: {
          name: existing.name,
          suggested_percent: Number(existing.suggested_percent),
        },
        newValue: {
          name: row.name,
          suggested_percent: Number(row.suggested_percent),
        },
      });

      return row;
    });

    return {
      id: updated.id,
      name: updated.name,
      suggested_percent: Number(updated.suggested_percent),
    };
  },

  async deleteBudgetTemplate(actorId, id) {
    const cleanId = assertValidUuid(id, "ID hạng mục ngân sách mẫu");
    const existing = await prisma.budget_category_templates.findUnique({
      where: { id: cleanId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy hạng mục ngân sách mẫu.", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.budget_category_templates.delete({ where: { id: cleanId } });
      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DELETE_BUDGET_TPL",
        entityType: "budget_category_template",
        entityId: cleanId,
        oldValue: {
          name: existing.name,
          suggested_percent: Number(existing.suggested_percent),
        },
        newValue: { deleted: true },
      });
    });

    return { id: cleanId };
  },

  async listTaskTemplates() {
    const order = new Map(TASK_MILESTONES.map((m, idx) => [m, idx]));
    const rows = await prisma.task_templates.findMany({
      include: {
        task_template_items: {
          orderBy: [{ offset_days: "asc" }, { title: "asc" }],
        },
      },
    });

    return rows
      .sort(
        (a, b) =>
          (order.get(a.milestone) ?? 99) - (order.get(b.milestone) ?? 99) ||
          a.name.localeCompare(b.name)
      )
      .map((t) => ({
        id: t.id,
        name: t.name,
        milestone: t.milestone,
        items: t.task_template_items,
      }));
  },

  async createTaskTemplate(actorId, { name, milestone }) {
    const created = await prisma.$transaction(async (tx) => {
      const tpl = await tx.task_templates.create({
        data: { name, milestone },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_CREATE_TASK_TPL",
        entityType: "task_template",
        entityId: tpl.id,
        newValue: { name, milestone },
      });

      return tpl;
    });

    return { ...created, items: [] };
  },

  async deleteTaskTemplate(actorId, templateId) {
    const cleanId = assertValidUuid(templateId, "ID bộ mẫu checklist");
    const existing = await prisma.task_templates.findUnique({
      where: { id: cleanId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy bộ mẫu checklist.", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.task_templates.delete({ where: { id: cleanId } });
      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DELETE_TASK_TPL",
        entityType: "task_template",
        entityId: cleanId,
        oldValue: { name: existing.name, milestone: existing.milestone },
        newValue: { deleted: true },
      });
    });

    return { id: cleanId };
  },

  async addTaskTemplateItem(
    actorId,
    templateId,
    { title, offset_days, category }
  ) {
    const cleanId = assertValidUuid(templateId, "ID bộ mẫu checklist");
    const tpl = await prisma.task_templates.findUnique({
      where: { id: cleanId },
    });
    if (!tpl) {
      throw new AppError("Không tìm thấy bộ mẫu checklist.", 404);
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.task_template_items.create({
        data: {
          template_id: cleanId,
          title,
          offset_days,
          category: category || null,
        },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_ADD_TASK_TPL_ITEM",
        entityType: "task_template_item",
        entityId: created.id,
        newValue: {
          template_id: cleanId,
          title,
          offset_days,
          category: category || null,
        },
      });

      return created;
    });
  },

  async deleteTaskTemplateItem(actorId, itemId) {
    const cleanId = assertValidUuid(itemId, "ID đầu việc mẫu");
    const existing = await prisma.task_template_items.findUnique({
      where: { id: cleanId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy đầu việc mẫu.", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.task_template_items.delete({ where: { id: cleanId } });
      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DEL_TASK_TPL_ITEM",
        entityType: "task_template_item",
        entityId: cleanId,
        oldValue: { title: existing.title, offset_days: existing.offset_days },
        newValue: { deleted: true },
      });
    });

    return { id: cleanId };
  },

  async listServiceCategories() {
    const rows = await prisma.service_categories.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { vendors: true } } },
    });

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon || "",
      vendorCount: c._count.vendors,
    }));
  },

  async createServiceCategory(actorId, { name, icon }) {
    const dup = await prisma.service_categories.findUnique({
      where: { name },
    });
    if (dup) {
      throw new AppError(`Danh mục "${name}" đã tồn tại.`, 409);
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.service_categories.create({
        data: {
          name,
          icon: icon || null,
        },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_CREATE_SERVICE_CAT",
        entityType: "service_category",
        entityId: row.id,
        newValue: { name: row.name, icon: row.icon },
      });

      return row;
    });

    return {
      id: created.id,
      name: created.name,
      icon: created.icon || "",
      vendorCount: 0,
    };
  },

  async updateServiceCategory(actorId, id, { name, icon }) {
    const cleanId = assertValidUuid(id, "ID danh mục dịch vụ");
    const existing = await prisma.service_categories.findUnique({
      where: { id: cleanId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy danh mục dịch vụ.", 404);
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (icon !== undefined) updateData.icon = icon || null;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.service_categories.update({
        where: { id: cleanId },
        data: updateData,
        include: { _count: { select: { vendors: true } } },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPDATE_SERVICE_CAT",
        entityType: "service_category",
        entityId: cleanId,
        oldValue: { name: existing.name, icon: existing.icon },
        newValue: { name: row.name, icon: row.icon },
      });

      return row;
    });

    return {
      id: updated.id,
      name: updated.name,
      icon: updated.icon || "",
      vendorCount: updated._count.vendors,
    };
  },

  async deleteServiceCategory(actorId, id) {
    const cleanId = assertValidUuid(id, "ID danh mục dịch vụ");
    const existing = await prisma.service_categories.findUnique({
      where: { id: cleanId },
      include: { _count: { select: { vendors: true } } },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy danh mục dịch vụ.", 404);
    }
    if (existing._count.vendors > 0) {
      throw new AppError(
        `Không thể xóa vì đang có ${existing._count.vendors} nhà cung cấp thuộc danh mục này.`,
        400
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.service_categories.delete({ where: { id: cleanId } });
      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DELETE_SERVICE_CAT",
        entityType: "service_category",
        entityId: cleanId,
        oldValue: { name: existing.name },
        newValue: { deleted: true },
      });
    });

    return { id: cleanId };
  },

  async listSystemSettings() {
    const rows = await prisma.system_settings.findMany({
      orderBy: { key: "asc" },
      include: {
        users: { select: { id: true, full_name: true, email: true } },
      },
    });

    return rows.map((s) => ({
      key: s.key,
      value: s.value,
      updated_at: s.updated_at,
      updatedBy: s.users || null,
    }));
  },

  async upsertSystemSetting(actorId, rawKey, value) {
    const key = String(rawKey || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.-]/g, "_")
      .slice(0, 100);

    if (!key) {
      throw new AppError("Khóa cấu hình (key) không hợp lệ.", 400);
    }

    const existing = await prisma.system_settings.findUnique({
      where: { key },
    });

    const saved = await prisma.$transaction(async (tx) => {
      const row = await tx.system_settings.upsert({
        where: { key },
        create: {
          key,
          value,
          updated_by: actorId,
        },
        update: {
          value,
          updated_by: actorId,
          updated_at: new Date(),
        },
        include: {
          users: { select: { id: true, full_name: true, email: true } },
        },
      });

      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_UPSERT_SETTING",
        entityType: "system_settings",
        entityId: null,
        oldValue: existing ? { key, value: existing.value } : null,
        newValue: { key, value },
      });

      return row;
    });

    return {
      key: saved.key,
      value: saved.value,
      updated_at: saved.updated_at,
      updatedBy: saved.users || null,
    };
  },

  async deleteSystemSetting(actorId, rawKey) {
    const key = String(rawKey || "").trim();
    if (PROTECTED_SETTING_KEYS.has(key)) {
      throw new AppError(
        `Không thể xóa khóa hệ thống cốt lõi "${key}". Bạn chỉ có thể thay đổi giá trị.`,
        400
      );
    }

    const existing = await prisma.system_settings.findUnique({
      where: { key },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy khóa cấu hình.", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.system_settings.delete({ where: { key } });
      await recordAuditLog({
        tx,
        actorId,
        action: "ADMIN_DELETE_SETTING",
        entityType: "system_settings",
        entityId: null,
        oldValue: { key, value: existing.value },
        newValue: { deleted: true },
      });
    });

    return { key };
  },
};

export default adminService;
