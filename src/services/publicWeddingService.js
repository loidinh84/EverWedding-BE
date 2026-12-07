import prisma from "../config/db.js";
import AppError from "../utils/AppError.js";
import { DEFAULT_FEATURE_DATA } from "../constants/featureDefaults.js";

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

  // Never expose plaintext passwords in public responses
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
