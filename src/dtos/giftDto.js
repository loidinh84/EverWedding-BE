import { z } from "zod";

const GIFT_STATUSES = ["pending", "confirmed"];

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

const moneyField = (label) =>
  z.coerce
    .number()
    .finite(`${label} không hợp lệ!`)
    .min(0, `${label} không được âm!`)
    .max(999999999999999, `${label} vượt quá giới hạn cho phép!`);

const positiveMoneyField = (label) =>
  z.coerce
    .number()
    .finite(`${label} không hợp lệ!`)
    .positive(`${label} phải lớn hơn 0!`)
    .max(999999999999999, `${label} vượt quá giới hạn cho phép!`);

export const createGiftSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  guest_id: optionalUuidField("Khách mời không hợp lệ!"),
  giver_name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên người gửi quà mừng.")
    .max(255, "Tên người gửi tối đa 255 ký tự."),
  amount: positiveMoneyField("Số tiền mừng"),
  message: z
    .string()
    .trim()
    .max(1000, "Lời chúc tối đa 1000 ký tự.")
    .optional()
    .nullable(),
  status: z
    .enum(GIFT_STATUSES, {
      error: "Trạng thái quà mừng không hợp lệ (pending hoặc confirmed)!",
    })
    .default("confirmed"),
});

export const updateGiftSchema = z
  .object({
    giver_name: z
      .string()
      .trim()
      .min(1, "Tên người gửi không được để trống.")
      .max(255, "Tên người gửi tối đa 255 ký tự.")
      .optional(),
    amount: positiveMoneyField("Số tiền mừng").optional(),
    message: z
      .string()
      .trim()
      .max(1000, "Lời chúc tối đa 1000 ký tự.")
      .optional()
      .nullable(),
    status: z
      .enum(GIFT_STATUSES, {
        error: "Trạng thái quà mừng không hợp lệ (pending hoặc confirmed)!",
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật khoản mừng cưới.",
  });

export const publicGiftSchema = z.object({
  giver_name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên người gửi quà mừng.")
    .max(255, "Tên người gửi tối đa 255 ký tự."),
  amount: positiveMoneyField("Số tiền mừng"),
  message: z
    .string()
    .trim()
    .max(1000, "Lời chúc tối đa 1000 ký tự.")
    .optional()
    .nullable(),
});

export const bankAccountSchema = z.object({
  id: optionalUuidField("ID tài khoản ngân hàng không hợp lệ!"),
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  bank_code: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập mã ngân hàng hợp lệ.")
    .max(20, "Mã ngân hàng tối đa 20 ký tự.")
    .regex(/^[A-Za-z0-9]+$/, "Mã ngân hàng chỉ gồm chữ và số."),
  account_number: z
    .string()
    .trim()
    .min(4, "Số tài khoản tối thiểu 4 ký tự.")
    .max(30, "Số tài khoản tối đa 30 ký tự.")
    .regex(/^[A-Za-z0-9]+$/, "Số tài khoản chỉ gồm chữ và số."),
  account_name: z
    .string()
    .trim()
    .min(2, "Vui lòng nhập tên chủ tài khoản.")
    .max(255, "Tên chủ tài khoản tối đa 255 ký tự."),
  is_enabled: z.boolean().default(true),
});
