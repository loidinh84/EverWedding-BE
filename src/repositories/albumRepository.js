import prisma from "../config/db.js";

const PHOTO_INCLUDE = {
  guests: {
    select: {
      id: true,
      full_name: true,
    },
  },
  photo_reports: {
    orderBy: { created_at: "desc" },
  },
};

const albumRepository = {
  async findAlbumsByWedding(weddingId) {
    return prisma.albums.findMany({
      where: { wedding_id: weddingId },
      orderBy: { title: "asc" },
      include: {
        photos: {
          orderBy: { created_at: "desc" },
          include: PHOTO_INCLUDE,
        },
      },
    });
  },

  async findAlbumById(albumId) {
    return prisma.albums.findUnique({
      where: { id: albumId },
      include: {
        photos: {
          orderBy: { created_at: "desc" },
          include: PHOTO_INCLUDE,
        },
      },
    });
  },

  async createAlbum(data) {
    return prisma.albums.create({
      data,
      include: {
        photos: {
          include: PHOTO_INCLUDE,
        },
      },
    });
  },

  async updateAlbum(albumId, data) {
    return prisma.albums.update({
      where: { id: albumId },
      data,
      include: {
        photos: {
          orderBy: { created_at: "desc" },
          include: PHOTO_INCLUDE,
        },
      },
    });
  },

  async deleteAlbum(albumId) {
    return prisma.albums.delete({
      where: { id: albumId },
    });
  },

  async createPhoto(data) {
    return prisma.photos.create({
      data,
      include: PHOTO_INCLUDE,
    });
  },

  async findPhotoById(photoId) {
    return prisma.photos.findUnique({
      where: { id: photoId },
      include: {
        ...PHOTO_INCLUDE,
        albums: {
          select: {
            id: true,
            wedding_id: true,
            title: true,
          },
        },
      },
    });
  },

  async updatePhoto(photoId, data) {
    return prisma.photos.update({
      where: { id: photoId },
      data,
      include: {
        ...PHOTO_INCLUDE,
        albums: {
          select: {
            id: true,
            wedding_id: true,
            title: true,
          },
        },
      },
    });
  },

  async deletePhoto(photoId) {
    return prisma.photos.delete({
      where: { id: photoId },
    });
  },

  async findModerationPhotos(weddingId, filter = "all") {
    const where = {
      albums: { wedding_id: weddingId },
    };

    if (filter === "pending") {
      where.is_approved = false;
    } else if (filter === "reported") {
      where.photo_reports = { some: { status: "open" } };
    } else {
      where.OR = [
        { is_approved: false },
        { photo_reports: { some: { status: "open" } } },
      ];
    }

    return prisma.photos.findMany({
      where,
      orderBy: { created_at: "desc" },
      include: {
        ...PHOTO_INCLUDE,
        albums: {
          select: {
            id: true,
            wedding_id: true,
            title: true,
          },
        },
      },
    });
  },

  async createPhotoReport(data) {
    return prisma.photo_reports.create({ data });
  },

  async findReportsByWedding(weddingId, status = null) {
    const where = {
      photos: {
        albums: { wedding_id: weddingId },
      },
    };
    if (status) {
      where.status = status;
    }

    return prisma.photo_reports.findMany({
      where,
      orderBy: { created_at: "desc" },
      include: {
        photos: {
          select: {
            id: true,
            album_id: true,
            url: true,
            caption: true,
            is_approved: true,
            albums: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
      },
    });
  },

  async findReportById(reportId) {
    return prisma.photo_reports.findUnique({
      where: { id: reportId },
      include: {
        photos: {
          include: {
            albums: {
              select: {
                id: true,
                wedding_id: true,
                title: true,
              },
            },
          },
        },
      },
    });
  },

  async updateReport(reportId, data) {
    return prisma.photo_reports.update({
      where: { id: reportId },
      data,
    });
  },

  async createNotificationIfNew({ userId, type, content }) {
    if (!userId || !content) return null;
    const existing = await prisma.notifications.findFirst({
      where: {
        user_id: userId,
        type,
        content,
        is_read: false,
      },
    });
    if (existing) return existing;

    return prisma.notifications.create({
      data: {
        user_id: userId,
        type,
        content,
      },
    });
  },
};

export default albumRepository;
