import prisma from "../config/db.js";
import albumRepository from "../repositories/albumRepository.js";
import { deleteImage, uploadImageBuffer } from "./uploadService.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

export const extractCloudinaryPublicId = (rawUrl) => {
  const value = String(rawUrl || "").trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (!parsed.hostname.endsWith("cloudinary.com")) return null;
    const uploadIdx = parsed.pathname.indexOf("/upload/");
    if (uploadIdx === -1) return null;
    let remainder = parsed.pathname.slice(uploadIdx + "/upload/".length);
    remainder = remainder.replace(/^v\d+\//, "");
    const withoutExt = remainder.replace(/\.[a-z0-9]+$/i, "");
    return withoutExt || null;
  } catch {
    return null;
  }
};

const cleanupCloudinaryByUrl = async (url) => {
  const publicId = extractCloudinaryPublicId(url);
  if (!publicId) return;
  await deleteImage(publicId).catch(() => {});
};

const assertWeddingAccess = async (
  weddingId,
  user,
  { requireWrite = false } = {}
) => {
  assertValidUuid(weddingId, "Thông tin đám cưới");

  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    select: {
      id: true,
      owner_id: true,
      title: true,
      slug: true,
      wedding_members: {
        select: { user_id: true, member_role: true },
      },
    },
  });

  if (!wedding) {
    throw new AppError("Không tìm thấy thông tin đám cưới!", 404);
  }

  if (user?.role === "admin") {
    return { wedding, isAdmin: true, isOwner: false, isViewer: false };
  }

  const isOwner = wedding.owner_id === user?.id;
  const member = wedding.wedding_members.find((m) => m.user_id === user?.id);

  if (!isOwner && !member) {
    throw new AppError(
      "Bạn không có quyền quản trị album ảnh của đám cưới này!",
      403
    );
  }

  const isViewer = !isOwner && member?.member_role === "viewer";
  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa hoặc kiểm duyệt album ảnh!",
      403
    );
  }

  return { wedding, isAdmin: false, isOwner, isViewer };
};

const serializePhoto = (photo, { includeModeration = true } = {}) => {
  const reports = Array.isArray(photo.photo_reports) ? photo.photo_reports : [];
  const openReportsCount = reports.filter((r) => r.status === "open").length;

  const base = {
    id: photo.id,
    album_id: photo.album_id,
    url: photo.url,
    caption: photo.caption ?? null,
    is_approved: Boolean(photo.is_approved),
    uploadedByName: photo.guests?.full_name || null,
    created_at: photo.created_at,
  };

  if (!includeModeration) {
    return base;
  }

  return {
    ...base,
    uploaded_by_guest_id: photo.uploaded_by_guest_id ?? null,
    publicId: extractCloudinaryPublicId(photo.url),
    openReportsCount,
    reports,
    ...(photo.albums
      ? {
          album: {
            id: photo.albums.id,
            title: photo.albums.title,
          },
        }
      : {}),
  };
};

const serializeAlbum = (album, { photoFilter = "all" } = {}) => {
  const allPhotos = Array.isArray(album.photos) ? album.photos : [];
  const approvedCount = allPhotos.filter((p) => p.is_approved).length;
  const pendingCount = allPhotos.length - approvedCount;
  const reportedCount = allPhotos.filter((p) =>
    (p.photo_reports || []).some((r) => r.status === "open")
  ).length;

  let filteredPhotos = allPhotos;
  if (photoFilter === "approved") {
    filteredPhotos = allPhotos.filter((p) => p.is_approved);
  } else if (photoFilter === "pending") {
    filteredPhotos = allPhotos.filter((p) => !p.is_approved);
  }

  const coverUrl =
    allPhotos.find((p) => p.is_approved)?.url || allPhotos[0]?.url || null;

  return {
    id: album.id,
    wedding_id: album.wedding_id,
    title: album.title,
    coverUrl,
    photoCount: allPhotos.length,
    approvedCount,
    pendingCount,
    reportedCount,
    photos: filteredPhotos.map((p) =>
      serializePhoto(p, { includeModeration: true })
    ),
  };
};

const albumService = {
  async getAlbums(weddingId, user) {
    await assertWeddingAccess(weddingId, user);
    const albums = await albumRepository.findAlbumsByWedding(weddingId);
    return albums.map((a) => serializeAlbum(a));
  },

  async getAlbumById(albumId, { status = "all" } = {}, user) {
    assertValidUuid(albumId, "ID album");
    const album = await albumRepository.findAlbumById(albumId);
    if (!album) {
      throw new AppError("Không tìm thấy album ảnh!", 404);
    }

    await assertWeddingAccess(album.wedding_id, user);
    const safeFilter =
      status === "approved" || status === "pending" ? status : "all";
    return serializeAlbum(album, { photoFilter: safeFilter });
  },

  async createAlbum(weddingId, { title }, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });
    const created = await albumRepository.createAlbum({
      wedding_id: weddingId,
      title,
    });
    return serializeAlbum(created);
  },

  async updateAlbum(albumId, { title }, user) {
    assertValidUuid(albumId, "ID album");
    const existing = await albumRepository.findAlbumById(albumId);
    if (!existing) {
      throw new AppError("Không tìm thấy album ảnh!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });
    const updated = await albumRepository.updateAlbum(albumId, { title });
    return serializeAlbum(updated);
  },

  async deleteAlbum(albumId, user) {
    assertValidUuid(albumId, "ID album");
    const existing = await albumRepository.findAlbumById(albumId);
    if (!existing) {
      throw new AppError("Không tìm thấy album ảnh!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    const photoUrls = (existing.photos || []).map((p) => p.url);
    await albumRepository.deleteAlbum(albumId);

    for (const url of photoUrls) {
      await cleanupCloudinaryByUrl(url);
    }

    return {
      id: albumId,
      deletedPhotosCount: photoUrls.length,
      message: "Xóa album ảnh thành công.",
    };
  },

  async addPhotoToAlbum(albumId, { file, url, caption, is_approved }, user) {
    assertValidUuid(albumId, "ID album");
    const album = await albumRepository.findAlbumById(albumId);
    if (!album) {
      throw new AppError("Không tìm thấy album ảnh!", 404);
    }

    await assertWeddingAccess(album.wedding_id, user, { requireWrite: true });

    let finalUrl = url || null;
    if (file?.buffer) {
      const uploaded = await uploadImageBuffer(file.buffer, {
        folder: `everweb/albums/${album.wedding_id}`,
      });
      finalUrl = uploaded.url;
    }

    if (!finalUrl) {
      throw new AppError(
        "Vui lòng chọn file ảnh (field: image) hoặc cung cấp đường dẫn ảnh hợp lệ!",
        400
      );
    }

    const created = await albumRepository.createPhoto({
      album_id: album.id,
      url: finalUrl.slice(0, 255),
      caption: caption || null,
      is_approved: is_approved !== undefined ? Boolean(is_approved) : true,
    });

    return serializePhoto(created, { includeModeration: true });
  },

  async moderatePhoto(photoId, { is_approved, caption }, user) {
    assertValidUuid(photoId, "ID ảnh");
    const photo = await albumRepository.findPhotoById(photoId);
    if (!photo) {
      throw new AppError("Không tìm thấy ảnh trong album!", 404);
    }

    await assertWeddingAccess(photo.albums.wedding_id, user, {
      requireWrite: true,
    });

    const updated = await albumRepository.updatePhoto(photoId, {
      is_approved: Boolean(is_approved),
      ...(caption !== undefined ? { caption } : {}),
    });

    await prisma.audit_logs
      .create({
        data: {
          actor_id: user?.id || null,
          action: "MODERATE_PHOTO",
          entity_type: "photo",
          entity_id: photoId,
          old_value: { is_approved: photo.is_approved },
          new_value: {
            is_approved: Boolean(is_approved),
            albumId: photo.album_id,
            moderatedAt: new Date().toISOString(),
          },
        },
      })
      .catch(() => {});

    return serializePhoto(updated, { includeModeration: true });
  },

  async deletePhoto(photoId, user) {
    assertValidUuid(photoId, "ID ảnh");
    const photo = await albumRepository.findPhotoById(photoId);
    if (!photo) {
      throw new AppError("Không tìm thấy ảnh trong album!", 404);
    }

    await assertWeddingAccess(photo.albums.wedding_id, user, {
      requireWrite: true,
    });

    await albumRepository.deletePhoto(photoId);
    await cleanupCloudinaryByUrl(photo.url);

    return {
      id: photoId,
      message: "Đã xóa ảnh khỏi album và Cloudinary.",
    };
  },

  async getModerationQueue(weddingId, { filter = "all" } = {}, user) {
    await assertWeddingAccess(weddingId, user);
    const safeFilter =
      filter === "pending" || filter === "reported" ? filter : "all";
    const photos = await albumRepository.findModerationPhotos(
      weddingId,
      safeFilter
    );

    const items = photos.map((p) =>
      serializePhoto(p, { includeModeration: true })
    );

    return {
      weddingId,
      filter: safeFilter,
      totalItems: items.length,
      pendingApprovalCount: items.filter((p) => !p.is_approved).length,
      openReportedCount: items.filter((p) => p.openReportsCount > 0).length,
      items,
    };
  },

  async getReports(weddingId, { status } = {}, user) {
    await assertWeddingAccess(weddingId, user);
    const validStatus =
      status === "open" || status === "resolved" || status === "dismissed"
        ? status
        : null;
    return albumRepository.findReportsByWedding(weddingId, validStatus);
  },

  async resolveReport(reportId, { status, hidePhoto, deletePhoto }, user) {
    assertValidUuid(reportId, "ID báo cáo ảnh");
    const report = await albumRepository.findReportById(reportId);
    if (!report || !report.photos) {
      throw new AppError("Không tìm thấy báo cáo ảnh!", 404);
    }

    const weddingId = report.photos.albums.wedding_id;
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    const photoId = report.photo_id;
    const photoUrl = report.photos.url;

    if (deletePhoto) {
      await albumRepository.deletePhoto(photoId);
      await cleanupCloudinaryByUrl(photoUrl);
      await prisma.audit_logs
        .create({
          data: {
            actor_id: user?.id || null,
            action: "DELETE_REPORTED_PHOTO",
            entity_type: "photo",
            entity_id: photoId,
            new_value: {
              reportId,
              status,
              deletedAt: new Date().toISOString(),
            },
          },
        })
        .catch(() => {});

      return {
        reportId,
        status,
        photoAction: "deleted",
        message: "Đã xử lý báo cáo và xóa ảnh vi phạm khỏi hệ thống.",
      };
    }

    const updatedReport = await albumRepository.updateReport(reportId, {
      status,
    });

    let photoAction = "kept";
    if (hidePhoto) {
      await albumRepository.updatePhoto(photoId, { is_approved: false });
      photoAction = "hidden";
    }

    return {
      report: updatedReport,
      photoAction,
      message: hidePhoto
        ? "Đã xử lý báo cáo và ẩn ảnh khỏi album công khai."
        : "Đã cập nhật trạng thái xử lý báo cáo.",
    };
  },

  async getPublicAlbums(slug) {
    const normalizedSlug = String(slug || "").trim();
    if (!normalizedSlug) {
      throw new AppError("Thiếu đường dẫn sự kiện (slug)!", 400);
    }

    const wedding = await prisma.weddings.findFirst({
      where: { slug: normalizedSlug },
      select: {
        id: true,
        slug: true,
        title: true,
        groom_name: true,
        bride_name: true,
      },
    });
    if (!wedding) {
      throw new AppError("Không tìm thấy hồ sơ đám cưới!", 404);
    }

    const albums = await albumRepository.findAlbumsByWedding(wedding.id);
    return {
      wedding,
      albums: albums.map((album) => {
        const approvedPhotos = (album.photos || []).filter((p) => p.is_approved);
        return {
          id: album.id,
          title: album.title,
          coverUrl: approvedPhotos[0]?.url || null,
          photoCount: approvedPhotos.length,
          photos: approvedPhotos.map((p) =>
            serializePhoto(p, { includeModeration: false })
          ),
        };
      }),
    };
  },

  async uploadPublicGuestPhoto(slug, albumId, { file, caption, invite_token }) {
    assertValidUuid(albumId, "ID album");
    const normalizedSlug = String(slug || "").trim();
    if (!normalizedSlug) {
      throw new AppError("Thiếu đường dẫn sự kiện (slug)!", 400);
    }
    if (!file?.buffer) {
      throw new AppError("Vui lòng chọn file ảnh để tải lên (field: image)!", 400);
    }

    const wedding = await prisma.weddings.findFirst({
      where: { slug: normalizedSlug },
      select: { id: true, owner_id: true, title: true },
    });
    if (!wedding) {
      throw new AppError("Không tìm thấy hồ sơ đám cưới!", 404);
    }

    const album = await albumRepository.findAlbumById(albumId);
    if (!album || album.wedding_id !== wedding.id) {
      throw new AppError("Album ảnh không tồn tại trong sự kiện này!", 404);
    }

    let guestId = null;
    if (invite_token) {
      const guest = await prisma.guests.findFirst({
        where: {
          wedding_id: wedding.id,
          invite_token: String(invite_token).trim(),
        },
        select: { id: true },
      });
      if (guest) {
        guestId = guest.id;
      }
    }

    const uploaded = await uploadImageBuffer(file.buffer, {
      folder: `everweb/albums/${wedding.id}`,
    });

    const created = await albumRepository.createPhoto({
      album_id: album.id,
      uploaded_by_guest_id: guestId,
      url: uploaded.url.slice(0, 255),
      caption: caption || null,
      is_approved: false,
    });

    await albumRepository
      .createNotificationIfNew({
        userId: wedding.owner_id,
        type: "PHOTO_PENDING_APPROVAL",
        content: `Có ảnh mới từ khách mời trong album "${album.title}" đang chờ bạn kiểm duyệt.`,
      })
      .catch(() => {});

    return serializePhoto(created, { includeModeration: false });
  },

  async reportPublicPhoto(photoId, { reporter_name, reason }) {
    assertValidUuid(photoId, "ID ảnh");
    const photo = await albumRepository.findPhotoById(photoId);
    if (!photo || !photo.is_approved) {
      throw new AppError("Không tìm thấy ảnh công khai tương ứng!", 404);
    }

    const report = await albumRepository.createPhotoReport({
      photo_id: photo.id,
      reporter_name: reporter_name || null,
      reason,
      status: "open",
    });

    const wedding = await prisma.weddings.findUnique({
      where: { id: photo.albums.wedding_id },
      select: { owner_id: true },
    });

    if (wedding?.owner_id) {
      await albumRepository
        .createNotificationIfNew({
          userId: wedding.owner_id,
          type: "PHOTO_REPORTED",
          content: `Có báo cáo mới về một ảnh trong album "${photo.albums.title}": ${reason}`,
        })
        .catch(() => {});
    }

    return report;
  },
};

export default albumService;
