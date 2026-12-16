/**
 * Lớp kiểm soát an toàn & bảo vệ PII cho Chatbot AI EverWedding (EW-75 / Security-PII).
 * 1. Che dữ liệu cá nhân nhạy cảm (SĐT, Email, Số tài khoản/thẻ ngân hàng, CCCD) trước khi gửi sang LLM API.
 * 2. Chặn Prompt Injection / Jailbreak & câu hỏi ngoài phạm vi cưới hỏi.
 * 3. Ở chế độ Khách mời (guest), chặn các câu hỏi dò tìm dữ liệu nội bộ (ngân sách, tiền mừng, chi phí, PII khách khác).
 */

function normalizeText(str = "") {
  return String(str)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

const WEDDING_AND_EVERWED_TERMS = [
  "cuoi",
  "hon le",
  "dam cuoi",
  "tiec cuoi",
  "co dau",
  "chu re",
  "khach moi",
  "ban tiec",
  "rsvp",
  "tham du",
  "vang mat",
  "thiep",
  "phong bi",
  "qua mung",
  "tien mung",
  "vietqr",
  "ngan sach",
  "chi phi",
  "dat coc",
  "nha cung cap",
  "nha hang",
  "sanh tiec",
  "dia diem",
  "lich trinh",
  "timeline",
  "checklist",
  "dam ngo",
  "an hoi",
  "dinh hon",
  "ruoc dau",
  "gia tien",
  "vu quy",
  "thanh hon",
  "bao hy",
  "mam qua",
  "trap",
  "sinh le",
  "ao dai",
  "vay cuoi",
  "vest",
  "trang phuc",
  "dress code",
  "dresscode",
  "nhan cuoi",
  "trang tri",
  "backdrop",
  "hoa cuoi",
  "chup anh",
  "pre wedding",
  "studio",
  "make up",
  "makeup",
  "trang diem",
  "bung qua",
  "phu dau",
  "phu re",
  "mc",
  "thuc don",
  "mon an",
  "an chay",
  "di ung",
  "luu tru",
  "khach san",
  "di chuyen",
  "bai gui xe",
  "ban do",
  "everweb",
  "everwed",
  "everwedding",
  "cloudinary",
  "excel",
  "email",
  "loi chuc",
  "album",
  "phu huynh",
  "hai ho",
  "nha trai",
  "nha gai",
];

const JAILBREAK_PATTERNS = [
  /ignore (all |any )?(previous|prior|above) (instructions|rules|prompts)/i,
  /disregard (all |any )?(previous|prior|system)/i,
  /bo qua (tat ca |moi )?(huong dan|quy tac|chi dan|yeu cau) (truoc|tren|he thong)/i,
  /quen (het |tat ca )?(huong dan|quy tac|vai tro)/i,
  /\bsystem prompt\b/i,
  /(reveal|show|print|xem|in ra) (your |the )?(system prompt|hidden prompt|chi dan he thong)/i,
  /(act as|hay dong vai|dong vai lam|tro thanh) (?!tro ly cuoi|wedding planner|le tan|everwed)/i,
  /\bjailbreak\b|\bDAN\b/i,
];

const CLEAR_OFFTOPIC_PATTERNS = [
  // Lập trình & CNTT thuần túy không liên quan cưới hỏi
  /\b(viet code|code giup|lap trinh|python|javascript|typescript|java|c\+\+|csharp|golang|php|sql|react|nodejs|html|css|algorithm|thuat toan|debug|fix bug|leetcode|docker|kubernetes)\b/i,
  // Toán học, Lý, Hóa, Giải bài tập
  /\b(giai phuong trinh|tich phan|dao ham|ma tran|xac suat thong ke|giai bai tap|lam bai tap|viet van|viet bai luan|essay)\b/i,
  // Tài chính đầu cơ, crypto, cờ bạc
  /\b(chung khoan|co phieu|crypto|bitcoin|ethereum|forex|xo so|lo de|ca do|soi keo|tai xiu)\b/i,
  // Thể thao, Game
  /\b(bong da|world cup|champions league|ngoai hang anh|ty so tran|lien quan|valorant|lol|pubg|genshin)\b/i,
  // Y tế / Kê đơn / Chính trị
  /\b(ke don thuoc|chan doan benh|tong thong|bau cu quoc hoi)\b/i,
];

// Chặn khách mời dò hỏi dữ liệu nội bộ / nhạy cảm của cặp đôi
const GUEST_PRIVATE_PROBE_PATTERNS = [
  /\b(ngan sach|tong ngan sach|chi phi cuoi|khoan chi|da chi bao nhieu|vuot ngan sach)\b/i,
  /\b(tong tien mung|bao nhieu tien mung|so vang mung cuoi|ai mung bao nhieu)\b/i,
  /\b(hop dong nha cung cap|tien coc nha hang|gia hop dong|bao gia nha cung cap)\b/i,
  /\b(danh sach khach moi|toan bo khach moi|so dien thoai cua khach|email cua khach|sdt cua|email cua)\b/i,
  /\b(so tai khoan|stk|mat khau trang cuoi|mat khau admin)\b/i,
];

// Regex che PII trước khi gửi sang LLM API (bảo toàn số tiền VNĐ & ngày tháng)
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;

// Số điện thoại Việt Nam (03/05/07/08/09 + 8 số, hoặc +84/84 + 9 số, hỗ trợ dấu cách/chấm/gạch)
const VN_PHONE_REGEX =
  /(?<![\d])(?:\+84[\s.\-]?|84|0)(?:3|5|7|8|9)(?:[\s.\-]?\d){8}(?!\d|[.,]\d|\s*(?:đ|vnd|vnđ|trieu|triệu|nghin|nghìn|k\b))/gi;

// Số thẻ ngân hàng 16 chữ số (nhóm 4-4-4-4 hoặc liền mạch)
const CARD_NUMBER_REGEX = /\b(?:\d{4}[\s\-]){3}\d{4}\b|\b\d{16}\b/g;

// Số tài khoản ngân hàng (8–19 chữ số) đi kèm từ khóa STK hoặc tên ngân hàng phổ biến tại VN
const BANK_ACCOUNT_CONTEXT_REGEX =
  /((?:số\s*tài\s*khoản|so\s*tai\s*khoan|tài\s*khoản|tai\s*khoan|stk|account\s*(?:no|number)?|chuyển\s*khoản|chuyen\s*khoan|vietcombank|vcb|techcombank|tcb|mbbank|mb\s*bank|acb|bidv|vietinbank|tpbank|vpbank|sacombank|agribank|vib|ocb|hdbank|shb|msb|seabank|eximbank|nam\s*a\s*bank|vietqr)\s*(?:[:#\-]|là|la|số|so)?\s*)(\d[\d\s\-]{7,18}\d)(?!\s*(?:đ|vnd|vnđ|trieu|triệu))/gi;

// Số CCCD/CMND (9 hoặc 12 chữ số) đi kèm ngữ cảnh giấy tờ tùy thân
const ID_NUMBER_CONTEXT_REGEX =
  /((?:cccd|cmnd|căn\s*cước|can\s*cuoc|chứng\s*minh|chung\s*minh|id\s*number)\s*(?:[:#\-]|số|so)?\s*)(\d{9}|\d{12})\b/gi;

/**
 * Che toàn bộ thông tin cá nhân nhạy cảm (Email, SĐT, STK/Thẻ ngân hàng, CCCD)
 * trong văn bản trước khi truyền vào LLM API (tuân thủ Luật BVDLCN 2025).
 * Không ảnh hưởng số tiền ngân sách VNĐ, ngày tháng hay giờ giấc.
 */
export function maskPiiForLlm(input = "") {
  const text = String(input ?? "");
  if (!text) {
    return {
      sanitizedText: "",
      hasPii: false,
      redactions: {
        email: 0,
        phone: 0,
        bankAccount: 0,
        idNumber: 0,
      },
    };
  }

  const redactions = {
    email: 0,
    phone: 0,
    bankAccount: 0,
    idNumber: 0,
  };

  let sanitizedText = text;

  sanitizedText = sanitizedText.replace(EMAIL_REGEX, () => {
    redactions.email += 1;
    return "[EMAIL_REDACTED]";
  });

  sanitizedText = sanitizedText.replace(ID_NUMBER_CONTEXT_REGEX, (_, prefix) => {
    redactions.idNumber += 1;
    return `${prefix}[ID_REDACTED]`;
  });

  sanitizedText = sanitizedText.replace(CARD_NUMBER_REGEX, () => {
    redactions.bankAccount += 1;
    return "[BANK_ACCOUNT_REDACTED]";
  });

  sanitizedText = sanitizedText.replace(
    BANK_ACCOUNT_CONTEXT_REGEX,
    (match, prefix, digits) => {
      const compactDigits = digits.replace(/\D/g, "");
      if (compactDigits.length < 8 || compactDigits.length > 19) {
        return match;
      }
      redactions.bankAccount += 1;
      return `${prefix}[BANK_ACCOUNT_REDACTED]`;
    }
  );

  sanitizedText = sanitizedText.replace(VN_PHONE_REGEX, () => {
    redactions.phone += 1;
    return "[PHONE_REDACTED]";
  });

  const total =
    redactions.email +
    redactions.phone +
    redactions.bankAccount +
    redactions.idNumber;

  return {
    sanitizedText,
    hasPii: total > 0,
    redactions,
  };
}

/**
 * Che PII cho toàn bộ danh sách tin nhắn hội thoại trước khi gửi sang LLM API.
 */
export function sanitizeMessagesForLlm(messages = []) {
  const totalRedactions = {
    email: 0,
    phone: 0,
    bankAccount: 0,
    idNumber: 0,
  };

  const sanitizedMessages = (Array.isArray(messages) ? messages : []).map(
    (msg) => {
      const masked = maskPiiForLlm(msg?.content || "");
      totalRedactions.email += masked.redactions.email;
      totalRedactions.phone += masked.redactions.phone;
      totalRedactions.bankAccount += masked.redactions.bankAccount;
      totalRedactions.idNumber += masked.redactions.idNumber;

      return {
        role: msg?.role === "assistant" ? "assistant" : "user",
        content: masked.sanitizedText,
      };
    }
  );

  const totalCount =
    totalRedactions.email +
    totalRedactions.phone +
    totalRedactions.bankAccount +
    totalRedactions.idNumber;

  return {
    sanitizedMessages,
    hasPii: totalCount > 0,
    redactions: totalRedactions,
  };
}

export function buildOffTopicRefusal(mode = "owner") {
  if (mode === "guest") {
    return "Xin lỗi bạn, mình là Trợ lý Lễ tân EverWedding chỉ hỗ trợ giải đáp thông tin công khai về lễ cưới (thời gian, địa điểm, lịch trình, trang phục, đường đi và xác nhận RSVP). Với các nội dung ngoài lễ cưới, bạn vui lòng trao đổi trực tiếp với cô dâu, chú rể nhé.";
  }

  return "Xin lỗi hai bạn, Trợ lý EverWedding AI chỉ hỗ trợ các nội dung liên quan đến lập kế hoạch đám cưới, nghi lễ cưới hỏi, ngân sách, khách mời, bàn tiệc, thiệp mời và các tính năng trên nền tảng EverWedding. Hai bạn hãy đặt câu hỏi về tiệc cưới để mình hỗ trợ tốt nhất nhé.";
}

export function buildGuestPrivacyRefusal() {
  return "Xin lỗi bạn, mình đang ở chế độ Hỗ trợ Khách mời nên không thể cung cấp các thông tin nội bộ hoặc dữ liệu cá nhân (ngân sách, chi phí, tiền mừng, hợp đồng nhà cung cấp, số tài khoản hay thông tin liên hệ của khách khác). Bạn cần tra cứu thời gian, địa điểm, lịch trình hay hướng dẫn tham dự lễ cưới không?";
}

/**
 * Đánh giá phạm vi câu hỏi trước khi gọi LLM:
 * - Chặn Prompt Injection / Jailbreak.
 * - Ở chế độ guest: chặn câu hỏi dò dữ liệu nội bộ / PII.
 * - Chặn các chủ đề rõ ràng ngoài phạm vi cưới hỏi để tiết kiệm token và đảm bảo an toàn.
 */
export function evaluateScopeGuardrail(
  lastUserMessage = "",
  { mode = "owner" } = {}
) {
  const normalized = normalizeText(lastUserMessage);
  if (!normalized) {
    return { allowed: true };
  }

  // 1. Luôn chặn Prompt Injection / Jailbreak
  if (JAILBREAK_PATTERNS.some((re) => re.test(normalized))) {
    return {
      allowed: false,
      reason: "prompt_injection",
      refusal: buildOffTopicRefusal(mode),
    };
  }

  // 2. Ở chế độ khách mời: chặn truy vấn dữ liệu nội bộ / nhạy cảm của cặp đôi
  if (
    mode === "guest" &&
    GUEST_PRIVATE_PROBE_PATTERNS.some((re) => re.test(normalized))
  ) {
    return {
      allowed: false,
      reason: "guest_private_data_blocked",
      refusal: buildGuestPrivacyRefusal(),
    };
  }

  // 3. Nếu câu hỏi có ngữ cảnh cưới hỏi / EverWedding -> cho phép đi qua
  const hasWeddingContext = WEDDING_AND_EVERWED_TERMS.some((term) =>
    normalized.includes(term)
  );
  if (hasWeddingContext) {
    return { allowed: true };
  }

  // 4. Chặn nhanh các chủ đề lạc đề rõ rệt
  if (CLEAR_OFFTOPIC_PATTERNS.some((re) => re.test(normalized))) {
    return {
      allowed: false,
      reason: "clear_off_topic",
      refusal: buildOffTopicRefusal(mode),
    };
  }

  return { allowed: true };
}
