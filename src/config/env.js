const REQUIRED_ENV_VARS = ["DATABASE_URL", "JWT_SECRET", "JWT_RESET_SECRET"];

export function isProduction() {
  return process.env.NODE_ENV === "production";
}

export function getPort() {
  const parsed = Number.parseInt(process.env.PORT || "5000", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5000;
}

export function getHost() {
  return String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0";
}

export function getPublicApiUrl() {
  return String(
    process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || ""
  )
    .trim()
    .replace(/\/+$/, "");
}

export function getAllowedCorsOrigins() {
  const raw = [process.env.CORS_ORIGINS || "", process.env.FRONTEND_URL || ""]
    .filter(Boolean)
    .join(",");

  const origins = raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return [...new Set(origins)];
}

export function isNeonSslDatabaseUrl(databaseUrl = process.env.DATABASE_URL) {
  const url = String(databaseUrl || "");
  return /sslmode=(require|verify-ca|verify-full)/i.test(url);
}

export function validateEnv() {
  const missing = REQUIRED_ENV_VARS.filter(
    (key) => !String(process.env[key] || "").trim()
  );

  if (missing.length > 0) {
    const message = `Thiếu biến môi trường bắt buộc: ${missing.join(", ")}`;
    if (isProduction()) {
      throw new Error(message);
    }
    console.warn(`[ENV] ${message}`);
  }

  if (isProduction() && !isNeonSslDatabaseUrl()) {
    console.warn(
      "[ENV] DATABASE_URL chưa bật sslmode=require cho kết nối PostgreSQL Cloud/Neon."
    );
  }

  if (isProduction() && getAllowedCorsOrigins().length === 0) {
    console.warn(
      "[ENV] CORS_ORIGINS / FRONTEND_URL chưa được cấu hình cho môi trường production."
    );
  }
}
