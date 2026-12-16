import { z } from "zod";

const TABLE_SHAPES = ["round", "rectangle", "square", "oval", "long"];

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

const optionalMenuField = z
  .string()
  .trim()
  .max(255, "Tên thực đơn tối đa 255 ký tự!")
  .optional()
  .nullable()
  .transform((val) => (val === "" ? null : val));

export const createTableSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  name: z
    .string()
    .trim()
    .min(1, "Tên bàn không được để trống!")
    .max(50, "Tên bàn tối đa 50 ký tự!"),
  capacity: z.coerce
    .number()
    .int("Sức chứa bàn phải là số nguyên!")
    .min(1, "Sức chứa bàn tối thiểu là 1 ghế!")
    .max(100, "Sức chứa bàn tối đa là 100 ghế!"),
  shape: z
    .enum(TABLE_SHAPES, {
      error: "Hình dạng bàn không hợp lệ (round, rectangle, square, oval, long)!",
    })
    .default("round"),
  menu: optionalMenuField,
  pos_x: z.coerce
    .number()
    .finite("Tọa độ X không hợp lệ!")
    .default(0),
  pos_y: z.coerce
    .number()
    .finite("Tọa độ Y không hợp lệ!")
    .default(0),
});

export const updateTableSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Tên bàn không được để trống!")
      .max(50, "Tên bàn tối đa 50 ký tự!")
      .optional(),
    capacity: z.coerce
      .number()
      .int("Sức chứa bàn phải là số nguyên!")
      .min(1, "Sức chứa bàn tối thiểu là 1 ghế!")
      .max(100, "Sức chứa bàn tối đa là 100 ghế!")
      .optional(),
    shape: z
      .enum(TABLE_SHAPES, {
        error: "Hình dạng bàn không hợp lệ (round, rectangle, square, oval, long)!",
      })
      .optional(),
    menu: optionalMenuField,
    pos_x: z.coerce.number().finite("Tọa độ X không hợp lệ!").optional(),
    pos_y: z.coerce.number().finite("Tọa độ Y không hợp lệ!").optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật bàn tiệc.",
  });

export const updateTablePositionsSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  positions: z
    .array(
      z.object({
        id: z.string().uuid("ID bàn không hợp lệ!"),
        pos_x: z.coerce.number().finite("Tọa độ X không hợp lệ!"),
        pos_y: z.coerce.number().finite("Tọa độ Y không hợp lệ!"),
      })
    )
    .min(1, "Cần ít nhất một vị trí bàn để cập nhật!")
    .max(200, "Tối đa cập nhật 200 bàn mỗi lần!"),
});

export const assignSeatSchema = z.object({
  guest_id: z.string().uuid("ID khách mời không hợp lệ!"),
  seat_count: z.coerce
    .number()
    .int("Số ghế phải là số nguyên!")
    .min(1, "Số ghế tối thiểu là 1!")
    .max(20, "Số ghế tối đa là 20!")
    .optional(),
  move: z.boolean().default(false),
});

export const updateSeatAssignmentSchema = z
  .object({
    table_id: z.string().uuid("ID bàn đích không hợp lệ!").optional(),
    seat_count: z.coerce
      .number()
      .int("Số ghế phải là số nguyên!")
      .min(1, "Số ghế tối thiểu là 1!")
      .max(20, "Số ghế tối đa là 20!")
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường (table_id hoặc seat_count) để cập nhật chỗ ngồi.",
  });

export const unassignedGuestsQuerySchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  group_id: optionalUuidField("Nhóm khách mời không hợp lệ!"),
  rsvp_status: z
    .enum(["pending", "accepted", "attending", "declined"], {
      error: "Trạng thái tham dự không hợp lệ!",
    })
    .optional(),
  search: z.string().trim().optional(),
});

export const autoAssignSeatsSchema = z.object({
  wedding_id: z.string().uuid("Thông tin đám cưới không hợp lệ!"),
  group_id: optionalUuidField("Nhóm khách mời không hợp lệ!"),
  only_attending: z.boolean().default(false),
  include_declined: z.boolean().default(false),
  reset_existing: z.boolean().default(false),
});
