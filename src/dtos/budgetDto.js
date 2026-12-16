import { z } from "zod";

const PAYMENT_STATUSES = ["unpaid", "partial", "paid"];
const BUDGET_TIERS = ["economy", "standard", "luxury"];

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

const optionalDateField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val === "" ? null : val))
  .refine((val) => !val || !Number.isNaN(new Date(val).getTime()), {
    message: "Ngày đến hạn không hợp lệ!",
  });

const moneyField = (label) =>
  z.coerce
    .number()
    .finite(`${label} không hợp lệ!`)
    .min(0, `${label} không được âm!`)
    .max(999999999999999, `${label} vượt quá giới hạn cho phép!`);

export const updateTotalBudgetSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  total_budget: moneyField("Tổng ngân sách"),
});

export const initBudgetCategoriesSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  total_budget: moneyField("Tổng ngân sách").optional(),
  tier: z
    .enum(BUDGET_TIERS, {
      error: "Gói phân bổ không hợp lệ (economy, standard hoặc luxury)!",
    })
    .default("standard"),
});

export const createBudgetCategorySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  name: z
    .string()
    .trim()
    .min(1, "Tên danh mục ngân sách không được để trống!")
    .max(100, "Tên danh mục ngân sách tối đa 100 ký tự!"),
  planned_amount: moneyField("Hạn mức dự kiến").default(0),
});

export const updateBudgetCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tên danh mục ngân sách không được để trống!")
      .max(100, "Tên danh mục ngân sách tối đa 100 ký tự!")
      .optional(),
    planned_amount: moneyField("Hạn mức dự kiến").optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật danh mục ngân sách.",
  });

export const createExpenseSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  category_id: z.string().uuid("Danh mục ngân sách không hợp lệ!"),
  vendor_id: optionalUuidField("Nhà cung cấp không hợp lệ!"),
  title: z
    .string()
    .trim()
    .min(1, "Tên khoản chi không được để trống!")
    .max(255, "Tên khoản chi tối đa 255 ký tự!"),
  estimated_amount: moneyField("Chi phí dự kiến").default(0),
  actual_amount: moneyField("Chi phí thực tế").default(0),
  paid_amount: moneyField("Số tiền đã thanh toán").default(0),
  due_date: optionalDateField,
  payment_status: z
    .enum(PAYMENT_STATUSES, {
      error: "Trạng thái thanh toán không hợp lệ (unpaid, partial hoặc paid)!",
    })
    .optional(),
});

export const updateExpenseSchema = z
  .object({
    category_id: z.string().uuid("Danh mục ngân sách không hợp lệ!").optional(),
    vendor_id: optionalUuidField("Nhà cung cấp không hợp lệ!"),
    title: z
      .string()
      .trim()
      .min(1, "Tên khoản chi không được để trống!")
      .max(255, "Tên khoản chi tối đa 255 ký tự!")
      .optional(),
    estimated_amount: moneyField("Chi phí dự kiến").optional(),
    actual_amount: moneyField("Chi phí thực tế").optional(),
    paid_amount: moneyField("Số tiền đã thanh toán").optional(),
    due_date: optionalDateField,
    payment_status: z
      .enum(PAYMENT_STATUSES, {
        error: "Trạng thái thanh toán không hợp lệ (unpaid, partial hoặc paid)!",
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật khoản chi.",
  });

export const filterExpenseQuerySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  category_id: optionalUuidField("Danh mục ngân sách không hợp lệ!"),
  vendor_id: optionalUuidField("Nhà cung cấp không hợp lệ!"),
  payment_status: z
    .enum(PAYMENT_STATUSES, {
      error: "Trạng thái thanh toán không hợp lệ (unpaid, partial hoặc paid)!",
    })
    .optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
