import prisma from "../config/db.js";
import { maskEmail, maskPhone } from "./piiSanitizer.js";

const REDACTED_KEYS = new Set([
  "password",
  "password_hash",
  "currentpassword",
  "newpassword",
  "token",
  "invite_token",
  "invitetoken",
  "resettoken",
  "secret",
  "authorization",
]);

const sanitizeAuditPayload = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (depth > 5) return "[TRUNCATED]";

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeAuditPayload(item, depth + 1));
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "object") {
    const result = {};
    for (const [key, val] of Object.entries(value)) {
      const lower = key.toLowerCase();
      if (REDACTED_KEYS.has(lower)) {
        result[key] = "[REDACTED]";
      } else if (lower === "email" && typeof val === "string") {
        result[key] = maskEmail(val);
      } else if (lower === "phone" && typeof val === "string") {
        result[key] = maskPhone(val);
      } else {
        result[key] = sanitizeAuditPayload(val, depth + 1);
      }
    }
    return result;
  }

  return value;
};

export const recordAuditLog = async ({
  actorId = null,
  action,
  entityType,
  entityId = null,
  oldValue = undefined,
  newValue = undefined,
  tx = null,
}) => {
  if (!action || !entityType) return null;
  const client = tx || prisma;

  try {
    return await client.audit_logs.create({
      data: {
        actor_id: actorId || null,
        action: String(action).trim().slice(0, 50),
        entity_type: String(entityType).trim().slice(0, 50),
        entity_id: entityId || null,
        old_value:
          oldValue !== undefined && oldValue !== null
            ? sanitizeAuditPayload(oldValue)
            : undefined,
        new_value:
          newValue !== undefined && newValue !== null
            ? sanitizeAuditPayload(newValue)
            : undefined,
      },
    });
  } catch {
    return null;
  }
};

export default recordAuditLog;
