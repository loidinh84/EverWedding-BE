/**
 * Chuẩn hóa danh mục phân bổ ngân sách cưới Việt Nam (EW-78 / EW-80).
 * Ánh xạ trực tiếp vào bảng `budget_category_templates` (name, suggested_percent Decimal(5,2))
 * trong PostgreSQL / Prisma schema. Tổng tỷ lệ mặc định luôn bằng 100.00%.
 */

export const BUDGET_ALERT_THRESHOLDS = Object.freeze({
  WARNING_PERCENT: 85,
  EXCEEDED_PERCENT: 100,
});

export const CONTINGENCY_CATEGORY_NAME = "Quỹ dự phòng phát sinh";

export const BUDGET_CATEGORY_TEMPLATES = Object.freeze([
  Object.freeze({
    code: "venue-catering",
    name: "Nhà hàng, Tiệc cưới & Đồ uống",
    nameEn: "Venue, Catering & Beverages",
    suggested_percent: 45.0,
    min_percent: 40.0,
    max_percent: 60.0,
    description:
      "Thuê sảnh tiệc, thực đơn bàn mặn/chay, bia nước ngọt, phí phục vụ và VAT.",
    descriptionEn:
      "Banquet hall rental, catering menus, drinks, service charge, and taxes.",
  }),
  Object.freeze({
    code: "contingency-reserve",
    name: CONTINGENCY_CATEGORY_NAME,
    nameEn: "Contingency Reserve",
    suggested_percent: 12.0,
    min_percent: 10.0,
    max_percent: 15.0,
    description:
      "Quỹ dự phòng bắt buộc cho bàn phát sinh phút chót, phí ngoài giờ và chi phí đột xuất.",
    descriptionEn:
      "Mandatory buffer for extra banquet tables, overtime fees, and unexpected costs.",
  }),
  Object.freeze({
    code: "decor-ceremony",
    name: "Trang trí tiệc cưới & Lễ Gia tiên",
    nameEn: "Wedding Decor & Ancestral Ceremony",
    suggested_percent: 10.0,
    min_percent: 8.0,
    max_percent: 12.0,
    description:
      "Backdrop sân khấu, bàn gallery, hoa tươi lối đi, cổng hoa và trang trí gia tiên hai họ.",
    descriptionEn:
      "Stage backdrop, gallery table, floral arrangements, arch, and home ceremony decor.",
  }),
  Object.freeze({
    code: "photo-video",
    name: "Chụp ảnh, Quay phim & Phóng sự cưới",
    nameEn: "Photography & Videography",
    suggested_percent: 10.0,
    min_percent: 8.0,
    max_percent: 12.0,
    description:
      "Chụp Pre-wedding, phóng sự cưới (ảnh và video highlight ngày cưới), album in và ảnh cổng.",
    descriptionEn:
      "Pre-wedding shoot, wedding day photo & highlight film coverage, and printed albums.",
  }),
  Object.freeze({
    code: "attire-beauty",
    name: "Trang phục cưới, Trang điểm & Làm tóc",
    nameEn: "Wedding Attire, Makeup & Hair",
    suggested_percent: 8.0,
    min_percent: 6.0,
    max_percent: 10.0,
    description:
      "Thuê/may váy cưới, áo dài ăn hỏi/rước dâu, vest chú rể, trang phục phụ huynh và gói makeup.",
    descriptionEn:
      "Bridal gowns, traditional Ao Dai, groom tuxedo, parent outfits, and beauty services.",
  }),
  Object.freeze({
    code: "rings-gifts",
    name: "Nhẫn cưới, Sính lễ & Lễ vật hai họ",
    nameEn: "Wedding Rings & Traditional Betrothal Gifts",
    suggested_percent: 7.0,
    min_percent: 5.0,
    max_percent: 8.0,
    description:
      "Cặp nhẫn cưới, mâm quả tráp ăn hỏi (5/7/9 hoặc 6/8 tráp), lễ nạp tài và trầu cau.",
    descriptionEn:
      "Wedding bands, traditional betrothal trays (mam qua), dowry gifts, and ceremonial offerings.",
  }),
  Object.freeze({
    code: "sound-mc-entertainment",
    name: "Âm thanh, Ánh sáng, MC & Giải trí",
    nameEn: "Sound, Lighting, MC & Entertainment",
    suggested_percent: 4.0,
    min_percent: 3.0,
    max_percent: 6.0,
    description:
      "MC dẫn lễ truyền thống/song ngữ, ban nhạc acoustic/violin, màn hình LED và nâng cấp ánh sáng.",
    descriptionEn:
      "Wedding MC, live acoustic/violin band, LED screen, and stage lighting upgrades.",
  }),
  Object.freeze({
    code: "invitations-logistics",
    name: "Thiệp mời, Quà cảm ơn, Xe hoa & Chi phí khác",
    nameEn: "Invitations, Favors, Transport & Misc",
    suggested_percent: 4.0,
    min_percent: 3.0,
    max_percent: 5.0,
    description:
      "Thiệp giấy + gói EverWedding, quà cảm ơn khách mời, xe hoa rước dâu và đội bưng quả.",
    descriptionEn:
      "Printed/digital invitations, guest favors, bridal car rental, and bridal party logistics.",
  }),
]);

/**
 * 03 gói tỷ lệ phân bổ theo quy mô đám cưới phổ biến tại Việt Nam (tổng mỗi gói = 100.00%).
 */
export const BUDGET_TIER_PRESETS = Object.freeze({
  economy: Object.freeze({
    id: "economy",
    label: "Gói Tiết Kiệm & Ấm Cúng",
    labelEn: "Intimate & Budget-Smart",
    suggestedBudgetRangeVnd: [150000000, 250000000],
    defaultBudgetVnd: 200000000,
    percentagesByCode: Object.freeze({
      "venue-catering": 50.0,
      "contingency-reserve": 10.0,
      "decor-ceremony": 8.0,
      "photo-video": 9.0,
      "attire-beauty": 8.0,
      "rings-gifts": 7.0,
      "sound-mc-entertainment": 4.0,
      "invitations-logistics": 4.0,
    }),
  }),
  standard: Object.freeze({
    id: "standard",
    label: "Gói Tiêu Chuẩn (Mặc định)",
    labelEn: "Standard Wedding (Default)",
    suggestedBudgetRangeVnd: [300000000, 500000000],
    defaultBudgetVnd: 350000000,
    percentagesByCode: Object.freeze({
      "venue-catering": 45.0,
      "contingency-reserve": 12.0,
      "decor-ceremony": 10.0,
      "photo-video": 10.0,
      "attire-beauty": 8.0,
      "rings-gifts": 7.0,
      "sound-mc-entertainment": 4.0,
      "invitations-logistics": 4.0,
    }),
  }),
  luxury: Object.freeze({
    id: "luxury",
    label: "Gói Cao Cấp / Ballroom 5 Sao",
    labelEn: "Luxury 5-Star Ballroom",
    suggestedBudgetRangeVnd: [600000000, 1200000000],
    defaultBudgetVnd: 700000000,
    percentagesByCode: Object.freeze({
      "venue-catering": 42.0,
      "contingency-reserve": 15.0,
      "decor-ceremony": 12.0,
      "photo-video": 11.0,
      "attire-beauty": 8.0,
      "rings-gifts": 5.0,
      "sound-mc-entertainment": 4.0,
      "invitations-logistics": 3.0,
    }),
  }),
});

/**
 * Kiểm tra tổng tỷ lệ % danh mục mẫu phải đạt chính xác 100%.
 */
export function validateTemplatePercentTotal(
  templates = BUDGET_CATEGORY_TEMPLATES
) {
  const sum = templates.reduce(
    (acc, item) => acc + Number(item.suggested_percent || 0),
    0
  );
  const rounded = Math.round(sum * 100) / 100;
  return {
    isValid: rounded === 100,
    totalPercent: rounded,
  };
}

/**
 * Phân bổ tự động `planned_amount` theo tổng ngân sách (VNĐ):
 * - Làm tròn bội số 100.000 VNĐ cho các hạng mục chính.
 * - Cộng/trừ phần dư làm tròn vào "Quỹ dự phòng phát sinh" để tổng luôn khớp tuyệt đối `totalBudget`.
 */
export function allocateBudgetByTemplates(
  totalBudget,
  templates = BUDGET_CATEGORY_TEMPLATES
) {
  const budget = Math.max(0, Math.round(Number(totalBudget) || 0));
  if (budget === 0) {
    return templates.map((item) => ({
      code: item.code,
      name: item.name,
      suggested_percent: Number(item.suggested_percent),
      planned_amount: 0,
    }));
  }

  const reserveIdx = templates.findIndex(
    (item) =>
      item.code === "contingency-reserve" ||
      item.name === CONTINGENCY_CATEGORY_NAME
  );
  const targetRemainderIdx = reserveIdx >= 0 ? reserveIdx : templates.length - 1;
  const roundingStep =
    budget >= 10_000_000 ? 100_000 : budget >= 100_000 ? 1_000 : 1;

  let allocatedOthers = 0;
  const result = templates.map((item, idx) => {
    const pct = Number(item.suggested_percent || 0);
    if (idx === targetRemainderIdx) {
      return {
        code: item.code,
        name: item.name,
        suggested_percent: pct,
        planned_amount: 0,
      };
    }
    const raw = (budget * pct) / 100;
    const rounded = Math.round(raw / roundingStep) * roundingStep;
    allocatedOthers += rounded;
    return {
      code: item.code,
      name: item.name,
      suggested_percent: pct,
      planned_amount: rounded,
    };
  });

  if (allocatedOthers > budget) {
    let excess = allocatedOthers - budget;
    const adjustableIndices = result
      .map((item, idx) => ({ idx, amount: item.planned_amount }))
      .filter((entry) => entry.idx !== targetRemainderIdx && entry.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    for (const entry of adjustableIndices) {
      if (excess <= 0) break;
      const reduction = Math.min(entry.amount, excess);
      result[entry.idx].planned_amount -= reduction;
      allocatedOthers -= reduction;
      excess -= reduction;
    }
  }

  result[targetRemainderIdx].planned_amount = Math.max(
    0,
    budget - allocatedOthers
  );
  return result;
}
