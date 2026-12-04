import prisma from "../config/db.js";
import AppError from "../utils/AppError.js";
import { DEFAULT_FEATURE_DATA } from "../constants/featureDefaults.js";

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
  const rawWeb = { ...DEFAULT_FEATURE_DATA.website_config, ...(row.website_config || {}) };
  const rawRsvp = { ...DEFAULT_FEATURE_DATA.rsvp_config, ...(row.rsvp_config || {}) };

  const hasEventPassword = Boolean(String(rawWeb.eventPassword || "").trim());
  const hasRsvpPassword = Boolean(String(rawRsvp.rsvpPassword || rawWeb.eventPassword || "").trim());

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
    collect_contacts: { ...DEFAULT_FEATURE_DATA.collect_contacts, ...(row.collect_contacts || {}) },
    rsvp_config: safeRsvp,
    travel_config: { ...DEFAULT_FEATURE_DATA.travel_config, ...(row.travel_config || {}) },
    stationery_config: { ...DEFAULT_FEATURE_DATA.stationery_config, ...(row.stationery_config || {}) },
    registry_config: { ...DEFAULT_FEATURE_DATA.registry_config, ...(row.registry_config || {}) },
  };

  return {
    wedding,
    features,
  };
}

export async function verifyPublicSitePassword(slug, password = "") {
  const wedding = await prisma.weddings.findFirst({
    where: { slug },
    select: { id: true, slug: true },
  });
  if (!wedding) {
    throw new AppError("Không tìm thấy trang đám cưới", 404);
  }

  const rows = await prisma.$queryRaw`
    SELECT website_config, rsvp_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${wedding.id}::uuid
    LIMIT 1
  `;
  const row = rows[0] || {};
  const expected = String(row.website_config?.eventPassword || row.rsvp_config?.rsvpPassword || "").trim();
  if (!expected) {
    return { verified: true };
  }
  if (String(password || "").trim() !== expected) {
    throw new AppError("Mật khẩu sự kiện không chính xác.", 401);
  }
  return { verified: true };
}
