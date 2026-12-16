import { z } from "zod";

const optionalUuidField = (errorMessage) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val === "" || val === undefined ? null : val))
    .refine((val) => !val || z.string().uuid().safeParse(val).success, {
      message: errorMessage,
    });

const optionalTrimmedString = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val === "" || val === undefined ? null : val));

const chatMessageItemSchema = z.object({
  role: z.enum(["user", "assistant"], {
    error: "Vai trò tin nhắn phải là 'user' hoặc 'assistant'!",
  }),
  content: z
    .string()
    .trim()
    .min(1, "Nội dung tin nhắn không được để trống!")
    .max(4000, "Nội dung tin nhắn tối đa 4.000 ký tự!"),
});

/**
 * Chuẩn hóa hỗ trợ cả camelCase (weddingId/weddingSlug/sessionId) và snake_case (wedding_id/wedding_slug/session_id).
 */
const normalizeAliases = (raw = {}) => {
  if (!raw || typeof raw !== "object") return raw;
  return {
    ...raw,
    weddingId: raw.weddingId ?? raw.wedding_id,
    weddingSlug: raw.weddingSlug ?? raw.wedding_slug,
    sessionId: raw.sessionId ?? raw.session_id,
    guestId: raw.guestId ?? raw.guest_id,
  };
};

export const chatRequestSchema = z.preprocess(
  normalizeAliases,
  z
    .object({
      message: z
        .string()
        .trim()
        .min(1, "Nội dung tin nhắn không được để trống!")
        .max(4000, "Nội dung tin nhắn tối đa 4.000 ký tự!")
        .optional(),
      messages: z
        .array(chatMessageItemSchema)
        .min(1, "Cần ít nhất một tin nhắn!")
        .max(30, "Tối đa 30 tin nhắn trong một lượt gửi!")
        .optional(),
      weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
      weddingSlug: optionalTrimmedString,
      mode: z
        .enum(["owner", "guest"], {
          error: "Chế độ trò chuyện không hợp lệ (owner hoặc guest)!",
        })
        .optional(),
      provider: optionalTrimmedString,
      model: optionalTrimmedString,
      temperature: z.coerce.number().min(0).max(2).optional(),
      maxTokens: z.coerce.number().int().min(64).max(4096).optional(),
    })
    .refine(
      (data) => Boolean(data.message) || (Array.isArray(data.messages) && data.messages.length > 0),
      {
        message: "Vui lòng cung cấp 'message' hoặc danh sách 'messages'!",
      }
    )
);

export const sessionChatRequestSchema = z.preprocess(
  normalizeAliases,
  z.object({
    sessionId: optionalUuidField("sessionId phải là UUID hợp lệ!"),
    weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
    weddingSlug: optionalTrimmedString,
    guestId: optionalUuidField("guestId phải là UUID hợp lệ!"),
    mode: z
      .enum(["owner", "guest"], {
        error: "Chế độ trò chuyện không hợp lệ (owner hoặc guest)!",
      })
      .optional(),
    message: z
      .string()
      .trim()
      .min(1, "Nội dung tin nhắn không được để trống!")
      .max(4000, "Nội dung tin nhắn tối đa 4.000 ký tự!"),
    provider: optionalTrimmedString,
    model: optionalTrimmedString,
    temperature: z.coerce.number().min(0).max(2).optional(),
    maxTokens: z.coerce.number().int().min(64).max(4096).optional(),
  })
);

export const createSessionSchema = z.preprocess(
  normalizeAliases,
  z.object({
    weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
    weddingSlug: optionalTrimmedString,
    guestId: optionalUuidField("guestId phải là UUID hợp lệ!"),
    mode: z
      .enum(["owner", "guest"], {
        error: "Chế độ trò chuyện không hợp lệ (owner hoặc guest)!",
      })
      .optional(),
    title: z.string().trim().max(255).optional(),
  })
);

export const sessionQuerySchema = z.preprocess(
  normalizeAliases,
  z.object({
    weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
    mode: z.enum(["owner", "guest"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
);

export const promptQuerySchema = z.preprocess(
  normalizeAliases,
  z.object({
    weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
    weddingSlug: optionalTrimmedString,
    mode: z.enum(["owner", "guest"]).optional(),
  })
);

