import AppError from "../utils/AppError.js";

export const createRateLimiter = ({
  windowMs = 60 * 1000,
  max = 60,
  message = "Bạn gửi quá nhiều yêu cầu, vui lòng thử lại sau ít phút.",
} = {}) => {
  const hits = new Map();

  const cleanup = (now) => {
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
  };

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 1000) {
      cleanup(now);
    }

    const clientIp =
      String(req.headers["x-forwarded-for"] || "")
        .split(",")[0]
        .trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      "unknown";

    const key = `${clientIp}:${req.baseUrl}${req.route?.path || req.path}`;
    const existing = hits.get(key);

    if (!existing || now >= existing.resetAt) {
      const resetAt = now + windowMs;
      hits.set(key, { count: 1, resetAt });
      res.setHeader("X-RateLimit-Limit", String(max));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - 1)));
      return next();
    }

    existing.count += 1;
    const remaining = Math.max(0, max - existing.count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (existing.count > max) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      return next(new AppError(message, 429));
    }

    return next();
  };
};

export const publicGuestReadRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 240,
  message:
    "Quá nhiều yêu cầu truy cập trang cưới công khai, vui lòng thử lại sau 1 phút.",
});

export const publicGuestRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: "Quá nhiều yêu cầu tới cổng khách mời, vui lòng thử lại sau 1 phút.",
});

export const publicPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: "Bạn đã thử mật khẩu quá nhiều lần, vui lòng thử lại sau 15 phút.",
});

export const noStoreHeaders = (req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, private"
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
};
