import albumService from "../services/albumService.js";
import {
  addAlbumPhotoSchema,
  createAlbumSchema,
  createPhotoReportSchema,
  moderatePhotoSchema,
  publicUploadPhotoSchema,
  resolvePhotoReportSchema,
  updateAlbumSchema,
} from "../dtos/albumDto.js";
import AppError from "../utils/AppError.js";

const albumController = {
  async getPublicAlbums(req, res, next) {
    try {
      const data = await albumService.getPublicAlbums(req.params.slug);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async uploadPublicGuestPhoto(req, res, next) {
    try {
      const validated = publicUploadPhotoSchema.parse(req.body || {});
      const data = await albumService.uploadPublicGuestPhoto(
        req.params.slug,
        req.params.albumId,
        {
          file: req.file,
          caption: validated.caption,
          invite_token: validated.invite_token,
        }
      );
      res.status(201).json({
        status: "success",
        message: "Tải ảnh lên thành công! Ảnh sẽ hiển thị sau khi cặp đôi duyệt.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async reportPublicPhoto(req, res, next) {
    try {
      const validated = createPhotoReportSchema.parse(req.body || {});
      const data = await albumService.reportPublicPhoto(
        req.params.photoId,
        validated
      );
      res.status(201).json({
        status: "success",
        message: "Đã gửi báo cáo ảnh tới ban tổ chức.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getAlbums(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const data = await albumService.getAlbums(wedding_id, req.user);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async getAlbumById(req, res, next) {
    try {
      const data = await albumService.getAlbumById(
        req.params.id,
        { status: req.query?.status },
        req.user
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async createAlbum(req, res, next) {
    try {
      const validated = createAlbumSchema.parse(req.body || {});
      const { wedding_id, ...albumData } = validated;
      const data = await albumService.createAlbum(
        wedding_id,
        albumData,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Tạo album ảnh thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateAlbum(req, res, next) {
    try {
      const validated = updateAlbumSchema.parse(req.body || {});
      const data = await albumService.updateAlbum(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật album ảnh thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteAlbum(req, res, next) {
    try {
      const result = await albumService.deleteAlbum(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        message: result.message,
        data: {
          id: result.id,
          deletedPhotosCount: result.deletedPhotosCount,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  async addPhotoToAlbum(req, res, next) {
    try {
      const validated = addAlbumPhotoSchema.parse(req.body || {});
      const data = await albumService.addPhotoToAlbum(
        req.params.id,
        {
          file: req.file,
          url: validated.url,
          caption: validated.caption,
          is_approved: validated.is_approved,
        },
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Đã thêm ảnh vào album.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async moderatePhoto(req, res, next) {
    try {
      const validated = moderatePhotoSchema.parse(req.body || {});
      const data = await albumService.moderatePhoto(
        req.params.photoId,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: validated.is_approved
          ? "Đã phê duyệt hiển thị ảnh."
          : "Đã ẩn ảnh khỏi album công khai.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async deletePhoto(req, res, next) {
    try {
      const result = await albumService.deletePhoto(
        req.params.photoId,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: result.message,
        data: { id: result.id },
      });
    } catch (err) {
      next(err);
    }
  },

  async getModerationQueue(req, res, next) {
    try {
      const { wedding_id, filter } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const data = await albumService.getModerationQueue(
        wedding_id,
        { filter },
        req.user
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async getReports(req, res, next) {
    try {
      const { wedding_id, status } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const data = await albumService.getReports(
        wedding_id,
        { status },
        req.user
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async resolveReport(req, res, next) {
    try {
      const validated = resolvePhotoReportSchema.parse(req.body || {});
      const data = await albumService.resolveReport(
        req.params.reportId,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: data.message,
        data,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default albumController;
