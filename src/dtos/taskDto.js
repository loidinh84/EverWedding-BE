import { z } from "zod";
import {
  TASK_MILESTONES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "../constants/taskTemplates.js";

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

const optionalDateField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => {
    if (val === undefined) return undefined;
    return val === "" ? null : val;
  })
  .refine((val) => !val || !Number.isNaN(new Date(val).getTime()), {
    message: "Ngày hết hạn không hợp lệ!",
  });

export const initTasksSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  milestones: z
    .array(
      z.enum(TASK_MILESTONES, {
        error: "Mốc thời gian không hợp lệ (12m, 6m, 3m, 1m, 1w, wedding_day)!",
      })
    )
    .optional(),
});

export const createTaskSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  assignee_id: optionalUuidField("Người phụ trách không hợp lệ!"),
  vendor_id: optionalUuidField("Nhà cung cấp không hợp lệ!"),
  title: z
    .string()
    .trim()
    .min(1, "Tiêu đề công việc không được để trống!")
    .max(255, "Tiêu đề công việc tối đa 255 ký tự!"),
  description: z
    .string()
    .trim()
    .max(3000, "Mô tả công việc tối đa 3000 ký tự!")
    .optional()
    .nullable(),
  due_date: optionalDateField,
  priority: z
    .enum(TASK_PRIORITIES, {
      error: "Mức độ ưu tiên không hợp lệ (low, medium hoặc high)!",
    })
    .default("medium"),
  status: z
    .enum([...TASK_STATUSES, "doing"], {
      error: "Trạng thái công việc không hợp lệ (todo, in_progress hoặc done)!",
    })
    .transform((val) => (val === "doing" ? "in_progress" : val))
    .default("todo"),
  category: z
    .string()
    .trim()
    .max(50, "Nhóm công việc tối đa 50 ký tự!")
    .optional()
    .nullable(),
});

export const updateTaskSchema = z
  .object({
    assignee_id: optionalUuidField("Người phụ trách không hợp lệ!"),
    vendor_id: optionalUuidField("Nhà cung cấp không hợp lệ!"),
    title: z
      .string()
      .trim()
      .min(1, "Tiêu đề công việc không được để trống!")
      .max(255, "Tiêu đề công việc tối đa 255 ký tự!")
      .optional(),
    description: z
      .string()
      .trim()
      .max(3000, "Mô tả công việc tối đa 3000 ký tự!")
      .optional()
      .nullable(),
    due_date: optionalDateField,
    priority: z
      .enum(TASK_PRIORITIES, {
        error: "Mức độ ưu tiên không hợp lệ (low, medium hoặc high)!",
      })
      .optional(),
    status: z
      .enum([...TASK_STATUSES, "doing"], {
        error: "Trạng thái công việc không hợp lệ (todo, in_progress hoặc done)!",
      })
      .transform((val) => (val === "doing" ? "in_progress" : val))
      .optional(),
    category: z
      .string()
      .trim()
      .max(50, "Nhóm công việc tối đa 50 ký tự!")
      .optional()
      .nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật công việc.",
  });

export const filterTaskQuerySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  status: z
    .enum([...TASK_STATUSES, "doing"], {
      error: "Trạng thái công việc không hợp lệ (todo, in_progress hoặc done)!",
    })
    .transform((val) => (val === "doing" ? "in_progress" : val))
    .optional(),
  priority: z
    .enum(TASK_PRIORITIES, {
      error: "Mức độ ưu tiên không hợp lệ (low, medium hoặc high)!",
    })
    .optional(),
  category: z.string().trim().optional(),
  assignee_id: optionalUuidField("Người phụ trách không hợp lệ!"),
  vendor_id: optionalUuidField("Nhà cung cấp không hợp lệ!"),
  milestone: z
    .enum([...TASK_MILESTONES, "unscheduled"], {
      error: "Mốc thời gian không hợp lệ!",
    })
    .optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
