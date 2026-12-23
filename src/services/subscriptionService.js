import crypto from "node:crypto";
import prisma from "../config/db.js";
import {
  computePlanPricing,
  getBillingCycleById,
  getPlanById,
  getPublicPricingPayload,
} from "../constants/pricingPlans.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

function buildVietQrUrl(finalAmount, transferNote) {
  const bankCode = process.env.VIETQR_BANK_CODE || "VCB";
  const accountNumber = process.env.VIETQR_ACCOUNT_NUMBER || "1028472918";
  const accountName = process.env.VIETQR_ACCOUNT_NAME || "EVERWEDDING VIETNAM";
  return `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNumber)}-compact2.png?amount=${finalAmount}&addInfo=${encodeURIComponent(transferNote)}&accountName=${encodeURIComponent(accountName)}`;
}

function serializeOrder(order) {
  return {
    id: order.id,
    order_code: order.order_code,
    wedding_id: order.wedding_id ?? null,
    plan_id: order.plan_id,
    cycle_id: order.cycle_id,
    promo_code: order.promo_code ?? null,
    discount_percent: order.discount_percent,
    original_amount: Math.round(Number(order.original_amount)),
    final_amount: Math.round(Number(order.final_amount)),
    payment_method: order.payment_method,
    transfer_note: order.transfer_note,
    status: order.status,
    paid_at: order.paid_at,
    created_at: order.created_at,
    qr_url: buildVietQrUrl(
      Math.round(Number(order.final_amount)),
      order.transfer_note
    ),
  };
}

function serializeSubscription(sub) {
  const freePlan = getPlanById("free");
  if (!sub) {
    return {
      planId: "free",
      planName: freePlan.name,
      cycleId: "event",
      weddingId: null,
      status: "active",
      limits: freePlan.limits,
      expiresAt: null,
    };
  }
  const plan = getPlanById(sub.plan_id) || freePlan;
  return {
    id: sub.id,
    planId: sub.plan_id,
    planName: plan.name,
    cycleId: sub.cycle_id,
    weddingId: sub.wedding_id ?? null,
    status: sub.status,
    limits: plan.limits,
    startedAt: sub.started_at,
    expiresAt: sub.expires_at,
    updatedAt: sub.updated_at,
  };
}

async function assertOptionalWeddingOwnership(weddingId, userId) {
  if (!weddingId) return null;
  assertValidUuid(weddingId, "Thông tin đám cưới");
  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    select: {
      id: true,
      owner_id: true,
      wedding_members: { select: { user_id: true } },
    },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới.", 404);
  }
  const hasAccess =
    wedding.owner_id === userId ||
    wedding.wedding_members.some((m) => m.user_id === userId);
  if (!hasAccess) {
    throw new AppError("Bạn không có quyền gán gói cho hồ sơ đám cưới này.", 403);
  }
  return wedding.id;
}

const subscriptionService = {
  getPublicPlans(lang = "vi") {
    return getPublicPricingPayload(lang === "en" ? "en" : "vi");
  },

  async getMySubscription(userId, weddingId = null) {
    const validWeddingId = weddingId
      ? await assertOptionalWeddingOwnership(weddingId, userId)
      : null;

    const [subscription, orders] = await Promise.all([
      prisma.subscriptions.findUnique({ where: { user_id: userId } }),
      prisma.subscription_orders.findMany({
        where: {
          user_id: userId,
          ...(validWeddingId ? { wedding_id: validWeddingId } : {}),
        },
        orderBy: { created_at: "desc" },
        take: 10,
      }),
    ]);

    return {
      subscription: serializeSubscription(subscription),
      orders: orders.map(serializeOrder),
    };
  },

  async activateFreePlan(userId, { cycleId = "event", weddingId = null } = {}) {
    const validWeddingId = await assertOptionalWeddingOwnership(
      weddingId,
      userId
    );
    const existing = await prisma.subscriptions.findUnique({
      where: { user_id: userId },
    });

    if (
      existing &&
      existing.plan_id !== "free" &&
      existing.status === "active"
    ) {
      return serializeSubscription(existing);
    }

    const cycle = getBillingCycleById(cycleId) || getBillingCycleById("event");
    const sub = await prisma.subscriptions.upsert({
      where: { user_id: userId },
      create: {
        user_id: userId,
        wedding_id: validWeddingId,
        plan_id: "free",
        cycle_id: cycle.id,
        status: "active",
        expires_at: null,
      },
      update: {
        wedding_id: validWeddingId || existing?.wedding_id || null,
        plan_id: "free",
        status: "active",
      },
    });

    return serializeSubscription(sub);
  },

  async createOrder(
    userId,
    { planId, cycleId = "event", promoCode, weddingId = null }
  ) {
    const validWeddingId = await assertOptionalWeddingOwnership(
      weddingId,
      userId
    );
    const pricing = computePlanPricing(planId, cycleId, promoCode);

    let shortCode = "";
    let orderCode = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      shortCode = crypto.randomBytes(3).toString("hex").toUpperCase();
      orderCode = `EW-${shortCode}`;
      const existing = await prisma.subscription_orders.findUnique({
        where: { order_code: orderCode },
        select: { id: true },
      });
      if (!existing) break;
      orderCode = "";
    }
    if (!orderCode) {
      throw new AppError("Không thể tạo mã đơn hàng, vui lòng thử lại!", 500);
    }

    const transferNote = `EVERWEDDING ${pricing.plan.id.toUpperCase()} ${shortCode}`;

    const order = await prisma.subscription_orders.create({
      data: {
        order_code: orderCode,
        user_id: userId,
        wedding_id: validWeddingId,
        plan_id: pricing.plan.id,
        cycle_id: pricing.cycle.id,
        promo_code: pricing.appliedPromo?.code || null,
        discount_percent: pricing.discountPercent,
        original_amount: pricing.originalAmount,
        final_amount: pricing.finalAmount,
        payment_method: "vietqr",
        transfer_note: transferNote,
        status: "pending",
      },
    });

    return serializeOrder(order);
  },

  async confirmOrderPayment(actor, orderId) {
    assertValidUuid(orderId, "ID đơn hàng");

    const actorUserId = typeof actor === "string" ? actor : actor?.id;
    const actorRole = typeof actor === "string" ? "couple" : actor?.role || "couple";
    const isAdmin = actorRole === "admin";

    const requireAdminApproval =
      process.env.SUBSCRIPTION_REQUIRE_ADMIN_CONFIRM === "true" ||
      (process.env.NODE_ENV === "production" &&
        process.env.ALLOW_SELF_CONFIRM_SUBSCRIPTION !== "true");

    const result = await prisma.$transaction(async (tx) => {
      // Khóa hàng đơn hàng chống race-condition / xác nhận lặp đồng thời (BUG-S5-02)
      await tx.$queryRaw`
        SELECT id FROM subscription_orders WHERE id = ${orderId}::uuid FOR UPDATE
      `;

      const order = await tx.subscription_orders.findUnique({
        where: { id: orderId },
      });

      if (!order || (!isAdmin && order.user_id !== actorUserId)) {
        throw new AppError("Không tìm thấy đơn hàng hợp lệ.", 404);
      }

      if (!isAdmin && requireAdminApproval) {
        throw new AppError(
          "Chỉ Quản trị viên hoặc hệ thống đối soát mới có quyền kích hoạt đơn hàng nâng cấp!",
          403
        );
      }

      if (order.status === "cancelled" || order.status === "expired") {
        throw new AppError(
          "Đơn hàng đã bị hủy hoặc hết hạn, không thể xác nhận thanh toán.",
          400
        );
      }

      // Idempotency: đơn hàng đã thanh toán -> trả nguyên hiện trạng, KHÔNG gia hạn thêm & KHÔNG ghi trùng audit_logs
      if (order.status === "paid") {
        const existingSubscription = await tx.subscriptions.findUnique({
          where: { user_id: order.user_id },
        });
        return {
          updatedOrder: order,
          subscription: existingSubscription,
          alreadyPaid: true,
        };
      }

      const cycle =
        getBillingCycleById(order.cycle_id) || getBillingCycleById("event");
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

      return { updatedOrder, subscription, alreadyPaid: false };
    });

    if (!result.alreadyPaid) {
      await prisma.audit_logs
        .create({
          data: {
            actor_id: actorUserId,
            action: "ACTIVATE_SUBSCRIPTION",
            entity_type: "subscription_order",
            entity_id: result.updatedOrder.id,
            new_value: {
              orderCode: result.updatedOrder.order_code,
              targetUserId: result.updatedOrder.user_id,
              planId: result.updatedOrder.plan_id,
              cycleId: result.updatedOrder.cycle_id,
              finalAmount: Math.round(Number(result.updatedOrder.final_amount)),
              activatedByRole: actorRole,
              activatedAt: new Date().toISOString(),
            },
          },
        })
        .catch(() => {});
    }

    return {
      order: serializeOrder(result.updatedOrder),
      subscription: result.subscription
        ? serializeSubscription(result.subscription)
        : null,
      idempotent: result.alreadyPaid,
    };
  },
};

export default subscriptionService;
