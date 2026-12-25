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

export const executeAiToolSchema = z.preprocess(
  (raw = {}) => {
    const base = normalizeAliases(raw);
    return {
      ...base,
      toolName: raw?.toolName ?? raw?.tool_name,
      toolLogId: raw?.toolLogId ?? raw?.tool_log_id,
      confirmedByUser: raw?.confirmedByUser ?? raw?.confirmed_by_user,
    };
  },
  z.object({
    toolName: z
      .string()
      .trim()
      .min(1, "Vui lòng chỉ định tên công cụ (toolName)!"),
    input: z.record(z.string(), z.any()).default({}),
    weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
    weddingSlug: optionalTrimmedString,
    sessionId: optionalUuidField("sessionId phải là UUID hợp lệ!"),
    toolLogId: optionalUuidField("toolLogId phải là UUID hợp lệ!"),
    confirmedByUser: z.boolean().default(false),
    action: z.enum(["execute", "cancel"]).default("execute"),
    mode: z.enum(["owner", "guest"]).optional(),
  })
);

export const toolLogsQuerySchema = z.preprocess(
  normalizeAliases,
  z.object({
    weddingId: optionalUuidField("weddingId phải là UUID hợp lệ!"),
    sessionId: optionalUuidField("sessionId phải là UUID hợp lệ!"),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
);

export const promptListQuerySchema = z.object({
  mode: z.enum(["owner", "guest"]).optional(),
});

export const createPromptSchema = z.object({
  mode: z.enum(["owner", "guest"], {
    error: "Chế độ prompt phải là 'owner' hoặc 'guest'!",
  }),
  content: z
    .string()
    .trim()
    .min(5, "Nội dung System Prompt cần tối thiểu 5 ký tự!")
    .max(8000, "Nội dung System Prompt tối đa 8.000 ký tự!"),
  activate: z.boolean().default(true),
});

export const knowledgeQuerySchema = z.object({
  category: optionalTrimmedString,
  mode: z.enum(["all", "owner", "guest"]).optional(),
  search: optionalTrimmedString,
});

export const createKnowledgeSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Tiêu đề tri thức cần tối thiểu 3 ký tự!")
    .max(255, "Tiêu đề tri thức tối đa 255 ký tự!"),
  category: z.string().trim().min(1).max(50).default("faq"),
  mode: z.enum(["all", "owner", "guest"]).default("all"),
  keywords: z.string().trim().max(1000).default(""),
  content: z
    .string()
    .trim()
    .min(10, "Nội dung tri thức cần tối thiểu 10 ký tự!")
    .max(6000, "Nội dung tri thức tối đa 6.000 ký tự!"),
  is_active: z.boolean().default(true),
});

export const updateKnowledgeSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Tiêu đề tri thức cần tối thiểu 3 ký tự!")
      .max(255, "Tiêu đề tri thức tối đa 255 ký tự!")
      .optional(),
    category: z.string().trim().min(1).max(50).optional(),
    mode: z.enum(["all", "owner", "guest"]).optional(),
    keywords: z.string().trim().max(1000).optional(),
    content: z
      .string()
      .trim()
      .min(10, "Nội dung tri thức cần tối thiểu 10 ký tự!")
      .max(6000, "Nội dung tri thức tối đa 6.000 ký tự!")
      .optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Cần ít nhất một trường để cập nhật tài liệu tri thức!",
  });

export const searchKnowledgeSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập từ khóa hoặc câu hỏi cần tìm kiếm!")
    .max(500),
  mode: z.enum(["owner", "guest"]).default("owner"),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});

export const exportJsonlQuerySchema = z.object({
  mode: z.enum(["all", "owner", "guest"]).default("all"),
  includeKnowledge: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v !== false && v !== "false")
    .default(true),
  includeConversations: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v !== false && v !== "false")
    .default(true),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

