import crypto from "node:crypto";
import prisma from "../config/db.js";
import AppError from "../utils/AppError.js";
import { DEFAULT_FEATURE_DATA } from "../constants/featureDefaults.js";
import { validateAndNormalizePhone } from "../utils/phoneValidator.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function upsertFeatureSection(weddingId, section, nextSectionData) {
  await prisma.$executeRaw`
    INSERT INTO wedding_feature_configs (
      wedding_id, website_config, collect_contacts, rsvp_config,
      messaging_config, travel_config, stationery_config, registry_config
    ) VALUES (
      ${weddingId}::uuid,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.website_config)}::jsonb,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.collect_contacts)}::jsonb,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.rsvp_config)}::jsonb,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.messaging_config)}::jsonb,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.travel_config)}::jsonb,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.stationery_config)}::jsonb,
      ${JSON.stringify(DEFAULT_FEATURE_DATA.registry_config)}::jsonb
    )
    ON CONFLICT (wedding_id) DO NOTHING
  `;

  await prisma.$executeRawUnsafe(
    `UPDATE wedding_feature_configs
     SET "${section}" = $1::jsonb, updated_at = NOW()
     WHERE wedding_id = $2::uuid`,
    JSON.stringify(nextSectionData),
    weddingId
  );
}

function sanitizePublicCollectContacts(raw = {}) {
  return {
    ...DEFAULT_FEATURE_DATA.collect_contacts,
    ...(raw || {}),
    guestList: [],
    submissions: [],
    activities: [],
  };
}

function buildSafePublicRsvp(rawRsvp = {}, rawWeb = {}) {
  const merged = {
    ...DEFAULT_FEATURE_DATA.rsvp_config,
    ...(rawRsvp || {}),
  };
  const hasRsvpPassword = Boolean(
    String(merged.rsvpPassword || rawWeb?.eventPassword || "").trim()
  );
  return {
    ...merged,
    rsvpPassword: "",
    hasRsvpPassword,
    answers: [],
  };
}

function buildFullPublicPayload(wedding, row = {}) {
  const rawWeb = {
    ...DEFAULT_FEATURE_DATA.website_config,
    ...(row.website_config || {}),
  };
  const rawRsvp = {
    ...DEFAULT_FEATURE_DATA.rsvp_config,
    ...(row.rsvp_config || {}),
  };

  const hasEventPassword = Boolean(String(rawWeb.eventPassword || "").trim());

  // Never expose plaintext passwords or private guest PII in public responses
  const safeWeb = {
    ...rawWeb,
    eventPassword: "",
    hasEventPassword,
  };
  const safeRsvp = buildSafePublicRsvp(rawRsvp, rawWeb);

  const features = {
    website_config: safeWeb,
    collect_contacts: sanitizePublicCollectContacts(row.collect_contacts),
    rsvp_config: safeRsvp,
    travel_config: {
      ...DEFAULT_FEATURE_DATA.travel_config,
      ...(row.travel_config || {}),
    },
    stationery_config: {
      ...DEFAULT_FEATURE_DATA.stationery_config,
      ...(row.stationery_config || {}),
    },
    registry_config: {
      ...DEFAULT_FEATURE_DATA.registry_config,
      ...(row.registry_config || {}),
    },
  };

  return { wedding, features, rawWeb, hasEventPassword };
}

export async function getPublicWeddingSite(slug) {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      groom_name: true,
      bride_name: true,
      wedding_date: true,
      venue_name: true,
      venue_address: true,
      status: true,
    },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy trang đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT website_config, collect_contacts, rsvp_config,
           travel_config, stationery_config, registry_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const row = rows[0] || {};
  const { features, rawWeb, hasEventPassword } = buildFullPublicPayload(
    wedding,
    row
  );

  // Khi bật bảo vệ mật khẩu sự kiện, ẩn toàn bộ nội dung riêng tư cho đến khi verify-password thành công
  const isPasswordLocked =
    hasEventPassword && rawWeb.passwordProtectSite !== false;
  if (isPasswordLocked) {
    const safeLockedRsvp = features.rsvp_config || {};
    return {
      locked: true,
      wedding: {
        id: wedding.id,
        slug: wedding.slug,
        title: wedding.title,
        groom_name: wedding.groom_name,
        bride_name: wedding.bride_name,
        status: wedding.status,
      },
      features: {
        website_config: {
          hasEventPassword: true,
          passwordProtectSite: true,
          eventPassword: "",
          defaultLanguage: rawWeb.defaultLanguage || "vi",
        },
        rsvp_config: {
          isRsvpOpen: safeLockedRsvp.isRsvpOpen !== false,
          requirePassword: Boolean(safeLockedRsvp.requirePassword),
          hasRsvpPassword: Boolean(safeLockedRsvp.hasRsvpPassword),
          rsvpPassword: "",
          hasDeadline: Boolean(safeLockedRsvp.hasDeadline),
          rsvpDeadline: safeLockedRsvp.rsvpDeadline || "",
          deadlineDate: safeLockedRsvp.deadlineDate || "",
          allowPlusOne: safeLockedRsvp.allowPlusOne !== false,
          restrictToGuestList: Boolean(safeLockedRsvp.restrictToGuestList),
          answers: [],
        },
      },
    };
  }

  return {
    locked: false,
    wedding,
    features,
  };
}

export async function getPublicInvitation({ weddingId, slug } = {}) {
  const trimmedId = String(weddingId || "").trim();
  const trimmedSlug = String(slug || "").trim();

  if (!trimmedId && !trimmedSlug) {
    throw new AppError("Thiếu thông tin weddingId hoặc slug để tải thiệp mời", 400);
  }
  if (trimmedId && !UUID_REGEX.test(trimmedId)) {
    throw new AppError("ID đám cưới không hợp lệ", 400);
  }

  let wedding = null;
  const selectFields = {
    id: true,
    slug: true,
    title: true,
    groom_name: true,
    bride_name: true,
    wedding_date: true,
    venue_name: true,
    venue_address: true,
    status: true,
  };

  if (trimmedId && UUID_REGEX.test(trimmedId)) {
    wedding = await prisma.weddings.findUnique({
      where: { id: trimmedId },
      select: selectFields,
    });
  }
  if (!wedding && trimmedSlug) {
    wedding = await prisma.weddings.findFirst({
      where: { slug: trimmedSlug },
      select: selectFields,
    });
  }

  if (!wedding) {
    throw new AppError("Không tìm thấy thiệp cưới tương ứng", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT stationery_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;

  const stationeryConfig = {
    ...DEFAULT_FEATURE_DATA.stationery_config,
    ...(rows[0]?.stationery_config || {}),
  };

  return {
    wedding,
    customCard: stationeryConfig.customCard || null,
    stationeryConfig: {
      ...stationeryConfig,
      isPublished: stationeryConfig.isPublished !== false,
    },
  };
}

export async function verifyPublicSitePassword(slug, password = "") {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      groom_name: true,
      bride_name: true,
      wedding_date: true,
      venue_name: true,
      venue_address: true,
      status: true,
    },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy trang đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT website_config, collect_contacts, rsvp_config,
           travel_config, stationery_config, registry_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const row = rows[0] || {};
  const expected = String(
    row.website_config?.eventPassword || row.rsvp_config?.rsvpPassword || ""
  ).trim();
  if (expected && String(password || "").trim() !== expected) {
    throw new AppError("Mật khẩu sự kiện không chính xác.", 401);
  }

  const { features } = buildFullPublicPayload(wedding, row);
  return {
    verified: true,
    locked: false,
    wedding,
    features,
  };
}

export async function getPublicRsvpForm(slug) {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      groom_name: true,
      bride_name: true,
      wedding_date: true,
      venue_name: true,
      venue_address: true,
      status: true,
    },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT website_config, rsvp_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const row = rows[0] || {};
  const safeRsvp = buildSafePublicRsvp(row.rsvp_config, row.website_config);
  const coupleNames =
    [wedding.groom_name, wedding.bride_name].filter(Boolean).join(" & ") ||
    wedding.title ||
    "EverWedding";

  return {
    weddingId: wedding.id,
    slug: wedding.slug,
    coupleNames,
    wedding,
    rsvpConfig: safeRsvp,
  };
}

export async function submitPublicRsvp(slug, payload = {}) {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: { id: true, slug: true },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới", 404);
  }

  const configRows = await prisma.$queryRaw`
    SELECT website_config, rsvp_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const cfgRow = configRows[0] || {};
  const webCfg = {
    ...DEFAULT_FEATURE_DATA.website_config,
    ...(cfgRow.website_config || {}),
  };
  const rsvpCfg = {
    ...DEFAULT_FEATURE_DATA.rsvp_config,
    ...(cfgRow.rsvp_config || {}),
  };

  if (rsvpCfg.isRsvpOpen === false) {
    throw new AppError("Cổng xác nhận tham dự (RSVP) hiện đang đóng.", 403);
  }

  const effectiveDeadline =
    (rsvpCfg.hasDeadline && rsvpCfg.rsvpDeadline) || rsvpCfg.deadlineDate || "";
  if (effectiveDeadline) {
    const deadlineEnd = new Date(
      `${String(effectiveDeadline).slice(0, 10)}T23:59:59`
    );
    if (!Number.isNaN(deadlineEnd.getTime()) && Date.now() > deadlineEnd.getTime()) {
      throw new AppError(
        "Đã quá hạn xác nhận tham dự (RSVP) cho sự kiện này.",
        403
      );
    }
  }

  if (rsvpCfg.requirePassword) {
    const expectedPwd = String(
      rsvpCfg.rsvpPassword || webCfg.eventPassword || ""
    ).trim();
    if (expectedPwd && String(payload.password || "").trim() !== expectedPwd) {
      throw new AppError("Mật khẩu sự kiện không chính xác.", 401);
    }
  }

  const guestName = String(payload.guestName || payload.name || "").trim();
  const rawEmail = String(payload.email || "").trim();
  const rawPhone = String(payload.phone || "").trim();

  if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
    throw new AppError("Địa chỉ email không hợp lệ!", 400);
  }
  const phoneCheck = validateAndNormalizePhone(rawPhone);
  if (!phoneCheck.isValid) {
    throw new AppError(phoneCheck.error, 400);
  }
  const email = rawEmail;
  const phone = phoneCheck.normalized || "";

  const attending =
    payload.status !== "declined" &&
    payload.rsvp_status !== "declined" &&
    payload.attending !== false;
  const rsvpStatus = attending ? "accepted" : "declined";
  const companions =
    !attending || rsvpCfg.allowPlusOne === false
      ? 0
      : Math.min(10, Math.max(0, Math.floor(Number(payload.companions) || 0)));
  const meal = String(payload.meal || "").trim();
  const allergy = String(payload.allergy || "").trim();
  const note = String(payload.note || payload.wishes || "").trim();

  if (!guestName) {
    throw new AppError("Vui lòng nhập họ tên khách mời", 400);
  }

  let existingGuest = null;
  if (email) {
    existingGuest = await prisma.guests.findFirst({
      where: {
        wedding_id: wedding.id,
        email: { equals: email, mode: "insensitive" },
      },
    });
  }
  if (!existingGuest && phone) {
    existingGuest = await prisma.guests.findFirst({
      where: { wedding_id: wedding.id, phone },
    });
  }
  if (!existingGuest) {
    existingGuest = await prisma.guests.findFirst({
      where: {
        wedding_id: wedding.id,
        full_name: { equals: guestName, mode: "insensitive" },
      },
    });
  }

  if (rsvpCfg.restrictToGuestList && !existingGuest) {
    throw new AppError(
      "Sự kiện này chỉ nhận phản hồi từ khách mời có tên trong danh sách. Vui lòng kiểm tra lại họ tên chính xác.",
      403
    );
  }

  const dietaryNote = [meal, allergy].filter(Boolean).join(" · ") || null;
  const attendingCount = attending ? 1 + companions : 0;
  const nextMaxCompanions = attending
    ? Math.max(existingGuest?.max_companions || 0, companions)
    : existingGuest?.max_companions || 0;

  const guest = existingGuest
    ? await prisma.guests.update({
        where: { id: existingGuest.id },
        data: {
          full_name: guestName,
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
          max_companions: nextMaxCompanions,
          rsvp_status: rsvpStatus,
          attending_count: attendingCount,
          ...(dietaryNote !== null ? { dietary_note: dietaryNote } : {}),
          ...(note ? { wish_message: note } : {}),
          responded_at: new Date(),
        },
      })
    : await prisma.guests.create({
        data: {
          wedding_id: wedding.id,
          full_name: guestName,
          email: email || null,
          phone: phone || null,
          max_companions: nextMaxCompanions,
          invite_token: crypto.randomBytes(16).toString("hex"),
          rsvp_status: rsvpStatus,
          attending_count: attendingCount,
          dietary_note: dietaryNote,
          wish_message: note || null,
          responded_at: new Date(),
        },
      });

  // Ghi lịch sử phản hồi vào bảng rsvp_responses để truy vết audit
  await prisma.rsvp_responses.create({
    data: {
      guest_id: guest.id,
      status: rsvpStatus,
      attending_count: attendingCount,
      note: [dietaryNote, note].filter(Boolean).join(" — ") || null,
      responded_at: new Date(),
    },
  });

  const answerItem = {
    id: `ans-${Date.now()}`,
    guestId: guest.id,
    guest: guestName,
    status: attending ? "Vui vẻ nhận lời" : "Tiếc quá không dự được",
    attending,
    companions,
    meal: meal || "—",
    allergy: allergy || "Không",
    tableGroup: "Khách tự xác nhận",
    note,
    time: new Date().toLocaleString("vi-VN"),
  };

  const current = cfgRow.rsvp_config || {};
  const prevAnswers = Array.isArray(current.answers) ? current.answers : [];
  // Khử trùng theo guestId hoặc tên không phân biệt hoa thường để tránh đếm đúp
  const dedupedAnswers = prevAnswers.filter(
    (a) =>
      a.guestId !== guest.id &&
      String(a.guest || "").trim().toLowerCase() !== guestName.toLowerCase()
  );
  const nextRsvp = {
    ...DEFAULT_FEATURE_DATA.rsvp_config,
    ...current,
    answers: [answerItem, ...dedupedAnswers],
  };
  await upsertFeatureSection(wedding.id, "rsvp_config", nextRsvp);

  return { guest, answer: answerItem };
}

export async function getPublicContactForm(slug) {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: {
      id: true,
      slug: true,
      groom_name: true,
      bride_name: true,
    },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT collect_contacts
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const saved = sanitizePublicCollectContacts(rows[0]?.collect_contacts);

  const coupleNames =
    [wedding.groom_name, wedding.bride_name].filter(Boolean).join(" & ") ||
    "EverWedding";

  return {
    weddingId: wedding.id,
    slug: wedding.slug,
    coupleNames,
    collectContacts: saved,
  };
}

export async function submitPublicContactForm(slug, payload = {}) {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: { id: true, slug: true },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT collect_contacts
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const current = rows[0]?.collect_contacts || {};
  if (current.isCollectorOn === false || current.isActive === false) {
    throw new AppError(
      "Link thu thập thông tin liên hệ hiện đang tạm đóng.",
      403
    );
  }

  const name = String(payload.name || payload.fullName || "").trim();
  const rawPhone = String(payload.phone || "").trim();
  const email = String(payload.email || "").trim();
  const address = String(payload.address || "").trim();
  const wishes = String(payload.wishes || "").trim();

  if (!name) {
    throw new AppError("Vui lòng nhập họ tên của bạn", 400);
  }
  if (email && !EMAIL_REGEX.test(email)) {
    throw new AppError("Địa chỉ email không hợp lệ!", 400);
  }
  const phoneCheck = validateAndNormalizePhone(rawPhone);
  if (!phoneCheck.isValid) {
    throw new AppError(phoneCheck.error, 400);
  }
  const phone = phoneCheck.normalized || "";

  let existingGuest = null;
  if (email) {
    existingGuest = await prisma.guests.findFirst({
      where: {
        wedding_id: wedding.id,
        email: { equals: email, mode: "insensitive" },
      },
    });
  }
  if (!existingGuest && phone) {
    existingGuest = await prisma.guests.findFirst({
      where: { wedding_id: wedding.id, phone },
    });
  }

  const guest = existingGuest
    ? await prisma.guests.update({
        where: { id: existingGuest.id },
        data: {
          full_name: name,
          ...(phone ? { phone } : {}),
          ...(email ? { email } : {}),
          ...(wishes ? { wish_message: wishes } : {}),
        },
      })
    : await prisma.guests.create({
        data: {
          wedding_id: wedding.id,
          full_name: name,
          phone: phone || null,
          email: email || null,
          wish_message: wishes || null,
          invite_token: crypto.randomBytes(16).toString("hex"),
          rsvp_status: "pending",
        },
      });

  const submission = {
    id: `sub-${Date.now()}`,
    guestId: guest.id,
    name,
    phone,
    email,
    address,
    group: "Khách tự điền",
    wishes,
    time: new Date().toLocaleString("vi-VN"),
    status: "Đã đồng bộ",
  };

  const prevSubmissions = Array.isArray(current.submissions)
    ? current.submissions
    : [];
  const nextSection = {
    ...DEFAULT_FEATURE_DATA.collect_contacts,
    ...current,
    submissions: [submission, ...prevSubmissions],
  };
  await upsertFeatureSection(wedding.id, "collect_contacts", nextSection);

  return { guest, submission };
}
