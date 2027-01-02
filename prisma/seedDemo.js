import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import {
  BUDGET_CATEGORY_TEMPLATES,
  allocateBudgetByTemplates,
  validateTemplatePercentTotal,
} from "../src/constants/budgetCategoryTemplates.js";
import { DEFAULT_SERVICE_CATEGORIES } from "../src/constants/serviceCategories.js";
import { DEFAULT_TASK_TEMPLATES } from "../src/constants/taskTemplates.js";
import { DEFAULT_FEATURE_DATA } from "../src/constants/featureDefaults.js";
import {
  COMPACT_GUEST_CONCIERGE_SYSTEM_PROMPT,
  WEDDING_PLANNER_SYSTEM_PROMPT,
} from "../src/prompts/weddingPlannerPrompt.js";
import { ensureKnowledgeTableReady } from "../src/services/aiTrainingService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "EverWed@2027";
const CONTRACT_MARKER = "\n\n<!--EW_CONTRACT-->";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const INVITATION_TEMPLATE_SEEDS = [
  {
    name: "N00 — Ngoại Cảnh Biển",
    preview_url:
      "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=900&q=80",
    layout_config: {
      code: "N00",
      style: "coastal-3d",
      palette: ["#F6F1EA", "#2D4A5E", "#C8A96E"],
      envelopeEffect: "3d-ribbon",
    },
  },
  {
    name: "N01 — Song Hỷ Truyền Thống",
    preview_url:
      "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=900&q=80",
    layout_config: {
      code: "N01",
      style: "traditional-red-gold",
      palette: ["#8B1E24", "#FDF6EC", "#D4AF37"],
      envelopeEffect: "3d-wax-seal",
    },
  },
  {
    name: "N02 — Tạp Chí Minimalist",
    preview_url:
      "https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=900&q=80",
    layout_config: {
      code: "N02",
      style: "editorial-minimal",
      palette: ["#FFFFFF", "#1F1A17", "#A89F91"],
      envelopeEffect: "3d-fold",
    },
  },
  {
    name: "N03 — Vòm Hoa Botanical",
    preview_url:
      "https://images.unsplash.com/photo-1520854221256-17451cc331bf?auto=format&fit=crop&w=900&q=80",
    layout_config: {
      code: "N03",
      style: "botanical-arch",
      palette: ["#F4F7F2", "#4B6A52", "#D5A798"],
      envelopeEffect: "3d-floral",
    },
  },
  {
    name: "N04 — Ruy-băng Xanh Navy",
    preview_url:
      "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?auto=format&fit=crop&w=900&q=80",
    layout_config: {
      code: "N04",
      style: "navy-ribbon-royal",
      palette: ["#1A2B4C", "#FAF8F5", "#C5A059"],
      envelopeEffect: "3d-navy-ribbon",
    },
  },
];

const DEMO_USERS = [
  {
    key: "admin",
    email: "admin@everwedding.vn",
    full_name: "Đinh Thành Lợi (Admin)",
    role: "admin",
  },
  {
    key: "couple1",
    email: "couple1@everwedding.vn",
    full_name: "Nguyễn Minh Khôi",
    role: "couple",
  },
  {
    key: "couple2",
    email: "couple2@everwedding.vn",
    full_name: "Trần Quốc Bảo",
    role: "couple",
  },
  {
    key: "couple3",
    email: "couple3@everwedding.vn",
    full_name: "Võ Hoàng Nam",
    role: "couple",
  },
  {
    key: "organizer",
    email: "organizer@everwedding.vn",
    full_name: "Nguyễn Trọng Nhân (Đồng tổ chức)",
    role: "couple",
  },
  {
    key: "viewer",
    email: "viewer@everwedding.vn",
    full_name: "Đoàn Minh Thuận (Người thân xem)",
    role: "couple",
  },
  {
    key: "guest",
    email: "guest@everwedding.vn",
    full_name: "Nguyễn Trần Lê Bảo (Khách mời)",
    role: "guest",
  },
];

const makeInviteToken = (slug, index) =>
  crypto
    .createHash("sha256")
    .update(`everwed-v1:${slug}:guest:${index}`)
    .digest("hex")
    .slice(0, 32);

const relativeDate = (offsetDays) => {
  const now = new Date();
  const utcDay = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  return new Date(utcDay + offsetDays * MS_PER_DAY);
};

const dateIso = (d) => d.toISOString().slice(0, 10);

const encodeVendorNote = (plainNote, contract) =>
  `${plainNote}${CONTRACT_MARKER}${JSON.stringify(contract)}`;

const buildVietQrUrl = (bankCode, accountNumber) =>
  `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNumber)}-compact2.png`;

const DEMO_WEDDINGS = [
  {
    slug: "minh-khoi-thao-vy-2027",
    ownerKey: "couple1",
    title: "Lễ Cưới Minh Khôi & Thảo Vy",
    groom_name: "Nguyễn Minh Khôi",
    bride_name: "Lê Thảo Vy",
    wedding_date: new Date("2027-03-20T00:00:00.000Z"),
    venue_name: "GEM Center — Sảnh Pollux",
    venue_address: "08 Nguyễn Bỉnh Khiêm, Phường Đa Kao, Quận 1, TP.HCM",
    total_budget: 450000000,
    status: "active",
    templateCode: "N01",
    collaborators: [
      { userKey: "organizer", member_role: "editor" },
      { userKey: "viewer", member_role: "viewer" },
    ],
    groups: [
      { name: "Gia đình Nhà Trai", side: "groom" },
      { name: "Gia đình Nhà Gái", side: "bride" },
      { name: "Bạn đại học HUTECH", side: "both" },
      { name: "Đồng nghiệp & Đối tác", side: "both" },
    ],
    guests: [
      { full_name: "Ông Nguyễn Văn Hùng", phone: "0901000101", email: "hung.nguyen.demo@everwedding.vn", group: "Gia đình Nhà Trai", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: "Bàn mặn truyền thống", wish_message: "Chúc hai con trăm năm hạnh phúc, sớm sinh quý tử!" },
      { full_name: "Bà Trần Thị Lan", phone: "0901000102", email: "lan.tran.demo@everwedding.vn", group: "Gia đình Nhà Trai", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Ít dầu mỡ", wish_message: "Chúc Minh Khôi và Thảo Vy mãi gắn bó yêu thương." },
      { full_name: "Nguyễn Văn Quang", phone: "0901000103", email: "quang.nguyen.demo@everwedding.vn", group: "Gia đình Nhà Trai", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc mừng tân lang tân nương!" },
      { full_name: "Nguyễn Thị Thu Hà", phone: "0901000104", email: "ha.nguyen.demo@everwedding.vn", group: "Gia đình Nhà Trai", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Ăn chay trường", wish_message: "Hạnh phúc viên mãn nhé hai em!" },
      { full_name: "Nguyễn Minh Tuấn", phone: "0901000105", email: "tuan.nguyen.demo@everwedding.vn", group: "Gia đình Nhà Trai", max_companions: 1, rsvp_status: "accepted", attending_count: 1, dietary_note: null, wish_message: "Hẹn gặp hai bạn tại GEM Center!" },
      { full_name: "Nguyễn Hoàng Anh", phone: "0901000106", email: "anh.nguyen.demo@everwedding.vn", group: "Gia đình Nhà Trai", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Ông Lê Thanh Tùng", phone: "0901000107", email: "tung.le.demo@everwedding.vn", group: "Gia đình Nhà Gái", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: "Bàn mặn truyền thống", wish_message: "Chúc hai con luôn đồng hành và trân trọng nhau." },
      { full_name: "Bà Phạm Thị Mai", phone: "0901000108", email: "mai.pham.demo@everwedding.vn", group: "Gia đình Nhà Gái", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Mừng ngày trọng đại của Thảo Vy và Minh Khôi." },
      { full_name: "Lê Hữu Phước", phone: "0901000109", email: "phuoc.le.demo@everwedding.vn", group: "Gia đình Nhà Gái", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc hai bạn sớm có tin vui!" },
      { full_name: "Lê Ngọc Diệp", phone: "0901000110", email: "diep.le.demo@everwedding.vn", group: "Gia đình Nhà Gái", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Không ăn hải sản", wish_message: "Thiệp 3D đẹp quá, hẹn gặp ở sảnh Pollux!" },
      { full_name: "Lê Thị Kim Oanh", phone: "0901000111", email: "oanh.le.demo@everwedding.vn", group: "Gia đình Nhà Gái", max_companions: 1, rsvp_status: "accepted", attending_count: 1, dietary_note: null, wish_message: "Chúc cô dâu xinh đẹp rạng ngời ngày cưới!" },
      { full_name: "Phạm Đức Duy", phone: "0901000112", email: "duy.pham.demo@everwedding.vn", group: "Gia đình Nhà Gái", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Tiếc quá anh đi công tác Nhật đúng ngày đó, gửi quà mừng qua VietQR nhé!" },
      { full_name: "Đinh Hoàng Long", phone: "0901000113", email: "long.dinh.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Hội 23DTHA4 có mặt đông đủ quẩy hết mình!" },
      { full_name: "Trần Mỹ Linh", phone: "0901000114", email: "linh.tran.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Ăn chay", wish_message: "Chúc đôi bạn trẻ trăm năm hạnh phúc!" },
      { full_name: "Vũ Gia Huy", phone: "0901000115", email: "huy.vu.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Mãi keo nhé Khôi & Vy!" },
      { full_name: "Bùi Thanh Trúc", phone: "0901000116", email: "truc.bui.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 0, rsvp_status: "accepted", attending_count: 1, dietary_note: null, wish_message: "Rất háo hức chờ ngày vui của hai bạn." },
      { full_name: "Hoàng Minh Đức", phone: "0901000117", email: "duc.hoang.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc mừng cặp đôi đẹp nhất khóa!" },
      { full_name: "Ngô Bảo Trâm", phone: "0901000118", email: "tram.ngo.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Phan Anh Khoa", phone: "0901000119", email: "khoa.phan.demo@everwedding.vn", group: "Bạn đại học HUTECH", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Chúc hai bạn hạnh phúc, tiếc quá mình bận lịch gia đình." },
      { full_name: "Đỗ Quốc Việt", phone: "0901000120", email: "viet.do.demo@everwedding.vn", group: "Đồng nghiệp & Đối tác", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc mừng anh Khôi lập gia đình!" },
      { full_name: "Huỳnh Thảo Nhi", phone: "0901000121", email: "nhi.huynh.demo@everwedding.vn", group: "Đồng nghiệp & Đối tác", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Dị ứng đậu phộng", wish_message: "Chúc hai bạn một đám cưới thật trọn vẹn!" },
      { full_name: "Tạ Minh Trí", phone: "0901000122", email: "tri.ta.demo@everwedding.vn", group: "Đồng nghiệp & Đối tác", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Hẹn gặp cả team tại tiệc tối 20/03!" },
      { full_name: "Dương Khánh Vy", phone: "0901000123", email: "vy.duong.demo@everwedding.vn", group: "Đồng nghiệp & Đối tác", max_companions: 0, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Lý Thành Đạt", phone: "0901000124", email: "dat.ly.demo@everwedding.vn", group: "Đồng nghiệp & Đối tác", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Trương Ngọc Ánh", phone: "0901000125", email: "anh.truong.demo@everwedding.vn", group: "Đồng nghiệp & Đối tác", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Chúc hai bạn trăm năm hạnh phúc viên mãn." },
    ],
    tables: [
      { name: "Bàn VIP 01 — Gia đình Nhà Trai", capacity: 10, shape: "round", menu: "Thực đơn Cao cấp A (8 món + Rượu vang)", pos_x: 120, pos_y: 120, targetGroup: "Gia đình Nhà Trai" },
      { name: "Bàn VIP 02 — Gia đình Nhà Gái", capacity: 10, shape: "round", menu: "Thực đơn Cao cấp A (8 món + Rượu vang)", pos_x: 340, pos_y: 120, targetGroup: "Gia đình Nhà Gái" },
      { name: "Bàn 03 — Bạn đại học HUTECH", capacity: 10, shape: "round", menu: "Thực đơn Tiệc tối B + 1 phần chay", pos_x: 120, pos_y: 310, targetGroup: "Bạn đại học HUTECH" },
      { name: "Bàn 04 — Đồng nghiệp & Đối tác", capacity: 10, shape: "round", menu: "Thực đơn Tiệc tối B (Không đậu phộng)", pos_x: 340, pos_y: 310, targetGroup: "Đồng nghiệp & Đối tác" },
      { name: "Bàn 05 — Bàn dự phòng & Khách mở rộng", capacity: 8, shape: "rectangle", menu: "Thực đơn Linh hoạt", pos_x: 560, pos_y: 215, targetGroup: null },
    ],
    vendors: [
      {
        name: "GEM Center Hospitality",
        category: "Nhà hàng & Tiệc cưới",
        phone: "02839111222",
        email: "events@gemcenter.demo.vn",
        address: "08 Nguyễn Bỉnh Khiêm, Quận 1, TP.HCM",
        status: "booked",
        note: "Sảnh Pollux tầng 3, miễn phí màn hình LED và bàn gallery tiêu chuẩn.",
        contract: {
          contract_code: "HD-GEM-2027-01",
          signed_date: dateIso(relativeDate(-45)),
          contract_value: 180000000,
          deposit_amount: 60000000,
          deposit_due_date: dateIso(relativeDate(-30)),
          final_due_date: dateIso(relativeDate(6)),
          contact_person: "Chị Minh Châu — Banquet Manager",
          terms: "Cọc 30% khi ký hợp đồng, thanh toán đợt 2 trước tiệc 7 ngày theo Điều 328 BLDS.",
          status: "signed",
        },
      },
      {
        name: "L'Amour Floral & Wedding Decor",
        category: "Trang trí & Hoa cưới",
        phone: "0908111222",
        email: "booking@lamourdecor.demo.vn",
        address: "112 Hai Bà Trưng, Quận 1, TP.HCM",
        status: "booked",
        note: "Concept hoa tươi trắng — vàng champagne, gồm lễ gia tiên và sảnh tiệc.",
        contract: {
          contract_code: "HD-DEC-2027-02",
          signed_date: dateIso(relativeDate(-35)),
          contract_value: 47500000,
          deposit_amount: 20000000,
          deposit_due_date: dateIso(relativeDate(-20)),
          final_due_date: dateIso(relativeDate(-2)),
          contact_person: "Anh Quốc Khánh — Art Director",
          terms: "Bàn giao hoa tươi nhập khẩu trước 14:00 ngày cưới.",
          status: "signed",
        },
      },
      {
        name: "TuArt Wedding Studio Sài Gòn",
        category: "Chụp ảnh & Quay phim",
        phone: "0908333444",
        email: "saigon@tuart.demo.vn",
        address: "147 Hồ Văn Huê, Phú Nhuận, TP.HCM",
        status: "booked",
        note: "Gói Pre-wedding Đà Lạt + 2 máy ảnh phóng sự + 1 máy quay highlight 4K.",
        contract: {
          contract_code: "HD-PHO-2027-03",
          signed_date: dateIso(relativeDate(-40)),
          contract_value: 38000000,
          deposit_amount: 15000000,
          deposit_due_date: dateIso(relativeDate(-25)),
          final_due_date: dateIso(relativeDate(12)),
          contact_person: "Chị Thanh Tâm",
          terms: "Trả ảnh chỉnh sửa trong 10 ngày làm việc sau lễ cưới.",
          status: "signed",
        },
      },
      {
        name: "Nicole Bridal & Veston",
        category: "Trang phục & Trang điểm",
        phone: "0908555666",
        email: "care@nicolebridal.demo.vn",
        address: "51 Hồ Văn Huê, Phú Nhuận, TP.HCM",
        status: "booked",
        note: "2 váy cưới cao cấp, 2 áo dài gia tiên và 2 bộ vest chú rể may đo.",
        contract: {
          contract_code: "HD-ATT-2027-04",
          signed_date: dateIso(relativeDate(-25)),
          contract_value: 28000000,
          deposit_amount: 10000000,
          deposit_due_date: dateIso(relativeDate(3)),
          final_due_date: dateIso(relativeDate(20)),
          contact_person: "Chị Gia Hân",
          terms: "Hỗ trợ chỉnh sửa số đo miễn phí 2 lần trước tiệc.",
          status: "signed",
        },
      },
      {
        name: "MC Quang Bảo & Acoustic Band",
        category: "Âm thanh, Ánh sáng & MC",
        phone: "0908777888",
        email: "mcquangbao@demo.vn",
        address: "Quận 3, TP.HCM",
        status: "contacted",
        note: "MC song ngữ Việt - Anh kèm nhóm nhạc Violin/Acoustic đón khách 90 phút.",
        contract: {
          contract_code: "HD-MC-2027-05",
          signed_date: null,
          contract_value: 14000000,
          deposit_amount: 4000000,
          deposit_due_date: dateIso(relativeDate(5)),
          final_due_date: dateIso(relativeDate(25)),
          contact_person: "Anh Quang Bảo",
          terms: "Xác nhận kịch bản chương trình trước lễ 7 ngày.",
          status: "negotiating",
        },
      },
    ],
    expenses: [
      { category: "Nhà hàng, Tiệc cưới & Đồ uống", vendor: "GEM Center Hospitality", title: "Đặt cọc sảnh Pollux đợt 1 (30%)", estimated_amount: 60000000, actual_amount: 60000000, paid_amount: 60000000, due_date: relativeDate(-30), payment_status: "paid" },
      { category: "Nhà hàng, Tiệc cưới & Đồ uống", vendor: "GEM Center Hospitality", title: "Thanh toán thực đơn & đồ uống 25 bàn", estimated_amount: 120000000, actual_amount: 120000000, paid_amount: 40000000, due_date: relativeDate(6), payment_status: "deposit" },
      { category: "Trang trí tiệc cưới & Lễ Gia tiên", vendor: "L'Amour Floral & Wedding Decor", title: "Gói hoa tươi sảnh tiệc & nâng cấp cổng hoa", estimated_amount: 45000000, actual_amount: 47500000, paid_amount: 20000000, due_date: relativeDate(-2), payment_status: "deposit" },
      { category: "Chụp ảnh, Quay phim & Phóng sự cưới", vendor: "TuArt Wedding Studio Sài Gòn", title: "Trọn gói Pre-wedding Đà Lạt & Phóng sự 4K", estimated_amount: 38000000, actual_amount: 38000000, paid_amount: 15000000, due_date: relativeDate(12), payment_status: "deposit" },
      { category: "Trang phục cưới, Trang điểm & Làm tóc", vendor: "Nicole Bridal & Veston", title: "Thuê 2 váy cưới, áo dài & may đo vest chú rể", estimated_amount: 28000000, actual_amount: 28000000, paid_amount: 10000000, due_date: relativeDate(3), payment_status: "deposit" },
      { category: "Nhẫn cưới, Sính lễ & Lễ vật hai họ", vendor: null, title: "Cặp nhẫn cưới kim cương PNJ & 6 tráp ăn hỏi", estimated_amount: 26000000, actual_amount: 25500000, paid_amount: 25500000, due_date: relativeDate(-15), payment_status: "paid" },
      { category: "Âm thanh, Ánh sáng, MC & Giải trí", vendor: "MC Quang Bảo & Acoustic Band", title: "MC song ngữ & ban nhạc Acoustic đón khách", estimated_amount: 14000000, actual_amount: 14000000, paid_amount: 0, due_date: relativeDate(5), payment_status: "unpaid" },
      { category: "Thiệp mời, Quà cảm ơn, Xe hoa & Chi phí khác", vendor: null, title: "In 250 thiệp giấy ép kim & gói EverWedding VIP", estimated_amount: 7500000, actual_amount: 7200000, paid_amount: 7200000, due_date: relativeDate(-10), payment_status: "paid" },
      { category: "Thiệp mời, Quà cảm ơn, Xe hoa & Chi phí khác", vendor: null, title: "Thuê xe hoa Mercedes E300 & quà cảm ơn nến thơm", estimated_amount: 6500000, actual_amount: 6500000, paid_amount: 2000000, due_date: relativeDate(10), payment_status: "deposit" },
      { category: "Quỹ dự phòng phát sinh", vendor: null, title: "Dự phòng 2 bàn tiệc phát sinh giờ chót", estimated_amount: 15000000, actual_amount: 0, paid_amount: 0, due_date: relativeDate(15), payment_status: "unpaid" },
    ],
    albums: [
      {
        title: "Pre-wedding Đà Lạt 2026",
        photos: [
          { url: "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80", caption: "Bình minh đồi thông Đà Lạt", is_approved: true },
          { url: "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80", caption: "Khoảnh khắc trao nhẫn dưới nắng chiều", is_approved: true },
          { url: "https://images.unsplash.com/photo-1520854221256-17451cc331bf?auto=format&fit=crop&w=1200&q=80", caption: "Váy cưới cổ điển giữa vườn hoa trắng", is_approved: true },
          { url: "https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=1200&q=80", caption: "Dạo bước phố núi cùng nhau", is_approved: true },
        ],
      },
      {
        title: "Khoảnh khắc Khách mời chia sẻ",
        photos: [
          { url: "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?auto=format&fit=crop&w=1200&q=80", caption: "Check-in lễ ăn hỏi tại tư gia", is_approved: true, guestIndex: 12, report: { reporter_name: "Trần Mỹ Linh", reason: "Ảnh bị nghiêng sáng nhẹ, nhờ cô dâu kiểm tra lại giúp" } },
          { url: "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80", caption: "Không gian bàn tiệc hoa tươi cực lung linh", is_approved: true, guestIndex: 13 },
          { url: "https://images.unsplash.com/photo-1507504031003-b417219a0fde?auto=format&fit=crop&w=1200&q=80", caption: "Ảnh hậu trường đội bưng quả (chờ duyệt)", is_approved: false, guestIndex: 14 },
          { url: "https://images.unsplash.com/photo-1525772764200-be829a350797?auto=format&fit=crop&w=1200&q=80", caption: "Khoảnh khắc bạn đại học chúc mừng (chờ duyệt)", is_approved: false, guestIndex: 15 },
        ],
      },
    ],
    giftAccounts: [
      { bank_code: "VCB", account_number: "1028472918", account_name: "NGUYEN MINH KHOI", is_enabled: true },
      { bank_code: "TCB", account_number: "19036842159011", account_name: "LE THAO VY", is_enabled: true },
    ],
    gifts: [
      { giver_name: "Phạm Đức Duy", amount: 5000000, message: "Chúc hai em trăm năm hạnh phúc, anh công tác xa gửi quà mừng trước nhé!", status: "confirmed", guestIndex: 11 },
      { giver_name: "Đinh Hoàng Long", amount: 2000000, message: "Chúc Khôi & Vy sớm đón thiên thần nhỏ!", status: "confirmed", guestIndex: 12 },
      { giver_name: "Trần Mỹ Linh", amount: 1500000, message: "Mãi hạnh phúc như ngày đầu nhé hai bạn.", status: "confirmed", guestIndex: 13 },
      { giver_name: "Đỗ Quốc Việt", amount: 3000000, message: "Mừng hạnh phúc hai bạn từ team Công nghệ!", status: "confirmed", guestIndex: 19 },
      { giver_name: "Huỳnh Thảo Nhi", amount: 2000000, message: "Chúc cô dâu chú rể vạn sự như ý!", status: "confirmed", guestIndex: 20 },
      { giver_name: "Phan Anh Khoa", amount: 1000000, message: "Tiếc không dự được, chúc hai bạn mãi vui vẻ bên nhau.", status: "confirmed", guestIndex: 18 },
      { giver_name: "Vũ Gia Huy", amount: 2000000, message: "Chuyển khoản mừng cưới sớm, hẹn gặp ngày 20/03!", status: "pending", guestIndex: 14 },
      { giver_name: "Tạ Minh Trí", amount: 5000000, message: "Quà mừng chung từ nhóm Đối tác Dự án.", status: "pending", guestIndex: 21 },
    ],
    faqs: [
      { question: "Tiệc cưới bắt đầu đón khách lúc mấy giờ?", answer: "Lễ đón khách và chụp ảnh bàn gallery bắt đầu từ 17:30, nghi thức làm lễ chính thức lúc 18:30 tại Sảnh Pollux — GEM Center." },
      { question: "Trang phục tham dự (Dress code) gợi ý là gì?", answer: "Hai bạn khuyến khích tông màu Pastel, Be, Trắng kem hoặc Xanh Navy thanh lịch." },
      { question: "Sảnh tiệc có bãi gửi xe ô tô và xe máy không?", answer: "GEM Center có hầm gửi xe rộng rãi cho cả ô tô và xe máy ngay lối vào đường Nguyễn Bỉnh Khiêm, có nhân viên điều phối hỗ trợ miễn phí 4 giờ đầu." },
      { question: "Khách ăn chay hoặc dị ứng thực phẩm đăng ký thế nào?", answer: "Quý khách chỉ cần ghi chú trong mục Thực đơn / Dị ứng khi xác nhận RSVP trực tuyến, nhà hàng sẽ chuẩn bị phần ăn riêng." },
      { question: "Có chỗ lưu trú gần địa điểm tổ chức cho khách ở xa không?", answer: "Khách sạn Sofitel Saigon Plaza và M Hotel cách GEM Center chỉ 5 phút đi bộ; tụi mình có mã ưu đãi phòng trong mục Lưu trú trên trang cưới." },
    ],
    schedule: [
      { time: "08:30", title: "Lễ Vu Quy & Rước dâu", location: "Tư gia Nhà Gái — Quận 3" },
      { time: "10:00", title: "Lễ Gia Tiên & Tiệc trà hai họ", location: "Tư gia Nhà Trai — Phú Nhuận" },
      { time: "17:30", title: "Đón khách & Chụp ảnh Gallery", location: "Sảnh Pollux — GEM Center" },
      { time: "18:30", title: "Nghi thức Thành Hôn & Khai tiệc", location: "Sảnh Pollux — GEM Center" },
      { time: "20:00", title: "Giao lưu Acoustic & Tung hoa cưới", location: "Sảnh Pollux — GEM Center" },
    ],
  },
  {
    slug: "quoc-bao-ngoc-han-2027",
    ownerKey: "couple2",
    title: "Lễ Thành Hôn Quốc Bảo & Ngọc Hân",
    groom_name: "Trần Quốc Bảo",
    bride_name: "Phạm Ngọc Hân",
    wedding_date: new Date("2027-04-10T00:00:00.000Z"),
    venue_name: "White Palace Phạm Văn Đồng — Grand Ballroom",
    venue_address: "588 Phạm Văn Đồng, TP. Thủ Đức, TP.HCM",
    total_budget: 320000000,
    status: "active",
    templateCode: "N04",
    collaborators: [{ userKey: "organizer", member_role: "editor" }],
    groups: [
      { name: "Gia đình hai họ", side: "both" },
      { name: "Bạn bè thân thiết", side: "both" },
      { name: "Đồng nghiệp Công ty", side: "groom" },
    ],
    guests: [
      { full_name: "Ông Trần Văn Sơn", phone: "0901000201", email: "son.tran.demo@everwedding.vn", group: "Gia đình hai họ", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc hai con xây dựng tổ ấm hạnh phúc!" },
      { full_name: "Bà Nguyễn Thị Hạnh", phone: "0901000202", email: "hanh.nguyen.demo@everwedding.vn", group: "Gia đình hai họ", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Ít cay", wish_message: "Chúc Bảo và Hân răng long đầu bạc." },
      { full_name: "Ông Phạm Minh Hiếu", phone: "0901000203", email: "hieu.pham.demo@everwedding.vn", group: "Gia đình hai họ", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Mừng ngày vui lớn của hai gia đình." },
      { full_name: "Bà Võ Thị Thu", phone: "0901000204", email: "thu.vo.demo@everwedding.vn", group: "Gia đình hai họ", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Ăn chay", wish_message: "Chúc hai cháu mãi thuận hòa yêu thương!" },
      { full_name: "Trần Gia Bảo", phone: "0901000205", email: "giabao.tran.demo@everwedding.vn", group: "Gia đình hai họ", max_companions: 1, rsvp_status: "accepted", attending_count: 1, dietary_note: null, wish_message: "Chúc mừng anh chị!" },
      { full_name: "Phạm Thị Hồng Nhung", phone: "0901000206", email: "nhung.pham.demo@everwedding.vn", group: "Gia đình hai họ", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Lê Anh Tuấn", phone: "0901000207", email: "tuan.le.demo@everwedding.vn", group: "Bạn bè thân thiết", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Hẹn gặp tại White Palace nhé!" },
      { full_name: "Nguyễn Kiều Trang", phone: "0901000208", email: "trang.nguyen.demo@everwedding.vn", group: "Bạn bè thân thiết", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc Ngọc Hân và Quốc Bảo trăm năm hạnh phúc!" },
      { full_name: "Đặng Minh Khang", phone: "0901000209", email: "khang.dang.demo@everwedding.vn", group: "Bạn bè thân thiết", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Mãi hạnh phúc nhé cặp đôi siêu dễ thương!" },
      { full_name: "Tô Thùy Dương", phone: "0901000210", email: "duong.to.demo@everwedding.vn", group: "Bạn bè thân thiết", max_companions: 0, rsvp_status: "accepted", attending_count: 1, dietary_note: null, wish_message: "Chắc chắn có mặt đúng giờ chụp ảnh cùng cô dâu!" },
      { full_name: "Cao Văn Hiền", phone: "0901000211", email: "hien.cao.demo@everwedding.vn", group: "Bạn bè thân thiết", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Rất tiếc mình đang ở nước ngoài, chúc hai bạn thật nhiều hạnh phúc!" },
      { full_name: "Hồ Ngọc Mai", phone: "0901000212", email: "mai.ho.demo@everwedding.vn", group: "Bạn bè thân thiết", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Nguyễn Đức Thịnh", phone: "0901000213", email: "thinh.nguyen.demo@everwedding.vn", group: "Đồng nghiệp Công ty", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc sếp Bảo hạnh phúc viên mãn!" },
      { full_name: "Phùng Thanh Thảo", phone: "0901000214", email: "thao.phung.demo@everwedding.vn", group: "Đồng nghiệp Công ty", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc hai bạn cuộc sống hôn nhân ngọt ngào!" },
      { full_name: "Lâm Quốc Hưng", phone: "0901000215", email: "hung.lam.demo@everwedding.vn", group: "Đồng nghiệp Công ty", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Cả phòng kỹ thuật đã chốt lịch dự tiệc!" },
      { full_name: "Mai Phương Anh", phone: "0901000216", email: "anh.mai.demo@everwedding.vn", group: "Đồng nghiệp Công ty", max_companions: 0, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Trịnh Xuân Trường", phone: "0901000217", email: "truong.trinh.demo@everwedding.vn", group: "Đồng nghiệp Công ty", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Châu Mỹ Duyên", phone: "0901000218", email: "duyen.chau.demo@everwedding.vn", group: "Đồng nghiệp Công ty", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Chúc hai bạn trăm năm hạnh phúc nhé!" },
    ],
    tables: [
      { name: "Bàn VIP 01 — Gia đình hai họ", capacity: 10, shape: "round", menu: "Thực đơn Hoàng Gia (8 món)", pos_x: 130, pos_y: 130, targetGroup: "Gia đình hai họ" },
      { name: "Bàn 02 — Bạn bè thân thiết", capacity: 10, shape: "round", menu: "Thực đơn Tiệc cưới chuẩn", pos_x: 350, pos_y: 130, targetGroup: "Bạn bè thân thiết" },
      { name: "Bàn 03 — Đồng nghiệp Công ty", capacity: 10, shape: "round", menu: "Thực đơn Tiệc cưới chuẩn", pos_x: 130, pos_y: 310, targetGroup: "Đồng nghiệp Công ty" },
      { name: "Bàn 04 — Khách mời mở rộng", capacity: 10, shape: "round", menu: "Thực đơn Tiệc cưới chuẩn", pos_x: 350, pos_y: 310, targetGroup: null },
    ],
    vendors: [
      {
        name: "White Palace Phạm Văn Đồng",
        category: "Nhà hàng & Tiệc cưới",
        phone: "02835351234",
        email: "sales@whitepalace.demo.vn",
        address: "588 Phạm Văn Đồng, TP. Thủ Đức, TP.HCM",
        status: "booked",
        note: "20 bàn tiệc Grand Ballroom kèm hệ thống âm thanh ánh sáng tiêu chuẩn.",
        contract: {
          contract_code: "HD-WP-2027-01",
          signed_date: dateIso(relativeDate(-20)),
          contract_value: 126000000,
          deposit_amount: 40000000,
          deposit_due_date: dateIso(relativeDate(-10)),
          final_due_date: dateIso(relativeDate(8)),
          contact_person: "Chị Kim Ngân",
          terms: "Chốt số bàn chính thức trước tiệc 5 ngày.",
          status: "signed",
        },
      },
      {
        name: "Kỳ Anh Wedding Film & Photo",
        category: "Chụp ảnh & Quay phim",
        phone: "0912333444",
        email: "studio@kyanhfilm.demo.vn",
        address: "Quận Bình Thạnh, TP.HCM",
        status: "booked",
        note: "Chụp studio Hàn Quốc + phóng sự cưới cả ngày.",
        contract: {
          contract_code: "HD-KA-2027-02",
          signed_date: dateIso(relativeDate(-15)),
          contract_value: 26000000,
          deposit_amount: 10000000,
          deposit_due_date: dateIso(relativeDate(4)),
          final_due_date: dateIso(relativeDate(30)),
          contact_person: "Anh Kỳ Anh",
          terms: "Giao 50 ảnh chỉnh màu trước tiệc để trình chiếu.",
          status: "signed",
        },
      },
      {
        name: "Blossom Atelier Decor",
        category: "Trang trí & Hoa cưới",
        phone: "0912555666",
        email: "hello@blossomatelier.demo.vn",
        address: "Quận 2, TP. Thủ Đức, TP.HCM",
        status: "contacted",
        note: "Concept xanh navy & hoa hồng trắng.",
        contract: {
          contract_code: "HD-BA-2027-03",
          signed_date: null,
          contract_value: 28000000,
          deposit_amount: 8000000,
          deposit_due_date: dateIso(relativeDate(7)),
          final_due_date: dateIso(relativeDate(25)),
          contact_person: "Chị Hà My",
          terms: "Đặt cọc giữ lịch hoa tươi mùa cưới.",
          status: "negotiating",
        },
      },
    ],
    expenses: [
      { category: "Nhà hàng, Tiệc cưới & Đồ uống", vendor: "White Palace Phạm Văn Đồng", title: "Cọc sảnh Grand Ballroom & thực đơn 20 bàn", estimated_amount: 126000000, actual_amount: 126000000, paid_amount: 40000000, due_date: relativeDate(8), payment_status: "deposit" },
      { category: "Trang trí tiệc cưới & Lễ Gia tiên", vendor: "Blossom Atelier Decor", title: "Trang trí sảnh Navy — Trắng & lễ gia tiên", estimated_amount: 28000000, actual_amount: 28000000, paid_amount: 5000000, due_date: relativeDate(7), payment_status: "deposit" },
      { category: "Chụp ảnh, Quay phim & Phóng sự cưới", vendor: "Kỳ Anh Wedding Film & Photo", title: "Chụp Pre-wedding & Phóng sự ngày cưới", estimated_amount: 26000000, actual_amount: 26000000, paid_amount: 10000000, due_date: relativeDate(4), payment_status: "deposit" },
      { category: "Trang phục cưới, Trang điểm & Làm tóc", vendor: null, title: "Thuê váy cưới, áo dài & makeup gia đình", estimated_amount: 20000000, actual_amount: 19500000, paid_amount: 19500000, due_date: relativeDate(-8), payment_status: "paid" },
      { category: "Nhẫn cưới, Sính lễ & Lễ vật hai họ", vendor: null, title: "Nhẫn cưới DOJI & mâm quả 6 tráp", estimated_amount: 18500000, actual_amount: 18500000, paid_amount: 18500000, due_date: relativeDate(-12), payment_status: "paid" },
      { category: "Thiệp mời, Quà cảm ơn, Xe hoa & Chi phí khác", vendor: null, title: "Thiệp cưới số EverWedding Pro & thiệp giấy", estimated_amount: 5500000, actual_amount: 5500000, paid_amount: 5500000, due_date: relativeDate(-5), payment_status: "paid" },
    ],
    albums: [
      {
        title: "Album Kỷ niệm Quốc Bảo & Ngọc Hân",
        photos: [
          { url: "https://images.unsplash.com/photo-1529634806980-85c3dd6d34ac?auto=format&fit=crop&w=1200&q=80", caption: "Bộ ảnh studio ánh sáng tự nhiên", is_approved: true },
          { url: "https://images.unsplash.com/photo-1537633552985-df8429e8048b?auto=format&fit=crop&w=1200&q=80", caption: "Nụ cười hạnh phúc ngày đính hôn", is_approved: true },
          { url: "https://images.unsplash.com/photo-1583939003579-730e3918a45a?auto=format&fit=crop&w=1200&q=80", caption: "Cầm tay nhau đi qua mọi chặng đường", is_approved: true },
          { url: "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1200&q=80", caption: "Ảnh khách mời gửi lời chúc sớm (chờ duyệt)", is_approved: false, guestIndex: 6 },
        ],
      },
    ],
    giftAccounts: [
      { bank_code: "MB", account_number: "090122334455", account_name: "TRAN QUOC BAO", is_enabled: true },
    ],
    gifts: [
      { giver_name: "Cao Văn Hiền", amount: 3000000, message: "Gửi quà mừng từ xa, chúc Bảo & Hân hạnh phúc ngập tràn!", status: "confirmed", guestIndex: 10 },
      { giver_name: "Lê Anh Tuấn", amount: 1500000, message: "Chúc hai bạn trăm năm hạnh phúc!", status: "confirmed", guestIndex: 6 },
      { giver_name: "Nguyễn Kiều Trang", amount: 1500000, message: "Mãi yêu thương nhau nhé!", status: "confirmed", guestIndex: 7 },
      { giver_name: "Nguyễn Đức Thịnh", amount: 2000000, message: "Mừng hạnh phúc gia đình mới!", status: "confirmed", guestIndex: 12 },
      { giver_name: "Phùng Thanh Thảo", amount: 1000000, message: "Chúc hai bạn thật nhiều niềm vui!", status: "pending", guestIndex: 13 },
    ],
    faqs: [
      { question: "Giờ đón khách và khai tiệc tại White Palace?", answer: "Đón khách từ 18:00 và khai tiệc lúc 19:00 ngày 10/04/2027 tại Grand Ballroom." },
      { question: "Có khu vực giữ xe và đón taxi thuận tiện không?", answer: "Sảnh chính mặt tiền Phạm Văn Đồng có lối đón trả khách rộng rãi và bãi xe tầng hầm miễn phí." },
      { question: "Dress code khuyến khích cho khách mời?", answer: "Xanh Navy, Trắng ngà hoặc Hồng phấn nhẹ nhàng." },
      { question: "Khách bận không đến dự có thể gửi lời chúc ở đâu?", answer: "Quý khách có thể gửi lời chúc tại mục Sổ vàng & Hộp quà mừng ngay trên website cưới." },
    ],
    schedule: [
      { time: "09:00", title: "Lễ Gia Tiên & Rước dâu", location: "TP. Thủ Đức" },
      { time: "18:00", title: "Đón khách & Check-in Photobooth", location: "White Palace Phạm Văn Đồng" },
      { time: "19:00", title: "Nghi thức Lễ Thành Hôn & Khai tiệc", location: "Grand Ballroom" },
    ],
  },
  {
    slug: "hoang-nam-khanh-linh-2027",
    ownerKey: "couple3",
    title: "Tiệc Báo Hỷ Hoàng Nam & Khánh Linh",
    groom_name: "Võ Hoàng Nam",
    bride_name: "Đặng Khánh Linh",
    wedding_date: new Date("2027-05-02T00:00:00.000Z"),
    venue_name: "Chloe Gallery — Sảnh Vườn Hồ Bán Nguyệt",
    venue_address: "06 Phan Văn Chương, Phú Mỹ Hưng, Quận 7, TP.HCM",
    total_budget: 200000000,
    status: "active",
    templateCode: "N00",
    collaborators: [],
    groups: [
      { name: "Họ nội Nhà Trai", side: "groom" },
      { name: "Họ ngoại Nhà Gái", side: "bride" },
      { name: "Bạn thân", side: "both" },
    ],
    guests: [
      { full_name: "Ông Võ Thanh Bình", phone: "0901000301", email: "binh.vo.demo@everwedding.vn", group: "Họ nội Nhà Trai", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc hai con sống đời hạnh phúc!" },
      { full_name: "Bà Lương Thị Thảo", phone: "0901000302", email: "thao.luong.demo@everwedding.vn", group: "Họ nội Nhà Trai", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Mừng ngày trọng đại của Hoàng Nam & Khánh Linh." },
      { full_name: "Võ Minh Nhật", phone: "0901000303", email: "nhat.vo.demo@everwedding.vn", group: "Họ nội Nhà Trai", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc anh chị mãi vui vẻ!" },
      { full_name: "Võ Thị Ngọc Bích", phone: "0901000304", email: "bich.vo.demo@everwedding.vn", group: "Họ nội Nhà Trai", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Ông Đặng Quốc Dũng", phone: "0901000305", email: "dung.dang.demo@everwedding.vn", group: "Họ ngoại Nhà Gái", max_companions: 2, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc hai con trăm năm hạnh phúc!" },
      { full_name: "Bà Nguyễn Thị Nga", phone: "0901000306", email: "nga.nguyen.demo@everwedding.vn", group: "Họ ngoại Nhà Gái", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: "Ăn chay", wish_message: "Thương chúc hai con luôn bình an." },
      { full_name: "Đặng Hoàng Yến", phone: "0901000307", email: "yen.dang.demo@everwedding.vn", group: "Họ ngoại Nhà Gái", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Tiệc sân vườn lãng mạn quá chị ơi!" },
      { full_name: "Đặng Tiến Đạt", phone: "0901000308", email: "dat.dang.demo@everwedding.vn", group: "Họ ngoại Nhà Gái", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Chúc hai anh chị hạnh phúc, em bận lịch thi cuối kỳ." },
      { full_name: "Nguyễn Gia Hân", phone: "0901000309", email: "han.nguyen.demo@everwedding.vn", group: "Bạn thân", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Hẹn tụ họp hoàng hôn Hồ Bán Nguyệt!" },
      { full_name: "Phạm Quang Vinh", phone: "0901000310", email: "vinh.pham.demo@everwedding.vn", group: "Bạn thân", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Chúc Nam & Linh hạnh phúc bền lâu!" },
      { full_name: "Trần Bảo Châu", phone: "0901000311", email: "chau.tran.demo@everwedding.vn", group: "Bạn thân", max_companions: 1, rsvp_status: "accepted", attending_count: 1, dietary_note: null, wish_message: "Chắc chắn đến sớm chụp hình cùng cô dâu!" },
      { full_name: "Lê Minh Quân", phone: "0901000312", email: "quan.le.demo@everwedding.vn", group: "Bạn thân", max_companions: 1, rsvp_status: "accepted", attending_count: 2, dietary_note: null, wish_message: "Mừng hạnh phúc đôi bạn trẻ!" },
      { full_name: "Huỳnh Gia Khang", phone: "0901000313", email: "khang.huynh.demo@everwedding.vn", group: "Bạn thân", max_companions: 0, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Bùi Ngọc Hân", phone: "0901000314", email: "han.bui.demo@everwedding.vn", group: "Bạn thân", max_companions: 1, rsvp_status: "pending", attending_count: 0, dietary_note: null, wish_message: null },
      { full_name: "Ngô Tấn Phát", phone: "0901000315", email: "phat.ngo.demo@everwedding.vn", group: "Bạn thân", max_companions: 1, rsvp_status: "declined", attending_count: 0, dietary_note: null, wish_message: "Chúc mừng đám cưới Hoàng Nam & Khánh Linh nhé!" },
    ],
    tables: [
      { name: "Bàn 01 — Họ nội Nhà Trai", capacity: 10, shape: "round", menu: "Set Menu Sân Vườn", pos_x: 120, pos_y: 140, targetGroup: "Họ nội Nhà Trai" },
      { name: "Bàn 02 — Họ ngoại Nhà Gái", capacity: 10, shape: "round", menu: "Set Menu Sân Vườn + 1 chay", pos_x: 340, pos_y: 140, targetGroup: "Họ ngoại Nhà Gái" },
      { name: "Bàn 03 — Bạn thân", capacity: 10, shape: "rectangle", menu: "BBQ & Wine Sunset", pos_x: 230, pos_y: 310, targetGroup: "Bạn thân" },
    ],
    vendors: [
      {
        name: "Chloe Gallery Events",
        category: "Nhà hàng & Tiệc cưới",
        phone: "02854109999",
        email: "booking@chloegallery.demo.vn",
        address: "06 Phan Văn Chương, Quận 7, TP.HCM",
        status: "booked",
        note: "Tiệc thân mật ngoài trời ven Hồ Bán Nguyệt cho 80 khách.",
        contract: {
          contract_code: "HD-CG-2027-01",
          signed_date: dateIso(relativeDate(-12)),
          contract_value: 85000000,
          deposit_amount: 25000000,
          deposit_due_date: dateIso(relativeDate(-5)),
          final_due_date: dateIso(relativeDate(14)),
          contact_person: "Chị Phương Thảo",
          terms: "Kèm phương án sảnh trong nhà dự phòng khi trời mưa.",
          status: "signed",
        },
      },
      {
        name: "Mộc Nhiên Studio",
        category: "Chụp ảnh & Quay phim",
        phone: "0938111333",
        email: "hello@mocnhien.demo.vn",
        address: "Quận 7, TP.HCM",
        status: "booked",
        note: "Gói chụp phóng sự tiệc thân mật 6 tiếng.",
        contract: {
          contract_code: "HD-MN-2027-02",
          signed_date: dateIso(relativeDate(-8)),
          contract_value: 16000000,
          deposit_amount: 5000000,
          deposit_due_date: dateIso(relativeDate(5)),
          final_due_date: dateIso(relativeDate(25)),
          contact_person: "Anh Nhật Minh",
          terms: "Trả toàn bộ ảnh gốc và 80 ảnh chỉnh sửa.",
          status: "signed",
        },
      },
    ],
    expenses: [
      { category: "Nhà hàng, Tiệc cưới & Đồ uống", vendor: "Chloe Gallery Events", title: "Cọc sảnh vườn & tiệc tối 8 bàn", estimated_amount: 85000000, actual_amount: 85000000, paid_amount: 25000000, due_date: relativeDate(14), payment_status: "deposit" },
      { category: "Chụp ảnh, Quay phim & Phóng sự cưới", vendor: "Mộc Nhiên Studio", title: "Phóng sự tiệc thân mật ngoài trời", estimated_amount: 16000000, actual_amount: 16000000, paid_amount: 5000000, due_date: relativeDate(5), payment_status: "deposit" },
      { category: "Trang trí tiệc cưới & Lễ Gia tiên", vendor: null, title: "Đèn fairy light & hoa bàn tiệc sân vườn", estimated_amount: 15000000, actual_amount: 15000000, paid_amount: 5000000, due_date: relativeDate(10), payment_status: "deposit" },
      { category: "Trang phục cưới, Trang điểm & Làm tóc", vendor: null, title: "Váy cưới nhẹ nhàng & vest linen chú rể", estimated_amount: 14000000, actual_amount: 14000000, paid_amount: 14000000, due_date: relativeDate(-4), payment_status: "paid" },
      { category: "Thiệp mời, Quà cảm ơn, Xe hoa & Chi phí khác", vendor: null, title: "Quà cảm ơn mật ong hoa rừng cho khách mời", estimated_amount: 4500000, actual_amount: 4500000, paid_amount: 4500000, due_date: relativeDate(-3), payment_status: "paid" },
    ],
    albums: [
      {
        title: "Hoàng hôn Phú Quốc — Nam & Linh",
        photos: [
          { url: "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80", caption: "Hoàng hôn trên bãi biển", is_approved: true },
          { url: "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80", caption: "Lời hẹn ước bên sóng biển", is_approved: true },
          { url: "https://images.unsplash.com/photo-1520854221256-17451cc331bf?auto=format&fit=crop&w=1200&q=80", caption: "Thiệp mời ngoài trời thân mật", is_approved: true },
        ],
      },
    ],
    giftAccounts: [
      { bank_code: "ACB", account_number: "204891234", account_name: "VO HOANG NAM", is_enabled: true },
    ],
    gifts: [
      { giver_name: "Đặng Tiến Đạt", amount: 1000000, message: "Chúc anh Nam chị Linh trăm năm hạnh phúc!", status: "confirmed", guestIndex: 7 },
      { giver_name: "Nguyễn Gia Hân", amount: 1500000, message: "Rất mong chờ tiệc sân vườn của hai bạn!", status: "confirmed", guestIndex: 8 },
      { giver_name: "Phạm Quang Vinh", amount: 2000000, message: "Hạnh phúc trọn vẹn nhé hai bạn!", status: "confirmed", guestIndex: 9 },
      { giver_name: "Ngô Tấn Phát", amount: 1000000, message: "Gửi quà mừng sớm qua VietQR!", status: "pending", guestIndex: 14 },
    ],
    faqs: [
      { question: "Tiệc tổ chức ngoài trời thì nên chọn giày dép thế nào?", answer: "Sảnh sân vườn lát gỗ và cỏ nhân tạo êm ái, khuyến khích giày đế vuông hoặc giày bệt thoải mái." },
      { question: "Thời gian đón khách lúc mấy giờ?", answer: "Đón khách ngắm hoàng hôn từ 17:00 và dùng tiệc tối lúc 18:30 tại Chloe Gallery." },
      { question: "Khi trời mưa có phương án thay thế không?", answer: "Chloe Gallery đã chuẩn bị sẵn sảnh tiệc trong nhà liền kề để lễ cưới diễn ra trọn vẹn." },
    ],
    schedule: [
      { time: "17:00", title: "Cocktail Sunset & Đón khách", location: "Sảnh Vườn Hồ Bán Nguyệt" },
      { time: "18:00", title: "Trao lời thề nguyện (Vow Ceremony)", location: "Chloe Gallery" },
      { time: "18:45", title: "Tiệc tối thân mật & Acoustic", location: "Chloe Gallery" },
    ],
  },
];

export async function seedMasterData(prismaClient, adminUserId) {
  await prismaClient.$executeRawUnsafe(
    `ALTER TABLE "tables" ADD COLUMN IF NOT EXISTS "menu" VARCHAR(255);`
  );

  const { isValid, totalPercent } = validateTemplatePercentTotal(
    BUDGET_CATEGORY_TEMPLATES
  );
  if (!isValid) {
    throw new Error(
      `Tổng tỷ lệ suggested_percent phải bằng 100%, hiện tại là ${totalPercent}%`
    );
  }

  const canonicalBudgetNames = BUDGET_CATEGORY_TEMPLATES.map((item) => item.name);
  await prismaClient.$transaction(async (tx) => {
    await tx.budget_category_templates.deleteMany({
      where: { name: { notIn: canonicalBudgetNames } },
    });
    for (const item of BUDGET_CATEGORY_TEMPLATES) {
      await tx.budget_category_templates.upsert({
        where: { name: item.name },
        update: { suggested_percent: item.suggested_percent },
        create: {
          name: item.name,
          suggested_percent: item.suggested_percent,
        },
      });
    }
  });

  const serviceCategoryMap = new Map();
  for (const cat of DEFAULT_SERVICE_CATEGORIES) {
    const row = await prismaClient.service_categories.upsert({
      where: { name: cat.name },
      update: { icon: cat.icon },
      create: { name: cat.name, icon: cat.icon },
    });
    serviceCategoryMap.set(row.name, row);
  }

  const existingTaskTemplates = await prismaClient.task_templates.findMany({
    include: { task_template_items: true },
  });
  const existingMilestones = new Set(
    existingTaskTemplates.map((t) => t.milestone)
  );
  for (const tpl of DEFAULT_TASK_TEMPLATES) {
    if (existingMilestones.has(tpl.milestone)) continue;
    await prismaClient.task_templates.create({
      data: {
        name: tpl.name,
        milestone: tpl.milestone,
        task_template_items: {
          create: tpl.items.map((item) => ({
            title: item.title,
            offset_days: item.offset_days,
            category: item.category,
          })),
        },
      },
    });
  }

  const invitationTemplateMap = new Map();
  for (const tpl of INVITATION_TEMPLATE_SEEDS) {
    let row = await prismaClient.invitation_templates.findFirst({
      where: { name: tpl.name },
    });
    if (row) {
      row = await prismaClient.invitation_templates.update({
        where: { id: row.id },
        data: {
          preview_url: tpl.preview_url,
          layout_config: tpl.layout_config,
          is_active: true,
        },
      });
    } else {
      row = await prismaClient.invitation_templates.create({
        data: {
          name: tpl.name,
          preview_url: tpl.preview_url,
          layout_config: tpl.layout_config,
          is_active: true,
        },
      });
    }
    invitationTemplateMap.set(tpl.layout_config.code, row);
  }

  if (adminUserId) {
    const defaultSettings = [
      { key: "ai_chatbot_enabled", value: "true" },
      { key: "ai_monthly_budget_vnd", value: "600000" },
      { key: "llm_daily_token_limit", value: "250000" },
      { key: "maintenance_mode", value: "false" },
    ];
    for (const setting of defaultSettings) {
      await prismaClient.system_settings.upsert({
        where: { key: setting.key },
        create: {
          key: setting.key,
          value: setting.value,
          updated_by: adminUserId,
        },
        update: {},
      });
    }

    const promptSeeds = [
      { mode: "owner", version: 1, content: WEDDING_PLANNER_SYSTEM_PROMPT },
      {
        mode: "guest",
        version: 1,
        content: COMPACT_GUEST_CONCIERGE_SYSTEM_PROMPT,
      },
    ];
    for (const prompt of promptSeeds) {
      await prismaClient.chatbot_prompts.upsert({
        where: {
          mode_version: { mode: prompt.mode, version: prompt.version },
        },
        create: {
          created_by: adminUserId,
          mode: prompt.mode,
          version: prompt.version,
          content: prompt.content,
          is_active: true,
        },
        update: {},
      });
    }

    await ensureKnowledgeTableReady(adminUserId);
  }

  return { serviceCategoryMap, invitationTemplateMap };
}

export async function seedDemoDataset(prismaClient) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const userMap = new Map();
  for (const u of DEMO_USERS) {
    const user = await prismaClient.user.upsert({
      where: { email: u.email },
      update: {
        full_name: u.full_name,
        role: u.role,
        is_active: true,
      },
      create: {
        email: u.email,
        password_hash: passwordHash,
        full_name: u.full_name,
        role: u.role,
        is_active: true,
      },
    });
    userMap.set(u.key, user);
  }

  const adminUser = userMap.get("admin");
  const { serviceCategoryMap, invitationTemplateMap } = await seedMasterData(
    prismaClient,
    adminUser.id
  );

  const seededWeddings = [];
  let totalGuestsSeeded = 0;
  let totalTablesSeeded = 0;
  let totalExpensesSeeded = 0;
  let totalVendorsSeeded = 0;
  let totalTasksSeeded = 0;
  let totalPhotosSeeded = 0;
  let totalGiftsSeeded = 0;

  for (let wIdx = 0; wIdx < DEMO_WEDDINGS.length; wIdx += 1) {
    const spec = DEMO_WEDDINGS[wIdx];
    const owner = userMap.get(spec.ownerKey);

    const wedding = await prismaClient.weddings.upsert({
      where: { slug: spec.slug },
      update: {
        owner_id: owner.id,
        title: spec.title,
        groom_name: spec.groom_name,
        bride_name: spec.bride_name,
        wedding_date: spec.wedding_date,
        venue_name: spec.venue_name,
        venue_address: spec.venue_address,
        total_budget: spec.total_budget,
        status: spec.status,
      },
      create: {
        owner_id: owner.id,
        slug: spec.slug,
        title: spec.title,
        groom_name: spec.groom_name,
        bride_name: spec.bride_name,
        wedding_date: spec.wedding_date,
        venue_name: spec.venue_name,
        venue_address: spec.venue_address,
        total_budget: spec.total_budget,
        status: spec.status,
      },
    });

    await prismaClient.$transaction([
      prismaClient.seat_assignments.deleteMany({
        where: { tables: { wedding_id: wedding.id } },
      }),
      prismaClient.rsvp_responses.deleteMany({
        where: { guests: { wedding_id: wedding.id } },
      }),
      prismaClient.photo_reports.deleteMany({
        where: { photos: { albums: { wedding_id: wedding.id } } },
      }),
      prismaClient.photos.deleteMany({
        where: { albums: { wedding_id: wedding.id } },
      }),
      prismaClient.albums.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.gifts.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.gift_accounts.deleteMany({
        where: { wedding_id: wedding.id },
      }),
      prismaClient.expenses.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.budget_categories.deleteMany({
        where: { wedding_id: wedding.id },
      }),
      prismaClient.tasks.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.vendors.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.tables.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.guests.deleteMany({ where: { wedding_id: wedding.id } }),
      prismaClient.guest_groups.deleteMany({
        where: { wedding_id: wedding.id },
      }),
      prismaClient.wedding_faqs.deleteMany({
        where: { wedding_id: wedding.id },
      }),
      prismaClient.wedding_members.deleteMany({
        where: { wedding_id: wedding.id },
      }),
    ]);

    for (const collab of spec.collaborators) {
      const collabUser = userMap.get(collab.userKey);
      if (!collabUser) continue;
      await prismaClient.wedding_members.create({
        data: {
          wedding_id: wedding.id,
          user_id: collabUser.id,
          member_role: collab.member_role,
        },
      });
    }

    const groupMap = new Map();
    for (const g of spec.groups) {
      const createdGroup = await prismaClient.guest_groups.create({
        data: {
          wedding_id: wedding.id,
          name: g.name,
          side: g.side,
        },
      });
      groupMap.set(g.name, createdGroup);
    }

    const createdGuests = [];
    for (let i = 0; i < spec.guests.length; i += 1) {
      const g = spec.guests[i];
      const groupRow = groupMap.get(g.group);
      const respondedAt =
        g.rsvp_status === "pending" ? null : relativeDate(-10 + (i % 9));
      const guest = await prismaClient.guests.create({
        data: {
          wedding_id: wedding.id,
          group_id: groupRow?.id || null,
          full_name: g.full_name,
          phone: g.phone,
          email: g.email,
          max_companions: g.max_companions,
          invite_token: makeInviteToken(spec.slug, i + 1),
          rsvp_status: g.rsvp_status,
          attending_count: g.attending_count,
          dietary_note: g.dietary_note,
          wish_message: g.wish_message,
          responded_at: respondedAt,
        },
      });
      createdGuests.push({ ...guest, groupName: g.group });
      totalGuestsSeeded += 1;

      if (g.rsvp_status !== "pending") {
        await prismaClient.rsvp_responses.create({
          data: {
            guest_id: guest.id,
            status: g.rsvp_status,
            attending_count: g.attending_count,
            note:
              [g.dietary_note, g.wish_message].filter(Boolean).join(" — ") ||
              null,
            responded_at: respondedAt,
          },
        });
      }
    }

    const tableStates = [];
    for (const t of spec.tables) {
      const table = await prismaClient.tables.create({
        data: {
          wedding_id: wedding.id,
          name: t.name,
          capacity: t.capacity,
          shape: t.shape,
          menu: t.menu,
          pos_x: t.pos_x,
          pos_y: t.pos_y,
        },
      });
      tableStates.push({
        ...table,
        targetGroup: t.targetGroup,
        remaining: t.capacity,
      });
      totalTablesSeeded += 1;
    }

    for (const guest of createdGuests) {
      if (guest.rsvp_status !== "accepted") continue;
      const seatsNeeded = Math.max(1, guest.attending_count || 1);
      let targetTable = tableStates.find(
        (t) => t.targetGroup === guest.groupName && t.remaining >= seatsNeeded
      );
      if (!targetTable) {
        targetTable = tableStates.find((t) => t.remaining >= seatsNeeded);
      }
      if (!targetTable) continue;
      await prismaClient.seat_assignments.create({
        data: {
          table_id: targetTable.id,
          guest_id: guest.id,
          seat_count: seatsNeeded,
        },
      });
      targetTable.remaining -= seatsNeeded;
    }

    const allocations = allocateBudgetByTemplates(
      spec.total_budget,
      BUDGET_CATEGORY_TEMPLATES
    );
    const categoryMap = new Map();
    for (const alloc of allocations) {
      const cat = await prismaClient.budget_categories.create({
        data: {
          wedding_id: wedding.id,
          name: alloc.name,
          planned_amount: alloc.planned_amount,
        },
      });
      categoryMap.set(cat.name, cat);
    }

    const vendorMap = new Map();
    for (const v of spec.vendors) {
      const svcCat = serviceCategoryMap.get(v.category);
      const vendor = await prismaClient.vendors.create({
        data: {
          wedding_id: wedding.id,
          service_category_id: svcCat?.id || null,
          name: v.name,
          phone: v.phone,
          email: v.email,
          address: v.address,
          note: encodeVendorNote(v.note, v.contract),
          status: v.status,
        },
      });
      vendorMap.set(vendor.name, vendor);
      totalVendorsSeeded += 1;
    }

    for (const exp of spec.expenses) {
      const cat = categoryMap.get(exp.category);
      if (!cat) continue;
      const vendor = exp.vendor ? vendorMap.get(exp.vendor) : null;
      await prismaClient.expenses.create({
        data: {
          wedding_id: wedding.id,
          category_id: cat.id,
          vendor_id: vendor?.id || null,
          title: exp.title,
          estimated_amount: exp.estimated_amount,
          actual_amount: exp.actual_amount,
          paid_amount: exp.paid_amount,
          due_date: exp.due_date,
          payment_status: exp.payment_status,
        },
      });
      totalExpensesSeeded += 1;
    }

    const organizerUser = userMap.get("organizer");
    const taskLimit = wIdx === 0 ? 17 : wIdx === 1 ? 12 : 10;
    const weddingDateMs = wedding.wedding_date.getTime();
    let taskCounter = 0;
    for (const tpl of DEFAULT_TASK_TEMPLATES) {
      for (const item of tpl.items) {
        if (taskCounter >= taskLimit) break;
        const status =
          taskCounter < Math.floor(taskLimit * 0.45)
            ? "done"
            : taskCounter < Math.floor(taskLimit * 0.7)
              ? "doing"
              : "todo";
        const assigneeId =
          spec.collaborators.length > 0 && taskCounter % 3 === 1
            ? organizerUser.id
            : owner.id;
        await prismaClient.tasks.create({
          data: {
            wedding_id: wedding.id,
            assignee_id: assigneeId,
            title: item.title,
            description: `Hạng mục ${tpl.name} — ${spec.title}`,
            due_date: new Date(weddingDateMs + item.offset_days * MS_PER_DAY),
            priority:
              tpl.milestone === "1w" || tpl.milestone === "wedding_day"
                ? "high"
                : "medium",
            status,
            category: item.category,
          },
        });
        taskCounter += 1;
        totalTasksSeeded += 1;
      }
      if (taskCounter >= taskLimit) break;
    }

    for (const albSpec of spec.albums) {
      const album = await prismaClient.albums.create({
        data: {
          wedding_id: wedding.id,
          title: albSpec.title,
        },
      });
      for (const ph of albSpec.photos) {
        const uploader =
          ph.guestIndex !== undefined ? createdGuests[ph.guestIndex] : null;
        const photo = await prismaClient.photos.create({
          data: {
            album_id: album.id,
            uploaded_by_guest_id: uploader?.id || null,
            url: ph.url,
            caption: ph.caption,
            is_approved: ph.is_approved,
          },
        });
        totalPhotosSeeded += 1;

        if (ph.report) {
          await prismaClient.photo_reports.create({
            data: {
              photo_id: photo.id,
              reporter_name: ph.report.reporter_name,
              reason: ph.report.reason,
              status: "open",
            },
          });
        }
      }
    }

    for (const acc of spec.giftAccounts) {
      await prismaClient.gift_accounts.create({
        data: {
          wedding_id: wedding.id,
          bank_code: acc.bank_code,
          account_number: acc.account_number,
          account_name: acc.account_name,
          qr_image: buildVietQrUrl(acc.bank_code, acc.account_number),
          is_enabled: acc.is_enabled,
        },
      });
    }

    for (const gift of spec.gifts) {
      const guestRef =
        gift.guestIndex !== undefined ? createdGuests[gift.guestIndex] : null;
      await prismaClient.gifts.create({
        data: {
          wedding_id: wedding.id,
          guest_id: guestRef?.id || null,
          giver_name: gift.giver_name,
          amount: gift.amount,
          message: gift.message,
          status: gift.status,
        },
      });
      totalGiftsSeeded += 1;
    }

    for (const faq of spec.faqs) {
      await prismaClient.wedding_faqs.create({
        data: {
          wedding_id: wedding.id,
          question: faq.question,
          answer: faq.answer,
        },
      });
    }

    const templateRow =
      invitationTemplateMap.get(spec.templateCode) ||
      Array.from(invitationTemplateMap.values())[0];

    await prismaClient.invitations.upsert({
      where: { wedding_id: wedding.id },
      update: {
        template_id: templateRow.id,
        cover_image: templateRow.preview_url,
        is_published: true,
        content: {
          templateCode: spec.templateCode,
          headline: `Trân trọng kính mời dự tiệc cưới ${spec.groom_name} & ${spec.bride_name}`,
          weddingDate: dateIso(spec.wedding_date),
          venueName: spec.venue_name,
          venueAddress: spec.venue_address,
        },
      },
      create: {
        wedding_id: wedding.id,
        template_id: templateRow.id,
        cover_image: templateRow.preview_url,
        is_published: true,
        content: {
          templateCode: spec.templateCode,
          headline: `Trân trọng kính mời dự tiệc cưới ${spec.groom_name} & ${spec.bride_name}`,
          weddingDate: dateIso(spec.wedding_date),
          venueName: spec.venue_name,
          venueAddress: spec.venue_address,
        },
      },
    });

    const rsvpAnswers = createdGuests
      .filter((g) => g.rsvp_status !== "pending")
      .slice(0, 8)
      .map((g, idx) => ({
        id: `demo-ans-${wIdx + 1}-${idx + 1}`,
        guestId: g.id,
        guest: g.full_name,
        status:
          g.rsvp_status === "accepted"
            ? "Vui vẻ nhận lời"
            : "Tiếc quá không dự được",
        attending: g.rsvp_status === "accepted",
        companions: Math.max(0, (g.attending_count || 1) - 1),
        meal: g.dietary_note || "Bàn mặn truyền thống",
        allergy: "Không",
        tableGroup: g.groupName,
        note: g.wish_message || "",
        time: "02/01/2027 09:00",
      }));

    await prismaClient.wedding_feature_configs.upsert({
      where: { wedding_id: wedding.id },
      update: {
        website_config: {
          ...DEFAULT_FEATURE_DATA.website_config,
          isPublished: true,
          dressCode: "Pastel / Be / Xanh Navy thanh lịch",
          schedule: spec.schedule,
          coupleStory: `Hành trình yêu thương của ${spec.groom_name} & ${spec.bride_name} hướng tới ngày chung đôi tại ${spec.venue_name}.`,
        },
        collect_contacts: {
          ...DEFAULT_FEATURE_DATA.collect_contacts,
          isActive: true,
        },
        rsvp_config: {
          ...DEFAULT_FEATURE_DATA.rsvp_config,
          isRsvpOpen: true,
          allowPlusOne: true,
          answers: rsvpAnswers,
        },
        travel_config: {
          ...DEFAULT_FEATURE_DATA.travel_config,
          hotels: [
            {
              name: "Sofitel Saigon Plaza",
              distance: "5 phút di chuyển",
              priceRange: "2.800.000 VNĐ/đêm",
              note: "Hỗ trợ ưu đãi khách mời EverWedding",
            },
          ],
        },
        stationery_config: {
          ...DEFAULT_FEATURE_DATA.stationery_config,
          selectedCardId: spec.templateCode,
          isPublished: true,
          customCard: {
            templateId: spec.templateCode,
            groomName: spec.groom_name,
            brideName: spec.bride_name,
            weddingDate: dateIso(spec.wedding_date),
            venueName: spec.venue_name,
            venueAddress: spec.venue_address,
          },
        },
        registry_config: {
          gifts: spec.gifts.slice(0, 4).map((g, idx) => ({
            id: `reg-${wIdx + 1}-${idx + 1}`,
            giver: g.giver_name,
            message: g.message,
          })),
        },
      },
      create: {
        wedding_id: wedding.id,
        website_config: {
          ...DEFAULT_FEATURE_DATA.website_config,
          isPublished: true,
          dressCode: "Pastel / Be / Xanh Navy thanh lịch",
          schedule: spec.schedule,
          coupleStory: `Hành trình yêu thương của ${spec.groom_name} & ${spec.bride_name} hướng tới ngày chung đôi tại ${spec.venue_name}.`,
        },
        collect_contacts: DEFAULT_FEATURE_DATA.collect_contacts,
        rsvp_config: {
          ...DEFAULT_FEATURE_DATA.rsvp_config,
          isRsvpOpen: true,
          allowPlusOne: true,
          answers: rsvpAnswers,
        },
        messaging_config: DEFAULT_FEATURE_DATA.messaging_config,
        travel_config: {
          ...DEFAULT_FEATURE_DATA.travel_config,
          hotels: [
            {
              name: "Sofitel Saigon Plaza",
              distance: "5 phút di chuyển",
              priceRange: "2.800.000 VNĐ/đêm",
              note: "Hỗ trợ ưu đãi khách mời EverWedding",
            },
          ],
        },
        stationery_config: {
          ...DEFAULT_FEATURE_DATA.stationery_config,
          selectedCardId: spec.templateCode,
          isPublished: true,
          customCard: {
            templateId: spec.templateCode,
            groomName: spec.groom_name,
            brideName: spec.bride_name,
            weddingDate: dateIso(spec.wedding_date),
            venueName: spec.venue_name,
            venueAddress: spec.venue_address,
          },
        },
        registry_config: {
          gifts: spec.gifts.slice(0, 4).map((g, idx) => ({
            id: `reg-${wIdx + 1}-${idx + 1}`,
            giver: g.giver_name,
            message: g.message,
          })),
        },
      },
    });

    seededWeddings.push({
      id: wedding.id,
      slug: wedding.slug,
      title: wedding.title,
      ownerEmail: owner.email,
      guests: createdGuests.length,
    });
  }

  const subSeeds = [
    {
      userKey: "couple1",
      weddingId: seededWeddings[0].id,
      plan_id: "vip",
      cycle_id: "lifetime",
      expires_at: null,
    },
    {
      userKey: "couple2",
      weddingId: seededWeddings[1].id,
      plan_id: "pro",
      cycle_id: "event",
      expires_at: relativeDate(180),
    },
    {
      userKey: "couple3",
      weddingId: seededWeddings[2].id,
      plan_id: "free",
      cycle_id: "event",
      expires_at: null,
    },
  ];
  for (const s of subSeeds) {
    const user = userMap.get(s.userKey);
    await prismaClient.subscriptions.upsert({
      where: { user_id: user.id },
      update: {
        wedding_id: s.weddingId,
        plan_id: s.plan_id,
        cycle_id: s.cycle_id,
        status: "active",
        expires_at: s.expires_at,
      },
      create: {
        user_id: user.id,
        wedding_id: s.weddingId,
        plan_id: s.plan_id,
        cycle_id: s.cycle_id,
        status: "active",
        expires_at: s.expires_at,
      },
    });
  }

  const orderSeeds = [
    {
      order_code: "EW-DEMO01",
      userKey: "couple1",
      weddingId: seededWeddings[0].id,
      plan_id: "vip",
      cycle_id: "lifetime",
      promo_code: "MUACUOI25",
      discount_percent: 25,
      original_amount: 1449000,
      final_amount: 1087000,
      transfer_note: "EVERWEDDING VIP DEMO01",
      status: "paid",
      paid_at: relativeDate(-12),
    },
    {
      order_code: "EW-DEMO02",
      userKey: "couple2",
      weddingId: seededWeddings[1].id,
      plan_id: "pro",
      cycle_id: "event",
      promo_code: "EVERWED10",
      discount_percent: 10,
      original_amount: 499000,
      final_amount: 449000,
      transfer_note: "EVERWEDDING PRO DEMO02",
      status: "paid",
      paid_at: relativeDate(-7),
    },
    {
      order_code: "EW-DEMO03",
      userKey: "couple3",
      weddingId: seededWeddings[2].id,
      plan_id: "pro",
      cycle_id: "event",
      promo_code: "MUACUOI25",
      discount_percent: 25,
      original_amount: 499000,
      final_amount: 374000,
      transfer_note: "EVERWEDDING PRO DEMO03",
      status: "pending",
      paid_at: null,
    },
    {
      order_code: "EW-DEMO04",
      userKey: "organizer",
      weddingId: seededWeddings[0].id,
      plan_id: "vip",
      cycle_id: "event",
      promo_code: null,
      discount_percent: 0,
      original_amount: 999000,
      final_amount: 999000,
      transfer_note: "EVERWEDDING VIP DEMO04",
      status: "pending",
      paid_at: null,
    },
  ];
  for (const ord of orderSeeds) {
    const user = userMap.get(ord.userKey);
    await prismaClient.subscription_orders.upsert({
      where: { order_code: ord.order_code },
      update: {
        user_id: user.id,
        wedding_id: ord.weddingId,
        plan_id: ord.plan_id,
        cycle_id: ord.cycle_id,
        promo_code: ord.promo_code,
        discount_percent: ord.discount_percent,
        original_amount: ord.original_amount,
        final_amount: ord.final_amount,
        transfer_note: ord.transfer_note,
        status: ord.status,
        paid_at: ord.paid_at,
      },
      create: {
        order_code: ord.order_code,
        user_id: user.id,
        wedding_id: ord.weddingId,
        plan_id: ord.plan_id,
        cycle_id: ord.cycle_id,
        promo_code: ord.promo_code,
        discount_percent: ord.discount_percent,
        original_amount: ord.original_amount,
        final_amount: ord.final_amount,
        payment_method: "vietqr",
        transfer_note: ord.transfer_note,
        status: ord.status,
        paid_at: ord.paid_at,
      },
    });
  }

  const existingSeedAudit = await prismaClient.audit_logs.findFirst({
    where: { action: "SEED_DEMO_V1" },
  });
  if (!existingSeedAudit) {
    await prismaClient.audit_logs.createMany({
      data: [
        {
          actor_id: adminUser.id,
          action: "SEED_DEMO_V1",
          entity_type: "system",
          new_value: {
            version: "1.0.0",
            weddings: seededWeddings.length,
            guests: totalGuestsSeeded,
            seededAt: new Date().toISOString(),
          },
        },
        {
          actor_id: userMap.get("couple1").id,
          action: "USER_FEEDBACK",
          entity_type: "feedback",
          new_value: {
            category: "Trải nghiệm giao diện",
            message:
              "[Đánh giá: 5/5 ★] Kho 5 mẫu thiệp 3D và sơ đồ bàn tiệc trực quan, dễ sử dụng trên điện thoại!",
            status: "open",
          },
        },
        {
          actor_id: userMap.get("couple2").id,
          action: "USER_FEEDBACK",
          entity_type: "feedback",
          new_value: {
            category: "Góp ý tính năng mới",
            message:
              "[Đánh giá: 5/5 ★] Tính năng cảnh báo ngân sách 85%/100% và xuất Excel Dashboard rất hữu ích cho gia đình hai họ.",
            status: "open",
          },
        },
      ],
    });
  }

  return {
    version: "1.0.0",
    demoPassword: DEMO_PASSWORD,
    users: DEMO_USERS.map((u) => ({
      email: u.email,
      role: u.role,
      full_name: u.full_name,
    })),
    weddings: seededWeddings,
    totals: {
      demoUsers: DEMO_USERS.length,
      demoWeddings: seededWeddings.length,
      demoGuests: totalGuestsSeeded,
      demoTables: totalTablesSeeded,
      demoExpenses: totalExpensesSeeded,
      demoVendors: totalVendorsSeeded,
      demoTasks: totalTasksSeeded,
      demoPhotos: totalPhotosSeeded,
      demoGifts: totalGiftsSeeded,
    },
  };
}

async function runCliSeedDemo() {
  const prisma = new PrismaClient();
  try {
    console.log("[EW-100] Khởi chạy Seed Master Data & Demo Dataset v1.0...");
    const summary = await seedDemoDataset(prisma);
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  runCliSeedDemo().catch((err) => {
    console.error("[EW-100] Lỗi khi seed dữ liệu mẫu v1.0:", err);
    process.exitCode = 1;
  });
}
