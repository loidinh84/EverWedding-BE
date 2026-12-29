import { z } from "zod";
import { validateAndNormalizePhone } from "../utils/phoneValidator.js";
import {
  CONTRACT_STATUSES,
  VENDOR_STATUSES,
} from "../constants/serviceCategories.js";

const ACCEPTED_PAYMENT_STATUSES = ["unpaid", "deposit", "paid", "partial"];

const phoneField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val, ctx) => {
    if (val === undefined) return undefined;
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
  .transform((val) => {
    if (val === undefined) return undefined;
    return val === "" ? null : val;
  })
  .refine((val) => !val || z.string().email().safeParse(val).success, {
    message: "Email không hợp lệ!",
  });

const optionalUuidField = (errorMessage) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => {
      if (val === undefined) return undefined;
      return val === "" ? null : val;
    })
    .refine((val) => !val || z.string().uuid().safeParse(val).success, {
      message: errorMessage,
    });

const optionalDateField = (label) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => {
      if (val === undefined) return undefined;
      return val === "" ? null : val;
    })
    .refine((val) => !val || !Number.isNaN(new Date(val).getTime()), {
      message: `${label} không hợp lệ!`,
    });

const optionalHttpUrlField = z
  .string()
  .trim()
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
    { message: "Đường dẫn hợp đồng phải bắt đầu bằng http:// hoặc https://!" }
  );

const moneyField = (label) =>
  z.coerce
    .number()
    .finite(`${label} không hợp lệ!`)
    .min(0, `${label} không được âm!`)
    .max(999999999999999, `${label} vượt quá giới hạn cho phép!`);

const optionalPaymentStatusField = z
  .enum(ACCEPTED_PAYMENT_STATUSES, {
    error: "Trạng thái thanh toán không hợp lệ (unpaid, deposit hoặc paid)!",
  })
  .transform((val) => (val === "partial" ? "deposit" : val))
  .optional();

export const contractPayloadSchema = z.object({
  contract_code: z
    .string()
    .trim()
    .max(80, "Mã hợp đồng tối đa 80 ký tự!")
    .optional()
    .nullable(),
  signed_date: optionalDateField("Ngày ký hợp đồng"),
  contract_value: moneyField("Giá trị hợp đồng").optional(),
  deposit_amount: moneyField("Số tiền đặt cọc").optional(),
  deposit_due_date: optionalDateField("Hạn đặt cọc"),
  final_due_date: optionalDateField("Hạn thanh toán cuối"),
  contract_url: optionalHttpUrlField,
  contact_person: z
    .string()
    .trim()
    .max(120, "Tên người phụ trách tối đa 120 ký tự!")
    .optional()
    .nullable(),
  terms: z
    .string()
    .trim()
    .max(2000, "Điều khoản hợp đồng tối đa 2000 ký tự!")
    .optional()
    .nullable(),
  status: z
    .enum(CONTRACT_STATUSES, {
      error:
        "Trạng thái hợp đồng không hợp lệ (draft, negotiating, signed, completed, cancelled)!",
    })
    .optional(),
});

export const createServiceCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tên danh mục dịch vụ không được để trống!")
    .max(100, "Tên danh mục dịch vụ tối đa 100 ký tự!"),
  icon: z
    .string()
    .trim()
    .max(50, "Tên biểu tượng tối đa 50 ký tự!")
    .optional()
    .nullable(),
});

export const createVendorSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  service_category_id: optionalUuidField("Danh mục dịch vụ không hợp lệ!"),
  name: z
    .string()
    .trim()
    .min(1, "Tên nhà cung cấp không được để trống!")
    .max(255, "Tên nhà cung cấp tối đa 255 ký tự!"),
  phone: phoneField,
  email: emailField,
  address: z
    .string()
    .trim()
    .max(255, "Địa chỉ tối đa 255 ký tự!")
    .optional()
    .nullable(),
  note: z
    .string()
    .trim()
    .max(3000, "Ghi chú tối đa 3000 ký tự!")
    .optional()
    .nullable(),
  status: z
    .enum(VENDOR_STATUSES, {
      error:
        "Trạng thái nhà cung cấp không hợp lệ (considering, contacted, booked, completed, cancelled)!",
    })
    .default("considering"),
  contract: contractPayloadSchema.optional().nullable(),
});

export const updateVendorSchema = z
  .object({
    service_category_id: optionalUuidField("Danh mục dịch vụ không hợp lệ!"),
    name: z
      .string()
      .trim()
      .min(1, "Tên nhà cung cấp không được để trống!")
      .max(255, "Tên nhà cung cấp tối đa 255 ký tự!")
      .optional(),
    phone: phoneField,
    email: emailField,
    address: z
      .string()
      .trim()
      .max(255, "Địa chỉ tối đa 255 ký tự!")
      .optional()
      .nullable(),
    note: z
      .string()
      .trim()
      .max(3000, "Ghi chú tối đa 3000 ký tự!")
      .optional()
      .nullable(),
    status: z
      .enum(VENDOR_STATUSES, {
        error:
          "Trạng thái nhà cung cấp không hợp lệ (considering, contacted, booked, completed, cancelled)!",
      })
      .optional(),
    contract: contractPayloadSchema.optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật nhà cung cấp.",
  });

export const filterVendorQuerySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  service_category_id: optionalUuidField("Danh mục dịch vụ không hợp lệ!"),
  status: z
    .enum(VENDOR_STATUSES, {
      error:
        "Trạng thái nhà cung cấp không hợp lệ (considering, contacted, booked, completed, cancelled)!",
    })
    .optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const upsertVendorContractSchema = contractPayloadSchema.refine(
  (data) => Object.keys(data).length > 0,
  {
    message: "Cần ít nhất một trường thông tin hợp đồng để lưu.",
  }
);

export const createVendorPaymentSchema = z.object({
  category_id: optionalUuidField("Danh mục ngân sách không hợp lệ!"),
  title: z
    .string()
    .trim()
    .min(1, "Tên đợt thanh toán/đặt cọc không được để trống!")
    .max(255, "Tên đợt thanh toán tối đa 255 ký tự!"),
  estimated_amount: moneyField("Số tiền dự kiến").default(0),
  actual_amount: moneyField("Số tiền thực tế").default(0),
  paid_amount: moneyField("Số tiền đã thanh toán").default(0),
  due_date: optionalDateField("Hạn thanh toán"),
  payment_status: optionalPaymentStatusField,
});

export const updateVendorPaymentSchema = z
  .object({
    category_id: optionalUuidField("Danh mục ngân sách không hợp lệ!"),
    title: z
      .string()
      .trim()
      .min(1, "Tên đợt thanh toán không được để trống!")
      .max(255, "Tên đợt thanh toán tối đa 255 ký tự!")
      .optional(),
    estimated_amount: moneyField("Số tiền dự kiến").optional(),
    actual_amount: moneyField("Số tiền thực tế").optional(),
    paid_amount: moneyField("Số tiền đã thanh toán").optional(),
    due_date: optionalDateField("Hạn thanh toán"),
    payment_status: optionalPaymentStatusField,
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật đợt thanh toán.",
  });

export const vendorRemindersQuerySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  days: z.coerce.number().int().min(1).max(365).default(14),
  include_overdue: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((val) => val !== false && val !== "false")
    .default(true),
});

export const notifyVendorRemindersSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  days: z.coerce.number().int().min(1).max(365).default(7),
});
