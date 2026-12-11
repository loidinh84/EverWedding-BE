import { z } from "zod";
import { validateAndNormalizePhone } from "../utils/phoneValidator.js";

const phoneField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val, ctx) => {
    const result = validateAndNormalizePhone(val);
    if (!result.isValid) {
      ctx.addIssue({
        code: "custom",
        message: result.error,
      });
      return z.NEVER;
    }
    return result.normalized;
  });

const emailField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val === "" ? null : val))
  .refine((val) => !val || z.string().email().safeParse(val).success, {
    message: "Email không hợp lệ!",
  });

const optionalUuidField = (errorMessage) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val === "" ? null : val))
    .refine((val) => !val || z.string().uuid().safeParse(val).success, {
      message: errorMessage,
    });

export const createGuestSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  full_name: z
    .string()
    .trim()
    .min(1, "Họ và tên không được để trống")
    .max(100, "Tên khách mời tối đa 100 ký tự"),
  phone: phoneField,
  email: emailField,
  group_id: optionalUuidField("Nhóm khách mời không hợp lệ!"),
  max_companions: z.coerce
    .number()
    .int("Số người đi cùng không hợp lệ!")
    .min(0, "Số người đi cùng không hợp lệ!")
    .max(10, "Số người đi cùng tối đa 10 người!")
    .default(0),
});

export const updateGuestSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(1, "Họ và tên không được để trống!")
      .max(100, "Tên khách mời tối đa 100 ký tự!")
      .optional(),
    phone: phoneField,
    email: emailField,
    group_id: optionalUuidField("Nhóm khách mời không hợp lệ!"),
    max_companions: z.coerce
      .number()
      .int("Số người đi cùng không hợp lệ")
      .min(0, "Số người đi cùng không hợp lệ")
      .max(10, "Số người đi cùng tối đa 10 người")
      .optional(),
    rsvp_status: z
      .enum(["pending", "accepted", "attending", "declined"], {
        error: "Trạng thái tham dự không hợp lệ!",
      })
      .optional(),
    attending_count: z.coerce
      .number()
      .int("Số người tham dự không hợp lệ!")
      .min(0, "Số người tham dự không hợp lệ!")
      .max(20, "Số người tham dự không hợp lệ!")
      .optional(),
    dietary_note: z
      .string()
      .trim()
      .max(255, "Ghi chú ăn uống tối đa 255 ký tự.")
      .optional()
      .nullable(),
    wish_message: z.string().trim().optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật.",
  });

export const filterGuestQuerySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  group_id: optionalUuidField("Nhóm khách mời không hợp lệ!"),
  rsvp_status: z
    .enum(["pending", "accepted", "attending", "declined"], {
      error: "Trạng thái tham dự không hợp lệ!",
    })
    .optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const rsvpResponseSchema = z
  .object({
    rsvp_status: z.enum(["accepted", "attending", "declined"], {
      error: "Trạng thái tham dự không hợp lệ!",
    }),
    attending_count: z.coerce
      .number()
      .int("Số người tham dự không hợp lệ!")
      .min(0, "Số người tham dự không hợp lệ!")
      .max(20, "Số người tham dự không hợp lệ!")
      .optional(),
    dietary_note: z
      .string()
      .trim()
      .max(255, "Ghi chú ăn uống tối đa 255 ký tự.")
      .optional()
      .nullable(),
    wish_message: z.string().trim().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const isAttending =
      data.rsvp_status === "accepted" || data.rsvp_status === "attending";
    if (isAttending && data.attending_count !== undefined && data.attending_count < 1) {
      ctx.addIssue({
        code: "custom",
        path: ["attending_count"],
        message: "Số người tham dự tối thiểu là 1 khi xác nhận tham dự!",
      });
    }
  });

export const createGuestGroupSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  name: z
    .string()
    .trim()
    .min(1, "Tên nhóm khách mời không được để trống!")
    .max(100, "Tên nhóm khách mời tối đa 100 ký tự!"),
  side: z
    .enum(["groom", "bride", "both"], {
      error: "Phía gia đình không hợp lệ (groom, bride hoặc both)!",
    })
    .default("both"),
});

export const updateGuestGroupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tên nhóm khách mời không được để trống!")
      .max(100, "Tên nhóm khách mời tối đa 100 ký tự!")
      .optional(),
    side: z
      .enum(["groom", "bride", "both"], {
        error: "Phía gia đình không hợp lệ (groom, bride hoặc both)!",
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật nhóm.",
  });
