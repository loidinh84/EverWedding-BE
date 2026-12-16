import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Luôn nạp đúng EverWedding-BE/.env dù chạy từ thư mục gốc hay thư mục BE
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const toPositiveNumber = (value, fallback) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
};

/**
 * Cấu hình trung tâm cho dịch vụ Chatbot AI EverWedding (EW-75).
 * Hỗ trợ các nhà cung cấp tương thích chuẩn OpenAI Chat Completions (Groq / OpenAI / Gemini).
 */
const aiConfig = {
  defaultProvider: (process.env.AI_PROVIDER || "openai").trim().toLowerCase(),

  openai: {
    apiKey: (
      process.env.OPENAI_API_KEY ||
      process.env.GROQ_API_KEY ||
      process.env.LLM_API_KEY ||
      ""
    ).trim(),
    defaultModel: (
      process.env.OPENAI_MODEL ||
      process.env.LLM_MODEL ||
      "openai/gpt-oss-120b"
    ).trim(),
    baseUrl: (
      process.env.OPENAI_BASE_URL ||
      process.env.LLM_BASE_URL ||
      "https://api.groq.com/openai/v1"
    )
      .trim()
      .replace(/\/+$/, ""),
  },

  defaults: {
    temperature: toPositiveNumber(process.env.AI_TEMPERATURE, 0.7),
    maxTokens: toPositiveNumber(process.env.AI_MAX_TOKENS, 1024),
    topP: 0.95,
    timeoutMs: toPositiveNumber(process.env.AI_TIMEOUT_MS, 15000),
    maxHistoryMessages: toPositiveNumber(process.env.AI_MAX_HISTORY, 6),
  },

  // Chi phí ước tính mỗi 1 triệu token (USD) phục vụ ghi nhận llm_usage_logs.cost
  pricingPerMillionTokens: {
    inputUsd: 0.15,
    outputUsd: 0.6,
  },
};

export const estimateLlmCostUsd = (inputTokens = 0, outputTokens = 0) => {
  const inCost =
    (Math.max(0, Number(inputTokens) || 0) / 1_000_000) *
    aiConfig.pricingPerMillionTokens.inputUsd;
  const outCost =
    (Math.max(0, Number(outputTokens) || 0) / 1_000_000) *
    aiConfig.pricingPerMillionTokens.outputUsd;
  return Math.round((inCost + outCost) * 10000) / 10000;
};

export default aiConfig;

