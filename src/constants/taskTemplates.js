export const TASK_PRIORITIES = ["low", "medium", "high"];
export const TASK_STATUSES = ["todo", "in_progress", "done"];
export const TASK_MILESTONES = [
  "12m",
  "6m",
  "3m",
  "1m",
  "1w",
  "wedding_day",
];

export const DEFAULT_TASK_TEMPLATES = Object.freeze([
  Object.freeze({
    milestone: "12m",
    name: "Trước lễ cưới 6–12 tháng",
    items: Object.freeze([
      {
        title: "Chốt ngày cưới, quy mô khách mời và tổng ngân sách dự kiến",
        offset_days: -240,
        category: "Kế hoạch",
      },
      {
        title: "Khảo sát và đặt cọc nhà hàng / sảnh tiệc cưới",
        offset_days: -210,
        category: "Địa điểm",
      },
      {
        title: "Tìm kiếm và đặt lịch studio chụp ảnh Pre-wedding & phóng sự cưới",
        offset_days: -195,
        category: "Ảnh & Video",
      },
    ]),
  }),
  Object.freeze({
    milestone: "6m",
    name: "Trước lễ cưới 3–6 tháng",
    items: Object.freeze([
      {
        title: "Lên danh sách khách mời dự kiến cho hai họ và bạn bè",
        offset_days: -150,
        category: "Khách mời",
      },
      {
        title: "Chọn đơn vị trang trí tiệc cưới & lễ gia tiên",
        offset_days: -135,
        category: "Trang trí",
      },
      {
        title: "Đặt lịch thuê/may váy cưới, áo dài và vest chú rể",
        offset_days: -120,
        category: "Trang phục",
      },
    ]),
  }),
  Object.freeze({
    milestone: "3m",
    name: "Trước lễ cưới 1–3 tháng",
    items: Object.freeze([
      {
        title: "Chụp ảnh Pre-wedding và chốt ảnh cổng, album trưng bày",
        offset_days: -75,
        category: "Ảnh & Video",
      },
      {
        title: "Thiết kế Website cưới, thiệp số và in thiệp mời chính thức",
        offset_days: -60,
        category: "Thiệp mời",
      },
      {
        title: "Chọn nhẫn cưới, mâm quả tráp ăn hỏi và đặt xe hoa",
        offset_days: -50,
        category: "Nghi lễ",
      },
    ]),
  }),
  Object.freeze({
    milestone: "1m",
    name: "Trước lễ cưới 2–4 tuần",
    items: Object.freeze([
      {
        title: "Gửi thiệp mời chính thức và mở cổng xác nhận tham dự (RSVP)",
        offset_days: -25,
        category: "Khách mời",
      },
      {
        title: "Thử váy cưới/vest lần cuối và chốt lịch trang điểm",
        offset_days: -18,
        category: "Trang phục",
      },
      {
        title: "Chốt kịch bản MC, âm thanh ánh sáng và thực đơn thử món",
        offset_days: -14,
        category: "Chương trình",
      },
    ]),
  }),
  Object.freeze({
    milestone: "1w",
    name: "Tuần lễ trước ngày cưới",
    items: Object.freeze([
      {
        title: "Chốt số lượng khách tham dự RSVP và hoàn thiện sơ đồ bàn tiệc",
        offset_days: -5,
        category: "Bàn tiệc",
      },
      {
        title: "Xác nhận lại giờ giấc với tất cả nhà cung cấp & chuẩn bị tiền thanh toán",
        offset_days: -3,
        category: "Nhà cung cấp",
      },
      {
        title: "Chuẩn bị nhẫn cưới, phong bì lì xì đội bưng quả và danh sách phân công",
        offset_days: -2,
        category: "Hậu cần",
      },
    ]),
  }),
  Object.freeze({
    milestone: "wedding_day",
    name: "Ngày diễn ra lễ cưới",
    items: Object.freeze([
      {
        title: "Kiểm tra trang trí sảnh tiệc, âm thanh ánh sáng và bàn gallery",
        offset_days: 0,
        category: "Điều phối",
      },
      {
        title: "Bàn giao danh sách bàn tiệc & hộp quà mừng cho người phụ trách đón khách",
        offset_days: 0,
        category: "Đón khách",
      },
    ]),
  }),
]);

export const inferMilestoneFromOffset = (daysBeforeWedding) => {
  if (daysBeforeWedding === null || daysBeforeWedding === undefined) {
    return "unscheduled";
  }
  if (daysBeforeWedding <= 0) return "wedding_day";
  if (daysBeforeWedding <= 7) return "1w";
  if (daysBeforeWedding <= 30) return "1m";
  if (daysBeforeWedding <= 90) return "3m";
  if (daysBeforeWedding <= 180) return "6m";
  return "12m";
};
