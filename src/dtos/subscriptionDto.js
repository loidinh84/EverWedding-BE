import { z } from "zod";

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

export const activateFreePlanSchema = z.object({
  cycleId: z
    .enum(["event", "lifetime"], {
      error: "Chu kỳ thanh toán không hợp lệ (event hoặc lifetime).",
    })
    .default("event"),
  weddingId: optionalUuidField("Thông tin đám cưới không hợp lệ!"),
});

export const createOrderSchema = z.object({
  planId: z.enum(["pro", "vip"], {
    error: "Vui lòng chọn gói Pro hoặc VIP để tạo đơn nâng cấp.",
  }),
  cycleId: z
    .enum(["event", "lifetime"], {
      error: "Chu kỳ thanh toán không hợp lệ (event hoặc lifetime).",
    })
    .default("event"),
  promoCode: z
    .string()
    .trim()
    .max(30, "Mã ưu đãi tối đa 30 ký tự.")
    .optional()
    .nullable(),
  weddingId: optionalUuidField("Thông tin đám cưới không hợp lệ!"),
});
