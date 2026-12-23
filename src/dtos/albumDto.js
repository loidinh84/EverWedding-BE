import { z } from "zod";

export const REPORT_STATUSES = ["open", "resolved", "dismissed"];

const optionalBooleanField = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((val) => val === true || val === "true")
  .optional();

const optionalHttpUrlField = z
  .string()
  .trim()
  .max(255, "Đường dẫn ảnh tối đa 255 ký tự!")
  .optional()
  .nullable()
  .transform((val) => {
    if (val === undefined) return undefined;
    return val === "" ? null : val;
  })
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://!" }
  );

export const createAlbumSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  title: z
    .string()
    .trim()
    .min(1, "Tên album không được để trống!")
    .max(255, "Tên album tối đa 255 ký tự!"),
});

export const updateAlbumSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Tên album không được để trống!")
    .max(255, "Tên album tối đa 255 ký tự!"),
});

export const addAlbumPhotoSchema = z.object({
  url: optionalHttpUrlField,
  caption: z
    .string()
    .trim()
    .max(255, "Chú thích ảnh tối đa 255 ký tự!")
    .optional()
    .nullable(),
  is_approved: optionalBooleanField,
});

export const publicUploadPhotoSchema = z.object({
  caption: z
    .string()
    .trim()
    .max(255, "Chú thích ảnh tối đa 255 ký tự!")
    .optional()
    .nullable(),
  invite_token: z
    .string()
    .trim()
    .max(64, "Mã thiệp mời không hợp lệ!")
    .optional()
    .nullable(),
});

export const moderatePhotoSchema = z.object({
  is_approved: z.boolean({
    error: "Vui lòng chọn trạng thái duyệt ảnh (is_approved: true hoặc false)!",
  }),
  caption: z
    .string()
    .trim()
    .max(255, "Chú thích ảnh tối đa 255 ký tự!")
    .optional()
    .nullable(),
});

export const createPhotoReportSchema = z.object({
  reporter_name: z
    .string()
    .trim()
    .max(255, "Tên người báo cáo tối đa 255 ký tự!")
    .optional()
    .nullable(),
  reason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do báo cáo (tối thiểu 3 ký tự)!")
    .max(255, "Lý do báo cáo tối đa 255 ký tự!"),
});

export const resolvePhotoReportSchema = z.object({
  status: z.enum(["resolved", "dismissed"], {
    error: "Trạng thái xử lý báo cáo không hợp lệ (resolved hoặc dismissed)!",
  }),
  hidePhoto: z.boolean().default(false),
  deletePhoto: z.boolean().default(false),
});
