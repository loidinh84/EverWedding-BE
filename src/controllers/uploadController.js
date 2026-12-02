import AppError from "../utils/AppError.js";
import {
  deleteImage,
  listImagesByFolder,
  uploadImageBuffer,
} from "../services/uploadService.js";

export const uploadSingleImage = async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError("Vui lòng chọn file ảnh để tải lên (field: image)", 400);
    }

    const folder = req.body?.folder?.trim() || "everweb/general";
    const result = await uploadImageBuffer(req.file.buffer, { folder });

    res.status(201).json({
      status: "success",
      message: "Tải ảnh lên thành công",
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

export const removeImage = async (req, res, next) => {
  try {
    const publicId = req.body?.publicId?.trim();
    const result = await deleteImage(publicId);

    res.status(200).json({
      status: "success",
      message: "Đã xoá ảnh trên Cloudinary",
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

export const getCloudinaryImages = async (req, res, next) => {
  try {
    const folder = req.query?.folder?.trim() || "everweb/images";
    const images = await listImagesByFolder(folder);

    res.status(200).json({
      status: "success",
      data: images,
    });
  } catch (err) {
    next(err);
  }
};
