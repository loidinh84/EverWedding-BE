import AppError from "../utils/AppError.js";

/**
 * Cấu hình dữ liệu các gói trải nghiệm EverWedding (EW-80).
 * Đồng bộ 1-1 với EverWedding-FE/src/constants/pricingPlans.js và bảng
 * `subscriptions` / `subscription_orders` trong PostgreSQL (Prisma schema).
 *
 * Lưu ý: Các hạn mức không giới hạn được biểu diễn bằng `null` để an toàn khi serialize JSON.
 */

export const DEFAULT_PROMO_CODE = "MUACUOI25";

export const PROMO_CODES = Object.freeze({
  MUACUOI25: Object.freeze({
    code: "MUACUOI25",
    discountPercent: 25,
    label: "Ưu đãi mùa cưới (-25%)",
    labelEn: "Wedding Season Deal (-25%)",
    description: "Giảm 25% các mẫu thiệp số & website cưới cao cấp",
    descriptionEn: "25% off premium digital invitations & wedding websites",
    isActive: true,
  }),
  EVERWEB10: Object.freeze({
    code: "EVERWEB10",
    discountPercent: 10,
    label: "Mã bạn bè (-10%)",
    labelEn: "Friends Referral (-10%)",
    description: "Ưu đãi 10% dành cho khách hàng được bạn bè giới thiệu",
    descriptionEn: "10% referral discount for invited couples",
    isActive: true,
  }),
  EVERWED10: Object.freeze({
    code: "EVERWED10",
    discountPercent: 10,
    label: "Ưu đãi EverWedding (-10%)",
    labelEn: "EverWedding Welcome (-10%)",
    description: "Mã ưu đãi chào mừng 10% từ EverWedding",
    descriptionEn: "10% welcome discount from EverWedding",
    isActive: true,
  }),
});

export const BILLING_CYCLES = Object.freeze({
  event: Object.freeze({
    id: "event",
    label: "Theo 1 Sự kiện",
    labelEn: "Per Event",
    sublabel: "Lưu trữ 6 tháng",
    sublabelEn: "6-month hosting",
    multiplier: 1,
    durationDays: 180,
  }),
  lifetime: Object.freeze({
    id: "lifetime",
    label: "Lưu trữ Vĩnh viễn",
    labelEn: "Lifetime Archive",
    sublabel: "Trọn đời kỷ niệm",
    sublabelEn: "Keep memories forever",
    multiplier: 1.45,
    durationDays: null,
  }),
});

export const PRICING_PLANS = Object.freeze([
  Object.freeze({
    id: "free",
    name: "Cơ Bản",
    nameEn: "Basic",
    tagline: "Khởi tạo nhanh cho tiệc nhỏ & trải nghiệm",
    taglineEn: "Quick start for intimate weddings & exploration",
    badge: null,
    badgeEn: null,
    popular: false,
    basePrice: 0,
    currency: "VND",
    accentColor: "#6B5E52",
    limits: Object.freeze({
      maxGuests: 50,
      aiDailyQuota: 10,
      maxGiftAccounts: 1,
      customDomain: false,
      removeBranding: false,
      personalizedLinks: false,
      aiAutoSeating: false,
      bulkAutoReminders: false,
    }),
    highlights: Object.freeze([
      "1 Website cưới & 1 Thiệp số cơ bản",
      "Quản lý tối đa 50 khách mời & RSVP",
      "1 tài khoản VietQR Hộp mừng cưới",
      "Trợ lý AI EverWedding (10 lượt hỏi/ngày)",
      "Hiển thị chữ ký EverWedding ở chân trang",
    ]),
    highlightsEn: Object.freeze([
      "1 basic Wedding Website & 1 Digital Invitation",
      "Manage up to 50 guests & RSVP responses",
      "1 VietQR Wedding Gift Box account",
      "EverWedding AI Assistant (10 questions/day)",
      "Includes EverWedding signature in footer",
    ]),
  }),
  Object.freeze({
    id: "pro",
    name: "Pro — Mùa Cưới",
    nameEn: "Pro — Wedding Season",
    tagline: "Đầy đủ công cụ cho 90% cặp đôi Việt Nam",
    taglineEn: "Complete toolkit chosen by 90% of couples",
    badge: "Phổ biến nhất",
    badgeEn: "Most Popular",
    popular: true,
    basePrice: 499000,
    currency: "VND",
    accentColor: "#3B52DE",
    limits: Object.freeze({
      maxGuests: null,
      aiDailyQuota: 100,
      maxGiftAccounts: 2,
      customDomain: false,
      removeBranding: true,
      personalizedLinks: true,
      aiAutoSeating: true,
      bulkAutoReminders: false,
    }),
    highlights: Object.freeze([
      "Mở khóa toàn bộ Website & 05 Thiệp số 3D cao cấp (N00–N04)",
      "Không giới hạn khách mời, RSVP & nhập/xuất Excel",
      "Tạo không giới hạn link thiệp cá nhân hóa theo tên khách",
      "Hộp mừng cưới VietQR đủ 2 họ Nhà Trai & Nhà Gái",
      "AI tự động xếp bàn tiệc & lập ngân sách cưới",
      "Ẩn hoàn toàn logo EverWedding trên thiệp của bạn",
    ]),
    highlightsEn: Object.freeze([
      "Unlock all premium Websites & 5 3D Digital Invitations (N00–N04)",
      "Unlimited guests, RSVPs & Excel import/export",
      "Unlimited personalized invitation links per guest",
      "VietQR Gift Box for both Bride & Groom families",
      "AI auto-seating chart & smart budget planner",
      "Completely remove EverWedding branding on your site",
    ]),
  }),
  Object.freeze({
    id: "vip",
    name: "VIP — Trọn Gói",
    nameEn: "VIP — All-Inclusive",
    tagline: "Đẳng cấp riêng biệt, hỗ trợ 1-1 & tên miền riêng",
    taglineEn: "Bespoke elegance, 1-on-1 support & custom domain",
    badge: "Cao cấp",
    badgeEn: "Premium",
    popular: false,
    basePrice: 999000,
    currency: "VND",
    accentColor: "#C5A059",
    limits: Object.freeze({
      maxGuests: null,
      aiDailyQuota: null,
      maxGiftAccounts: null,
      customDomain: true,
      removeBranding: true,
      personalizedLinks: true,
      aiAutoSeating: true,
      bulkAutoReminders: true,
    }),
    highlights: Object.freeze([
      "Bao gồm toàn bộ tính năng của gói Pro — Mùa Cưới",
      "Tặng Tên miền riêng (.vn / .com) hoặc link rút gọn độc quyền",
      "Gửi thông báo & nhắc lịch RSVP hàng loạt tự động",
      "Thống kê chi tiết từng khách đã mở link nhưng chưa phản hồi",
      "Trợ lý AI không giới hạn lượt & hỗ trợ thiết kế riêng 1-1",
      "Lưu trữ Album ảnh cưới độ phân giải gốc",
    ]),
    highlightsEn: Object.freeze([
      "Includes every feature from Pro — Wedding Season",
      "Complimentary custom domain (.vn / .com) or exclusive short URL",
      "Automated bulk RSVP notifications & reminders",
      "Detailed analytics of guests who opened links without replying",
      "Unlimited AI Assistant & 1-on-1 bespoke design support",
      "Original full-resolution wedding photo archive",
    ]),
  }),
]);

export const PLANS_BY_ID = Object.freeze(
  Object.fromEntries(PRICING_PLANS.map((plan) => [plan.id, plan]))
);

export function getPlanById(planId) {
  return PLANS_BY_ID[String(planId || "").trim().toLowerCase()] || null;
}

export function getBillingCycleById(cycleId = "event") {
  const normalized = String(cycleId || "event").trim().toLowerCase();
  return BILLING_CYCLES[normalized] || null;
}

export function getPromoByCode(promoCode) {
  const normalized = String(promoCode || "").trim().toUpperCase();
  if (!normalized) return null;
  const found = PROMO_CODES[normalized];
  return found && found.isActive ? found : null;
}

export function getCyclePrice(basePrice, cycleId = "event") {
  const numericBase = Number(basePrice) || 0;
  if (numericBase <= 0) return 0;
  const cycle = getBillingCycleById(cycleId) || BILLING_CYCLES.event;
  return Math.round((numericBase * cycle.multiplier) / 1000) * 1000;
}

export function calculateDiscountedPrice(price, discountPercent = 0) {
  const numericPrice = Number(price) || 0;
  const pct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  if (numericPrice <= 0) return 0;
  return Math.round((numericPrice * (1 - pct / 100)) / 1000) * 1000;
}

/**
 * Tính toán giá gói dịch vụ, chu kỳ lưu trữ và mã giảm giá chuẩn cho API Subscription.
 */
export function computePlanPricing(planId, cycleId = "event", promoCode = "") {
  const plan = getPlanById(planId);
  if (!plan) {
    throw new AppError("Gói dịch vụ không hợp lệ.", 400);
  }

  const cycle = getBillingCycleById(cycleId);
  if (!cycle) {
    throw new AppError("Chu kỳ thanh toán không hợp lệ.", 400);
  }

  const originalAmount = getCyclePrice(plan.basePrice, cycle.id);

  let appliedPromo = null;
  if (promoCode && String(promoCode).trim()) {
    const normalizedCode = String(promoCode).trim().toUpperCase();
    appliedPromo = getPromoByCode(normalizedCode);
    if (!appliedPromo) {
      throw new AppError(`Mã ưu đãi "${normalizedCode}" không hợp lệ.`, 400);
    }
  }

  const discountPercent = appliedPromo ? appliedPromo.discountPercent : 0;
  const finalAmount = calculateDiscountedPrice(originalAmount, discountPercent);

  return {
    plan,
    cycle,
    appliedPromo,
    discountPercent,
    originalAmount,
    finalAmount,
    currency: plan.currency,
  };
}

/**
 * Chuẩn hóa payload bảng giá trả về cho public API (hỗ trợ song ngữ vi/en).
 */
export function getPublicPricingPayload(lang = "vi") {
  const isEnglish = lang === "en";
  const defaultPromo = PROMO_CODES[DEFAULT_PROMO_CODE];

  return {
    currency: "VND",
    defaultPromo: {
      code: defaultPromo.code,
      discountPercent: defaultPromo.discountPercent,
      label: isEnglish ? defaultPromo.labelEn : defaultPromo.label,
      description: isEnglish
        ? defaultPromo.descriptionEn
        : defaultPromo.description,
    },
    cycles: Object.values(BILLING_CYCLES).map((cycle) => ({
      id: cycle.id,
      label: isEnglish ? cycle.labelEn : cycle.label,
      sublabel: isEnglish ? cycle.sublabelEn : cycle.sublabel,
      multiplier: cycle.multiplier,
      durationDays: cycle.durationDays,
    })),
    plans: PRICING_PLANS.map((plan) => ({
      id: plan.id,
      name: isEnglish ? plan.nameEn : plan.name,
      tagline: isEnglish ? plan.taglineEn : plan.tagline,
      badge: isEnglish ? plan.badgeEn : plan.badge,
      popular: plan.popular,
      basePrice: plan.basePrice,
      eventPrice: getCyclePrice(plan.basePrice, "event"),
      lifetimePrice: getCyclePrice(plan.basePrice, "lifetime"),
      currency: plan.currency,
      accentColor: plan.accentColor,
      limits: plan.limits,
      highlights: isEnglish ? plan.highlightsEn : plan.highlights,
    })),
  };
}
