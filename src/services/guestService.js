import prisma from "../config/db.js";
import guestRepository from "../repositories/guestRepository.js";
import { generateSecureGuestToken } from "../utils/tokenGenerator.js";
import {
  sanitizeGuestForViewer,
  sanitizePublicGuest,
} from "../utils/piiSanitizer.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INVITE_TOKEN_REGEX = /^[a-f0-9]{16,64}$/i;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

const assertValidInviteToken = (token) => {
  const normalized = String(token || "").trim();
  if (!normalized || !INVITE_TOKEN_REGEX.test(normalized)) {
    throw new AppError("Mã thiệp mời không hợp lệ!", 400);
  }
  return normalized;
};

const assertWeddingAccess = async (
  weddingId,
  user,
  { requireWrite = false } = {}
) => {
  assertValidUuid(weddingId, "Thông tin đám cưới");

  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    include: {
      wedding_members: {
        select: { user_id: true, member_role: true },
      },
    },
  });

  if (!wedding) {
    throw new AppError("Không tìm thấy thông tin đám cưới!", 404);
  }

  if (user?.role === "admin") {
    return { isAdmin: true, isOwner: false, isViewer: false };
  }

  const isOwner = wedding.owner_id === user?.id;
  const member = wedding.wedding_members.find((m) => m.user_id === user?.id);

  if (!isOwner && !member) {
    throw new AppError(
      "Bạn không có quyền quản trị khách mời của đám cưới này!",
      403
    );
  }

  const isViewer = !isOwner && member?.member_role === "viewer";

  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa danh sách khách mời!",
      403
    );
  }

  return { isAdmin: false, isOwner, isViewer };
};

const assertGroupBelongsToWedding = async (groupId, weddingId) => {
  if (!groupId) return;
  const group = await guestRepository.findGroupById(groupId);
  if (!group || group.wedding_id !== weddingId) {
    throw new AppError(
      "Nhóm khách mời không tồn tại hoặc không thuộc đám cưới này!",
      404
    );
  }
};

const scrubGuestPiiFromFeatureConfigs = async (weddingId, guestId) => {
  const rows = await prisma.$queryRaw`
    SELECT collect_contacts, rsvp_config
    FROM wedding_feature_configs
    WHERE wedding_id = ${weddingId}::uuid
    LIMIT 1
  `;
  if (rows.length === 0) return;

  const currentContacts = rows[0].collect_contacts || {};
  const currentRsvp = rows[0].rsvp_config || {};

  const nextContacts = {
    ...currentContacts,
    ...(Array.isArray(currentContacts.submissions)
      ? {
          submissions: currentContacts.submissions.filter(
            (s) => s?.guestId !== guestId
          ),
        }
      : {}),
    ...(Array.isArray(currentContacts.guestList)
      ? {
          guestList: currentContacts.guestList.filter(
            (g) => g?.id !== guestId
          ),
        }
      : {}),
  };

  const nextRsvp = {
    ...currentRsvp,
    ...(Array.isArray(currentRsvp.answers)
      ? {
          answers: currentRsvp.answers.filter((a) => a?.guestId !== guestId),
        }
      : {}),
  };

  await prisma.$executeRawUnsafe(
    `UPDATE wedding_feature_configs
     SET "collect_contacts" = $1::jsonb,
         "rsvp_config" = $2::jsonb,
         updated_at = NOW()
     WHERE wedding_id = $3::uuid`,
    JSON.stringify(nextContacts),
    JSON.stringify(nextRsvp),
    weddingId
  );
};

const guestService = {
  async createGuest(weddingId, guestData, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });
    await assertGroupBelongsToWedding(guestData.group_id, weddingId);

    let invite_token;
    let isUnique = false;
    let attempts = 0;

    while (!isUnique && attempts < 5) {
      invite_token = generateSecureGuestToken();
      const existing = await guestRepository.findByInviteToken(invite_token);
      if (!existing) {
        isUnique = true;
      }
      attempts++;
    }

    if (!isUnique) {
      throw new AppError("Không thể tạo mã mời, vui lòng thử lại!", 500);
    }

    const newGuest = await guestRepository.create({
      wedding_id: weddingId,
      full_name: guestData.full_name,
      phone: guestData.phone || null,
      email: guestData.email || null,
      group_id: guestData.group_id || null,
      max_companions: guestData.max_companions || 0,
      invite_token,
      rsvp_status: "pending",
    });

    return newGuest;
  },

  async getGuests(weddingId, queryParams, user) {
    const access = await assertWeddingAccess(weddingId, user);

    const result = await guestRepository.findAll({
      weddingId,
      groupId: queryParams.group_id,
      rsvpStatus: queryParams.rsvp_status,
      search: queryParams.search,
      page: queryParams.page,
      limit: queryParams.limit,
    });

    if (access.isViewer) {
      return {
        ...result,
        items: result.items.map(sanitizeGuestForViewer),
      };
    }

    return result;
  },

  async getGuestById(id, user) {
    assertValidUuid(id, "ID khách mời");
    const guest = await guestRepository.findById(id);
    if (!guest) {
      throw new AppError("Không tìm thấy khách mời!", 404);
    }

    const access = await assertWeddingAccess(guest.wedding_id, user);
    return access.isViewer ? sanitizeGuestForViewer(guest) : guest;
  },

  async updateGuest(id, updateData, user) {
    assertValidUuid(id, "ID khách mời");
    const guest = await guestRepository.findById(id);
    if (!guest) {
      throw new AppError("Không tìm thấy khách mời!", 404);
    }

    await assertWeddingAccess(guest.wedding_id, user, { requireWrite: true });

    if (updateData.group_id !== undefined && updateData.group_id !== null) {
      await assertGroupBelongsToWedding(updateData.group_id, guest.wedding_id);
    }

    const normalizedUpdate = { ...updateData };
    if (normalizedUpdate.rsvp_status === "attending") {
      normalizedUpdate.rsvp_status = "accepted";
    }

    const effectiveStatus = normalizedUpdate.rsvp_status || guest.rsvp_status;
    if (effectiveStatus === "accepted") {
      const nextCount =
        normalizedUpdate.attending_count !== undefined
          ? Math.max(1, normalizedUpdate.attending_count)
          : Math.max(1, guest.attending_count || 0);
      normalizedUpdate.attending_count = nextCount;
      const effectiveMax =
        normalizedUpdate.max_companions !== undefined
          ? normalizedUpdate.max_companions
          : guest.max_companions || 0;
      if (nextCount > effectiveMax + 1) {
        normalizedUpdate.max_companions = nextCount - 1;
      }
    } else if (
      normalizedUpdate.rsvp_status === "declined" ||
      normalizedUpdate.rsvp_status === "pending"
    ) {
      normalizedUpdate.attending_count = 0;
    }

    return guestRepository.update(id, normalizedUpdate);
  },

  async deleteGuest(id, user) {
    assertValidUuid(id, "ID khách mời");
    const guest = await guestRepository.findById(id);
    if (!guest) {
      throw new AppError("Không tìm thấy khách mời!", 404);
    }

    await assertWeddingAccess(guest.wedding_id, user, { requireWrite: true });

    await guestRepository.delete(id);
    await scrubGuestPiiFromFeatureConfigs(guest.wedding_id, id).catch(() => {});
    await prisma.audit_logs
      .create({
        data: {
          actor_id: user?.id || null,
          action: "DELETE_GUEST_PII",
          entity_type: "guest",
          entity_id: id,
          new_value: {
            weddingId: guest.wedding_id,
            erasedAt: new Date().toISOString(),
          },
        },
      })
      .catch(() => {});

    return { id, message: "Xóa khách mời thành công." };
  },

  async getStats(weddingId, user) {
    await assertWeddingAccess(weddingId, user);
    return guestRepository.getStats(weddingId);
  },

  async getGuestGroups(weddingId, user) {
    await assertWeddingAccess(weddingId, user);
    return guestRepository.findGroupsByWedding(weddingId);
  },

  async createGuestGroup(weddingId, groupData, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });
    return guestRepository.createGroup({
      wedding_id: weddingId,
      name: groupData.name,
      side: groupData.side || "both",
    });
  },

  async updateGuestGroup(groupId, updateData, user) {
    assertValidUuid(groupId, "ID nhóm khách mời");
    const group = await guestRepository.findGroupById(groupId);
    if (!group) {
      throw new AppError("Không tìm thấy nhóm khách mời!", 404);
    }

    await assertWeddingAccess(group.wedding_id, user, { requireWrite: true });
    return guestRepository.updateGroup(groupId, updateData);
  },

  async deleteGuestGroup(groupId, user) {
    assertValidUuid(groupId, "ID nhóm khách mời");
    const group = await guestRepository.findGroupById(groupId);
    if (!group) {
      throw new AppError("Không tìm thấy nhóm khách mời!", 404);
    }

    await assertWeddingAccess(group.wedding_id, user, { requireWrite: true });
    await prisma.guests.updateMany({
      where: { group_id: groupId },
      data: { group_id: null },
    });
    await guestRepository.deleteGroup(groupId);
    return { id: groupId, message: "Xóa nhóm khách mời thành công." };
  },

  async getUserByToken(token) {
    const validToken = assertValidInviteToken(token);

    const guest = await guestRepository.findByInviteToken(validToken);
    if (!guest) {
      throw new AppError("Không tìm thấy thiệp mời tương ứng!", 404);
    }

    return sanitizePublicGuest(guest);
  },

  async respondRsvp(token, rsvpData) {
    const validToken = assertValidInviteToken(token);

    const guest = await guestRepository.findByInviteToken(validToken);
    if (!guest) {
      throw new AppError("Không tìm thấy thiệp mời tương ứng!", 404);
    }

    const isAttending =
      rsvpData.rsvp_status === "attending" ||
      rsvpData.rsvp_status === "accepted";
    const attendingCount = isAttending ? rsvpData.attending_count || 1 : 0;

    if (isAttending && attendingCount > guest.max_companions + 1) {
      throw new AppError(
        `Số người tham dự (${attendingCount}) vượt quá giới hạn cho phép của thiệp (${guest.max_companions + 1} người)!`,
        400
      );
    }

    const dbStatus = isAttending ? "accepted" : "declined";
    const updated = await guestRepository.update(guest.id, {
      rsvp_status: dbStatus,
      attending_count: attendingCount,
      dietary_note: rsvpData.dietary_note || null,
      wish_message: rsvpData.wish_message || null,
      responded_at: new Date(),
    });

    await prisma.rsvp_responses.create({
      data: {
        guest_id: guest.id,
        status: dbStatus,
        attending_count: attendingCount,
        note:
          [rsvpData.dietary_note, rsvpData.wish_message]
            .filter(Boolean)
            .join(" — ") || null,
        responded_at: new Date(),
      },
    });

    return sanitizePublicGuest(updated);
  },
};

export default guestService;
