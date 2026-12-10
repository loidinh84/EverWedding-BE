import prisma from "../config/db.js";
import AppError from "../utils/AppError.js";
import { DEFAULT_FEATURE_DATA } from "../constants/featureDefaults.js";
import { validateAndNormalizePhone } from "../utils/phoneValidator.js";
import { generateSecureGuestToken } from "../utils/tokenGenerator.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PUBLIC_WEDDING_SELECT = {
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

async function ensureFeatureConfigRow(weddingId) {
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
}

function normalizeOptionalPhone(rawPhone) {
  const result = validateAndNormalizePhone(rawPhone);
  if (!result.isValid) {
    throw new AppError(result.error, 400);
  }
  return result.normalized;
}

function normalizeOptionalEmail(rawEmail) {
  const email = String(rawEmail || "").trim();
  if (!email) return null;
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError("Email không hợp lệ!", 400);
  }
  return email;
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
  const hasRsvpPassword = Boolean(
    String(rawRsvp.rsvpPassword || rawWeb.eventPassword || "").trim()
  );

  const safeWeb = {
    ...rawWeb,
    eventPassword: "",
    hasEventPassword,
  };
  const safeRsvp = {
    ...rawRsvp,
    rsvpPassword: "",
    hasRsvpPassword,
    answers: [],
  };

  const features = {
    website_config: safeWeb,
    collect_contacts: {
      ...DEFAULT_FEATURE_DATA.collect_contacts,
      ...(row.collect_contacts || {}),
    },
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
    select: PUBLIC_WEDDING_SELECT,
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

  const isPasswordLocked =
    hasEventPassword && rawWeb.passwordProtectSite !== false;
  if (isPasswordLocked) {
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
      },
    };
  }

  return {
    locked: false,
    wedding,
    features,
  };
}

export async function verifyPublicSitePassword(slug, password = "") {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: PUBLIC_WEDDING_SELECT,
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

export async function getPublicInvitation({ weddingId, slug } = {}) {
  let wedding = null;
  const hasExplicitFilter = Boolean(weddingId || slug);

  if (weddingId) {
    if (!UUID_REGEX.test(String(weddingId))) {
      throw new AppError("ID đám cưới không hợp lệ", 400);
    }
    wedding = await prisma.weddings.findUnique({
      where: { id: weddingId },
      select: PUBLIC_WEDDING_SELECT,
    });
  }

  if (!wedding && slug) {
    wedding = await prisma.weddings.findFirst({
      where: { slug },
      select: PUBLIC_WEDDING_SELECT,
    });
  }

  if (!wedding && !hasExplicitFilter) {
    wedding = await prisma.weddings.findFirst({
      orderBy: { id: "desc" },
      select: PUBLIC_WEDDING_SELECT,
    });
  }

  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT stationery_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const stationeryConfig =
    rows.length > 0 && rows[0].stationery_config
      ? {
          ...DEFAULT_FEATURE_DATA.stationery_config,
          ...rows[0].stationery_config,
        }
      : DEFAULT_FEATURE_DATA.stationery_config;

  return {
    wedding,
    customCard: stationeryConfig?.customCard || null,
    stationeryConfig,
  };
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
  const saved =
    rows.length > 0 && rows[0].collect_contacts
      ? { ...DEFAULT_FEATURE_DATA.collect_contacts, ...rows[0].collect_contacts }
      : DEFAULT_FEATURE_DATA.collect_contacts;

  const safeCollectContacts = {
    ...saved,
    activities: [],
    submissions: [],
  };

  const coupleNames =
    [wedding.groom_name, wedding.bride_name].filter(Boolean).join(" & ") ||
    "EverWed";

  return {
    weddingId: wedding.id,
    slug: wedding.slug,
    coupleNames,
    collectContacts: safeCollectContacts,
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
  const currentConfig =
    rows.length > 0 && rows[0].collect_contacts
      ? { ...DEFAULT_FEATURE_DATA.collect_contacts, ...rows[0].collect_contacts }
      : DEFAULT_FEATURE_DATA.collect_contacts;

  if (currentConfig.isActive === false) {
    throw new AppError("Biểu mẫu thu thập liên hệ hiện đang đóng", 403);
  }

  const name = String(payload.name || "").trim();
  const phone = normalizeOptionalPhone(payload.phone);
  const email = normalizeOptionalEmail(payload.email);
  const address = String(payload.address || "").trim();
  const wishes = String(payload.wishes || "").trim();

  if (!name) {
    throw new AppError("Vui lòng nhập họ tên của bạn", 400);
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
          phone,
          email,
          wish_message: wishes || null,
          invite_token: generateSecureGuestToken(),
          rsvp_status: "pending",
        },
      });

  const submission = {
    id: `sub-${Date.now()}`,
    name,
    phone: phone || "",
    email: email || "",
    address,
    group: "Khách tự điền",
    wishes,
    time: "Vừa xong",
    status: "Đã đồng bộ",
  };

  if (rows.length === 0) {
    await ensureFeatureConfigRow(wedding.id);
  }

  const prevSubmissions = Array.isArray(currentConfig.submissions)
    ? currentConfig.submissions
    : [];
  const nextSection = {
    ...currentConfig,
    submissions: [submission, ...prevSubmissions],
  };

  await prisma.$executeRawUnsafe(
    `UPDATE wedding_feature_configs
     SET "collect_contacts" = $1::jsonb, updated_at = NOW()
     WHERE wedding_id = $2::uuid`,
    JSON.stringify(nextSection),
    wedding.id
  );

  return { guest, submission };
}

export async function submitPublicRsvp(slug, payload = {}) {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: { id: true, slug: true },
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
  const rawWeb = rows[0]?.website_config || {};
  const currentRsvp =
    rows.length > 0 && rows[0].rsvp_config
      ? { ...DEFAULT_FEATURE_DATA.rsvp_config, ...rows[0].rsvp_config }
      : DEFAULT_FEATURE_DATA.rsvp_config;

  if (currentRsvp.isRsvpOpen === false) {
    throw new AppError("Cổng xác nhận tham dự (RSVP) hiện đang đóng", 403);
  }

  if (currentRsvp.hasDeadline && currentRsvp.rsvpDeadline) {
    const deadlineEnd = new Date(
      `${String(currentRsvp.rsvpDeadline).slice(0, 10)}T23:59:59`
    );
    if (!Number.isNaN(deadlineEnd.getTime()) && Date.now() > deadlineEnd.getTime()) {
      throw new AppError(
        "Đã quá hạn xác nhận tham dự (RSVP) cho sự kiện này.",
        403
      );
    }
  }

  if (currentRsvp.requirePassword) {
    const expectedPwd = String(
      currentRsvp.rsvpPassword || rawWeb.eventPassword || ""
    ).trim();
    if (expectedPwd && String(payload.password || "").trim() !== expectedPwd) {
      throw new AppError("Mật khẩu xác nhận tham dự không chính xác.", 401);
    }
  }

  const guestName = String(payload.guestName || payload.name || "").trim();
  const email = normalizeOptionalEmail(payload.email);
  const phone = normalizeOptionalPhone(payload.phone);
  const attending =
    payload.status !== "declined" &&
    payload.rsvp_status !== "declined" &&
    payload.attending !== false;
  const rsvpStatus = attending ? "attending" : "declined";
  const companions =
    currentRsvp.allowPlusOne === false
      ? 0
      : Math.max(0, Number(payload.companions) || 0);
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

  if (currentRsvp.restrictToGuestList && !existingGuest) {
    throw new AppError(
      "Sự kiện này chỉ nhận phản hồi từ khách mời có tên trong danh sách. Vui lòng kiểm tra lại họ tên chính xác.",
      403
    );
  }

  const dietaryNote = [meal, allergy].filter(Boolean).join(" · ") || null;
  const attendingCount = attending ? 1 + companions : 0;

  const guest = existingGuest
    ? await prisma.guests.update({
        where: { id: existingGuest.id },
        data: {
          full_name: guestName,
          ...(email ? { email } : {}),
          ...(phone ? { phone } : {}),
          rsvp_status: rsvpStatus,
          attending_count: attendingCount,
          ...(dietaryNote ? { dietary_note: dietaryNote } : {}),
          ...(note ? { wish_message: note } : {}),
          responded_at: new Date(),
        },
      })
    : await prisma.guests.create({
        data: {
          wedding_id: wedding.id,
          full_name: guestName,
          email,
          phone,
          invite_token: generateSecureGuestToken(),
          rsvp_status: rsvpStatus,
          attending_count: attendingCount,
          dietary_note: dietaryNote,
          wish_message: note || null,
          responded_at: new Date(),
        },
      });

  const answerItem = {
    id: `ans-${Date.now()}`,
    guest: guestName,
    status: attending ? "Vui vẻ nhận lời" : "Tiếc quá không dự được",
    attending,
    companions,
    meal: meal || "—",
    allergy: allergy || "Không",
    tableGroup: "Khách tự xác nhận",
    note,
    time: "Vừa xong",
  };

  if (rows.length === 0) {
    await ensureFeatureConfigRow(wedding.id);
  }

  const prevAnswers = Array.isArray(currentRsvp.answers)
    ? currentRsvp.answers
    : [];
  const nextRsvp = {
    ...currentRsvp,
    answers: [answerItem, ...prevAnswers],
  };

  await prisma.$executeRawUnsafe(
    `UPDATE wedding_feature_configs
     SET "rsvp_config" = $1::jsonb, updated_at = NOW()
     WHERE wedding_id = $2::uuid`,
    JSON.stringify(nextRsvp),
    wedding.id
  );

  return { guest, answer: answerItem };
}
