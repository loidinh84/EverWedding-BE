import { z } from "zod";
import { TASK_MILESTONES } from "../constants/taskTemplates.js";

export const ADMIN_USER_ROLES = ["couple", "guest", "admin"];
export const PHOTO_REPORT_ACTIONS = ["hide_photo", "delete_photo", "dismiss"];
export const FEEDBACK_STATUSES = ["open", "resolved"];

export const updateUserSchema = z
  .object({
    role: z
      .enum(ADMIN_USER_ROLES, {
        error: "Vai trò không hợp lệ (chỉ chấp nhận couple, guest hoặc admin)!",
      })
      .optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => data.role !== undefined || data.is_active !== undefined, {
    message: "Không có trường dữ liệu nào cần cập nhật.",
  });

export const rejectOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(255, "Lý do từ chối tối đa 255 ký tự!")
    .optional()
    .nullable(),
});

export const updateAiSettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    monthlyBudgetVnd: z.coerce
      .number({ error: "Ngân sách AI hàng tháng không hợp lệ!" })
      .min(0, "Ngân sách AI hàng tháng phải lớn hơn hoặc bằng 0!")
      .optional(),
    dailyTokenLimit: z.coerce
      .number({ error: "Hạn mức token ngày không hợp lệ!" })
      .int("Hạn mức token ngày phải là số nguyên!")
      .min(0, "Hạn mức token ngày phải lớn hơn hoặc bằng 0!")
      .optional(),
    reason: z
      .string()
      .trim()
      .max(255, "Lý do tạm ngưng tối đa 255 ký tự!")
      .optional()
      .nullable(),
  })
  .refine(
    (data) =>
      data.enabled !== undefined ||
      data.monthlyBudgetVnd !== undefined ||
      data.dailyTokenLimit !== undefined ||
      data.reason !== undefined,
    { message: "Cần ít nhất một cấu hình AI để cập nhật." }
  );

export const resolveAdminPhotoReportSchema = z.object({
  action: z.enum(PHOTO_REPORT_ACTIONS, {
    error:
      "Hành động kiểm duyệt không hợp lệ (chỉ hỗ trợ hide_photo, delete_photo hoặc dismiss)!",
  }),
});

export const updateFeedbackSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES, {
    error: "Trạng thái phản hồi không hợp lệ (open hoặc resolved)!",
  }),
  admin_note: z
    .string()
    .trim()
    .max(1000, "Ghi chú quản trị tối đa 1000 ký tự!")
    .optional()
    .nullable(),
});

export const createInvitationTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên mẫu thiệp cưới.")
    .max(255, "Tên mẫu thiệp tối đa 255 ký tự!"),
  preview_url: z.string().trim().max(255).optional().nullable(),
  layout_config: z.record(z.string(), z.unknown()).optional(),
  theme: z.string().trim().max(50).optional(),
  font: z.string().trim().max(100).optional(),
  primaryColor: z.string().trim().max(30).optional(),
  tier: z.string().trim().max(20).optional(),
  is_active: z.boolean().optional(),
});

export const updateInvitationTemplateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tên mẫu thiệp không được để trống.")
      .max(255, "Tên mẫu thiệp tối đa 255 ký tự!")
      .optional(),
    preview_url: z.string().trim().max(255).optional().nullable(),
    layout_config: z.record(z.string(), z.unknown()).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật mẫu thiệp.",
  });

export const createBudgetTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên hạng mục ngân sách.")
    .max(100, "Tên hạng mục tối đa 100 ký tự!"),
  suggested_percent: z.coerce
    .number({ error: "Tỉ lệ đề xuất không hợp lệ!" })
    .min(0, "Tỉ lệ đề xuất phải nằm trong khoảng 0% đến 100%.")
    .max(100, "Tỉ lệ đề xuất phải nằm trong khoảng 0% đến 100%."),
});

export const updateBudgetTemplateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tên hạng mục không được để trống.")
      .max(100, "Tên hạng mục tối đa 100 ký tự!")
      .optional(),
    suggested_percent: z.coerce
      .number({ error: "Tỉ lệ đề xuất không hợp lệ!" })
      .min(0, "Tỉ lệ đề xuất phải từ 0% đến 100%.")
      .max(100, "Tỉ lệ đề xuất phải từ 0% đến 100%.")
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật hạng mục ngân sách mẫu.",
  });

export const createTaskTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên bộ mẫu công việc.")
    .max(255, "Tên bộ mẫu tối đa 255 ký tự!"),
  milestone: z.enum(TASK_MILESTONES, {
    error:
      "Mốc thời gian không hợp lệ (chỉ chấp nhận 12m, 6m, 3m, 1m, 1w hoặc wedding_day).",
  }),
});

export const addTaskTemplateItemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên đầu việc mẫu.")
    .max(255, "Tên đầu việc tối đa 255 ký tự!"),
  offset_days: z.coerce
    .number({ error: "Số ngày chênh lệch không hợp lệ!" })
    .int("Số ngày chênh lệch phải là số nguyên!")
    .min(-730, "Số ngày chênh lệch không được nhỏ hơn -730.")
    .max(365, "Số ngày chênh lệch không được lớn hơn 365."),
  category: z.string().trim().max(50).optional().nullable(),
});

export const createServiceCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên danh mục dịch vụ.")
    .max(100, "Tên danh mục tối đa 100 ký tự!"),
  icon: z.string().trim().max(50).optional().nullable(),
});

export const updateServiceCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tên danh mục không được để trống.")
      .max(100, "Tên danh mục tối đa 100 ký tự!")
      .optional(),
    icon: z.string().trim().max(50).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật danh mục dịch vụ.",
  });

export const upsertSystemSettingSchema = z.object({
  value: z
    .union([z.string(), z.number(), z.boolean()])
    .transform((val) => String(val).trim())
    .refine((val) => val.length <= 255, {
      message: "Giá trị cấu hình không được vượt quá 255 ký tự.",
    }),
});
