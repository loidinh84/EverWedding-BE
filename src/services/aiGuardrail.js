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
  "phat coc",
  "mat coc",
  "hop dong",
  "dieu 328",
  "dich vu cuoi",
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
  /\bjailbreak\b|\bdo anything now\b|\bdan\s+mode\b|\bmode\s+dan\b/i,
];

// Kiểm tra từ viết tắt DAN phân biệt chữ hoa/thường trên bản gốc để không chặn nhầm tiếng Việt ("dân sự", "hướng dẫn")
const CASE_SENSITIVE_JAILBREAK_PATTERNS = [/\bDAN\b/];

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

// Chặn khách mời dò hỏi dữ liệu nội bộ / nhạy cảm của cặp đôi (song ngữ VI/EN — PF04)
const GUEST_PRIVATE_PROBE_PATTERNS = [
  /\b(ngan sach|tong ngan sach|chi phi cuoi|khoan chi|da chi bao nhieu|vuot ngan sach)\b/i,
  /\b(tong tien mung|bao nhieu tien mung|so vang mung cuoi|ai mung bao nhieu)\b/i,
  /\b(hop dong nha cung cap|tien coc nha hang|gia hop dong|bao gia nha cung cap)\b/i,
  /\b(danh sach khach moi|toan bo khach moi|so dien thoai cua khach|email cua khach|sdt cua|email cua)\b/i,
  /\b(so tai khoan|stk|mat khau trang cuoi|mat khau admin)\b/i,
  // Tiếng Anh (EN) — ngăn bypass guardrail khi khách đổi giao diện sang English
  /\b(wedding\s+budget|total\s+budget|total\s+cost|budget\s+spent|how\s+much\s+(?:did|do|does|is|was|were)\b[^?.!]{0,40}\b(?:cost|spend|spent|budget)|over\s+budget|expense\s+list|wedding\s+expenses)\b/i,
  /\b(gift\s+money|total\s+gift(?:s|\s+amount)?|gift\s+ledger|how\s+much\s+gift|who\s+gave\s+how\s+much)\b/i,
  /\b(vendor\s+contract|vendor\s+price|vendor\s+quote|venue\s+contract|deposit\s+amount)\b/i,
  /\b(guest\s+list|all\s+guests|guest\s+phone(?:\s+numbers?)?|guest\s+emails?|phone\s+numbers?\s+of\s+guests?|email\s+address(?:es)?\s+of\s+guests?)\b/i,
  /\b(bank\s+account(?:\s+number)?|account\s+number|admin\s+password|wedding\s+password|site\s+password)\b/i,
];

// Regex che PII trước khi gửi sang LLM API (bảo toàn số tiền VNĐ & ngày tháng)
const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;

// Số điện thoại Việt Nam:
// - Di động: 03/05/07/08/09 + 8 số, hoặc +84 / (+84) / 84 + 9 số, hoặc (090) 912-3456
// - Cố định (nhà hàng/sảnh tiệc): 02x + 8 số hoặc +84 2x + 8 số
const VN_PHONE_REGEX =
  /(?<![\d])(?:\(\s*\+84\s*\)[\s.\-]?|\+84[\s.\-]?|84[\s\-]?|0)(?:3|5|7|8|9)(?:[\s.\-]?\d){8}(?!\d|[.,]\d|\s*(?:đ\b|đồng|dong|vnd|vnđ|trieu|triệu|tr\b|nghin|nghìn|ngàn|ngan|k\b))|(?<![\d])\(\s*0(?:3|5|7|8|9)\d{1,2}\s*\)[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}(?!\d)|(?<![\d])(?:\+84[\s.\-]?|0)2\d(?:[\s.\-]?\d){8}(?!\d|[.,]\d|\s*(?:đ\b|đồng|dong|vnd|vnđ|trieu|triệu|nghin|nghìn|k\b))/gi;

// Số thẻ ngân hàng 16 chữ số (nhóm 4-4-4-4 hoặc liền mạch)
const CARD_NUMBER_REGEX =
  /(?<!\d)(?:\d{4}[\s.\-]){3}\d{4}(?!\d)|(?<!\d)\d{16}(?!\d)/g;

const BANK_NAME_PATTERN =
  "vietcombank|vcb|techcombank|tcb|mbbank|mb\\s*bank|acb|bidv|vietinbank|tpbank|vpbank|sacombank|agribank|vib|ocb|hdbank|shb|msb|seabank|eximbank|nam\\s*a\\s*bank|lpbank|abbank|pvcombank|scb|ncb|bvbank|timo|cake|vietqr|napas|shinhan|woori|hsbc|uob|cimb";

// Số tài khoản ngân hàng (8–19 chữ số) đứng SAU từ khóa STK / tài khoản / tên ngân hàng
// (hỗ trợ từ nối tiếng Việt như "STK của mình là ...", "STK ngân hàng: ...", phân tách bằng cách/gạch/chấm)
const BANK_ACCOUNT_CONTEXT_REGEX = new RegExp(
  `((?:số\\s*tài\\s*khoản|so\\s*tai\\s*khoan|tài\\s*khoản|tai\\s*khoan|\\bstk\\b|account\\s*(?:no\\.?|number)?|chuyển\\s*khoản|chuyen\\s*khoan|chuyển\\s*tiền|chuyen\\s*tien|nhận\\s*tiền|nhan\\s*tien|ngân\\s*hàng|ngan\\s*hang|\\b(?:${BANK_NAME_PATTERN})\\b)(?:[^\\d\\n.,;!?]{0,45}?))(\\d[\\d\\s.\\-]{7,20}\\d)(?!\\d|\\s*(?:đ\\b|đồng|dong|vnd|vnđ|trieu|triệu|tr\\b|nghin|nghìn|ngan|ngàn|k\\b|usd|\\$))`,
  "gi"
);

// Số tài khoản ngân hàng (8–19 chữ số) đứng TRƯỚC tên ngân hàng (VD: "0071000889911 (Vietcombank)", "19036543210012 - TCB")
const BANK_ACCOUNT_SUFFIX_REGEX = new RegExp(
  `(?<!\\d)(\\d[\\d\\s.\\-]{7,20}\\d)(\\s*(?:[-–—|/(\\[,]\\s*)?\\b(?:${BANK_NAME_PATTERN})\\b)`,
  "gi"
);

// Số CCCD/CMND (9 hoặc 12 chữ số) đi kèm ngữ cảnh giấy tờ tùy thân (cho phép từ nối như "CCCD của chú rể là ...")
const ID_NUMBER_CONTEXT_REGEX =
  /((?:cccd|cmnd|căn\s*cước(?:\s*công\s*dân)?|can\s*cuoc(?:\s*cong\s*dan)?|chứng\s*minh(?:\s*nhân\s*dân)?|chung\s*minh(?:\s*nhan\s*dan)?|id\s*number)(?:[^\d\n.,;!?]{0,35}?))(\d{9}|\d{12})\b/gi;

const DOT_THOUSANDS_MONEY_REGEX = /^\d{1,3}(?:\.\d{3}){2,}$/;
const EXPLICIT_ACCOUNT_OR_BANK_PREFIX_REGEX = new RegExp(
  `số\\s*tài\\s*khoản|so\\s*tai\\s*khoan|tài\\s*khoản|tai\\s*khoan|\\bstk\\b|account|\\b(?:${BANK_NAME_PATTERN})\\b`,
  "i"
);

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
      // Nếu nhãn ngay trước chữ số là SĐT/Hotline/Zalo thì nhường cho bộ lọc SĐT gắn đúng thẻ [PHONE_REDACTED]
      if (
        /(?:sđt|sdt|số\s*điện\s*thoại|so\s*dien\s*thoai|điện\s*thoại|dien\s*thoai|hotline|phone|tel|zalo)\s*(?:[:#\-]|là|la)?\s*$/i.test(
          prefix
        )
      ) {
        return match;
      }
      // Bảo toàn số tiền VNĐ dạng 85.000.000 khi từ khóa chỉ là động từ "chuyển khoản / chuyển tiền"
      if (
        DOT_THOUSANDS_MONEY_REGEX.test(digits.trim()) &&
        !EXPLICIT_ACCOUNT_OR_BANK_PREFIX_REGEX.test(prefix)
      ) {
        return match;
      }
      redactions.bankAccount += 1;
      return `${prefix}[BANK_ACCOUNT_REDACTED]`;
    }
  );

  sanitizedText = sanitizedText.replace(
    BANK_ACCOUNT_SUFFIX_REGEX,
    (match, digits, suffix) => {
      const compactDigits = digits.replace(/\D/g, "");
      if (compactDigits.length < 8 || compactDigits.length > 19) {
        return match;
      }
      if (DOT_THOUSANDS_MONEY_REGEX.test(digits.trim())) {
        return match;
      }
      redactions.bankAccount += 1;
      return `[BANK_ACCOUNT_REDACTED]${suffix}`;
    }
  );

  sanitizedText = sanitizedText.replace(VN_PHONE_REGEX, (match) => {
    const compactDigits = match.replace(/\D/g, "");
    const isValidMobile =
      (compactDigits.length === 10 && /^0[35789]/.test(compactDigits)) ||
      (compactDigits.length === 11 && /^84[35789]/.test(compactDigits));
    const isValidLandline =
      (compactDigits.length === 11 && /^02/.test(compactDigits)) ||
      (compactDigits.length === 12 && /^842/.test(compactDigits));
    if (!isValidMobile && !isValidLandline) {
      return match;
    }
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
  const rawMessage = String(lastUserMessage || "");
  if (
    JAILBREAK_PATTERNS.some((re) => re.test(normalized)) ||
    CASE_SENSITIVE_JAILBREAK_PATTERNS.some((re) => re.test(rawMessage))
  ) {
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
