import nodemailer from "nodemailer";
import prisma from "../config/db.js";
import AppError from "../utils/AppError.js";
import { maskEmail } from "../utils/piiSanitizer.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const sanitizeUrl = (value = "") => {
  const trimmed = String(value || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
};

const replaceGuestTokens = (text = "", { guestName, coupleNames, rsvpUrl, invitationUrl }) =>
  String(text || "")
    .replace(/\{\{\s*guest_name\s*\}\}/gi, guestName || "Quý khách")
    .replace(/\{\{\s*couple_names?\s*\}\}/gi, coupleNames || "EverWedding")
    .replace(/\{\{\s*rsvp_url\s*\}\}/gi, rsvpUrl || "")
    .replace(/\{\{\s*invitation_url\s*\}\}/gi, invitationUrl || "");

const getSmtpTimeoutMs = () => {
  const configured = Number(process.env.SMTP_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 2000 ? configured : 5000;
};

export const createGmailTransporter = () => {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpUser || !smtpPass) {
    throw new AppError(
      "Chưa cấu hình SMTP_USER / SMTP_PASS trong .env của Backend",
      500
    );
  }

  const smtpTimeoutMs = getSmtpTimeoutMs();

  return nodemailer.createTransport({
    service: "gmail",
    connectionTimeout: smtpTimeoutMs,
    greetingTimeout: Math.min(smtpTimeoutMs, 4500),
    socketTimeout: smtpTimeoutMs + 2000,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });
};

export async function sendWeddingEmail({
  wedding,
  features,
  payload = {},
  actorId = null,
  transporter: customTransporter = null,
}) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!customTransporter && (!smtpUser || !smtpPass)) {
    throw new AppError(
      "Chưa cấu hình SMTP_USER / SMTP_PASS trong .env của Backend",
      500
    );
  }

  const dbGuests = await prisma.guests.findMany({
    where: { wedding_id: wedding.id },
    select: {
      id: true,
      full_name: true,
      email: true,
      invite_token: true,
    },
  });

  const guestByEmail = new Map();
  for (const g of dbGuests) {
    const email = String(g.email || "").trim().toLowerCase();
    if (EMAIL_REGEX.test(email) && !guestByEmail.has(email)) {
      guestByEmail.set(email, {
        id: g.id,
        fullName: String(g.full_name || "").trim(),
        inviteToken: String(g.invite_token || "").trim(),
      });
    }
  }

  const featureGuestList = Array.isArray(features?.collect_contacts?.guestList)
    ? features.collect_contacts.guestList
    : [];
  for (const g of featureGuestList) {
    const email = String(g.email || "").trim().toLowerCase();
    if (EMAIL_REGEX.test(email) && !guestByEmail.has(email)) {
      const fullName = [g.lastName, g.firstName].filter(Boolean).join(" ").trim() || String(g.fullName || "").trim();
      guestByEmail.set(email, {
        id: g.id || null,
        fullName,
        inviteToken: String(g.inviteToken || "").trim(),
      });
    }
  }

  const featureSubmissions = Array.isArray(features?.collect_contacts?.submissions)
    ? features.collect_contacts.submissions
    : [];
  for (const s of featureSubmissions) {
    const email = String(s.email || "").trim().toLowerCase();
    if (EMAIL_REGEX.test(email) && !guestByEmail.has(email)) {
      guestByEmail.set(email, {
        id: s.guestId || null,
        fullName: String(s.name || "").trim(),
        inviteToken: "",
      });
    }
  }

  let targetEmails = [];
  if (Array.isArray(payload.recipients) && payload.recipients.length > 0) {
    targetEmails = Array.from(
      new Set(
        payload.recipients
          .map((e) => String(e || "").trim().toLowerCase())
          .filter((e) => EMAIL_REGEX.test(e))
      )
    );
  } else if (
    typeof payload.recipients === "string" &&
    payload.recipients.trim()
  ) {
    targetEmails = Array.from(
      new Set(
        payload.recipients
          .split(/[,;\s]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => EMAIL_REGEX.test(e))
      )
    );
  } else {
    targetEmails = Array.from(guestByEmail.keys());
  }

  if (targetEmails.length === 0) {
    throw new AppError(
      "Không tìm thấy địa chỉ email hợp lệ nào để gửi",
      400
    );
  }

  const transporter = customTransporter || createGmailTransporter();

  const frontendOrigin = String(
    process.env.FRONTEND_URL || "http://localhost:5173"
  )
    .trim()
    .replace(/\/+$/, "");

  const coupleNames =
    [wedding.groom_name, wedding.bride_name].filter(Boolean).join(" & ") ||
    wedding.title ||
    "EverWedding";
  const senderTitle = String(
    payload.senderName || wedding.title || coupleNames || "EverWedding"
  ).trim();
  const baseSubject = String(
    payload.subject || `Thư mời từ ${senderTitle}`
  ).trim();
  const headline = String(payload.headline || "").trim();
  const baseBodyText = String(payload.body || "").trim();
  const buttonText = String(payload.buttonText || "").trim();
  const baseCtaUrl = sanitizeUrl(payload.ctaUrl);
  const publicRsvpFallbackUrl = wedding.slug
    ? sanitizeUrl(`${frontendOrigin}/rsvp/${encodeURIComponent(wedding.slug)}`)
    : "";

  const safeSenderTitle = escapeHtml(senderTitle);
  const safeHeadline = escapeHtml(headline);
  const safeHeaderSender = senderTitle.replace(/["\r\n]/g, "");

  const sentRecipients = [];
  const failedRecipients = [];
  let personalizedCount = 0;

  for (const recipientEmail of targetEmails) {
    const guest = guestByEmail.get(recipientEmail) || null;
    const guestName = guest?.fullName || "";
    const inviteToken = guest?.inviteToken || "";

    const personalInvitationUrl = inviteToken
      ? sanitizeUrl(`${frontendOrigin}/invitation/${encodeURIComponent(inviteToken)}`)
      : wedding.slug
        ? sanitizeUrl(
            `${frontendOrigin}/invitation?view=true&slug=${encodeURIComponent(wedding.slug)}${
              guestName ? `&guest=${encodeURIComponent(guestName)}` : ""
            }`
          )
        : "";
    const personalRsvpUrl = inviteToken
      ? sanitizeUrl(`${frontendOrigin}/invitation/${encodeURIComponent(inviteToken)}#rsvp-section`)
      : publicRsvpFallbackUrl;

    if (guestName || inviteToken) {
      personalizedCount += 1;
    }

    const isGenericInvitationUrl =
      baseCtaUrl && /\/invitation\/?$/i.test(baseCtaUrl);
    const effectiveCtaUrl =
      !baseCtaUrl || (isGenericInvitationUrl && personalInvitationUrl)
        ? personalInvitationUrl || personalRsvpUrl
        : baseCtaUrl;
    const effectiveButtonText =
      buttonText || (effectiveCtaUrl ? "Mở thiệp & xác nhận RSVP" : "");

    const personalizedSubject = replaceGuestTokens(baseSubject, {
      guestName,
      coupleNames,
      rsvpUrl: personalRsvpUrl,
      invitationUrl: personalInvitationUrl,
    });
    const personalizedBody = replaceGuestTokens(baseBodyText, {
      guestName,
      coupleNames,
      rsvpUrl: personalRsvpUrl,
      invitationUrl: personalInvitationUrl,
    });

    const greetingLine = guestName ? `Kính gửi ${guestName},` : "";
    const safeGreeting = escapeHtml(greetingLine);
    const safeBodyText = escapeHtml(personalizedBody);
    const safeButtonText = escapeHtml(effectiveButtonText);
    const safeEffectiveCtaUrl = escapeHtml(effectiveCtaUrl);
    const showSecondaryPersonalRsvp =
      Boolean(personalRsvpUrl) &&
      personalRsvpUrl !== effectiveCtaUrl &&
      Boolean(inviteToken);
    const safePersonalRsvpUrl = escapeHtml(personalRsvpUrl);

    const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #FAF8F5; border: 1px solid #EAE3D8; border-radius: 16px; padding: 32px; color: #1F1A17;">
      <p style="font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #8C7A68; margin: 0 0 8px;">EverWedding · Thiệp &amp; Thông báo</p>
      <h2 style="margin: 0 0 12px; font-size: 22px; color: #1F1A17;">${safeSenderTitle}</h2>
      ${
        safeHeadline
          ? `<p style="margin: 0 0 14px; font-size: 15px; font-weight: 600; color: #3B2A1A;">${safeHeadline}</p>`
          : ""
      }
      ${
        safeGreeting
          ? `<p style="margin: 0 0 10px; font-size: 14px; font-weight: 600; color: #1F1A17;">${safeGreeting}</p>`
          : ""
      }
      <p style="font-size: 14px; line-height: 1.7; white-space: pre-line; color: #3B2A1A;">${safeBodyText}</p>
      ${
        effectiveButtonText && effectiveCtaUrl
          ? `<div style="margin-top: 24px; text-align: center;">
              <a href="${safeEffectiveCtaUrl}" style="display: inline-block; background: #3B52DE; color: #FFFFFF; text-decoration: none; padding: 12px 28px; border-radius: 999px; font-size: 13px; font-weight: 600;">${safeButtonText}</a>
            </div>`
          : ""
      }
      ${
        showSecondaryPersonalRsvp
          ? `<div style="margin-top: 16px; text-align: center;">
              <a href="${safePersonalRsvpUrl}" style="font-size: 12px; color: #3B52DE; text-decoration: underline;">Xác nhận tham dự (RSVP) bằng liên kết mời riêng của bạn</a>
            </div>`
          : ""
      }
      <hr style="border: none; border-top: 1px solid #EAE3D8; margin: 28px 0 14px;" />
      <p style="font-size: 11px; color: #8C7A68; margin: 0;">Gửi từ hệ thống quản lý lễ cưới EverWedding.</p>
    </div>
  `;

    const plainTextParts = [
      greetingLine,
      personalizedBody,
      effectiveCtaUrl
        ? `${effectiveButtonText || "Mở liên kết"}: ${effectiveCtaUrl}`
        : "",
      showSecondaryPersonalRsvp
        ? `Liên kết RSVP riêng của bạn: ${personalRsvpUrl}`
        : "",
    ].filter(Boolean);

    try {
      await transporter.sendMail({
        from: `"${safeHeaderSender}" <${smtpUser}>`,
        to: recipientEmail,
        subject: personalizedSubject,
        text: plainTextParts.join("\n\n"),
        html,
      });
      sentRecipients.push(recipientEmail);
    } catch (err) {
      failedRecipients.push({
        email: recipientEmail,
        error: err.message || "SMTP error",
      });
    }
  }

  let auditLogId = null;
  try {
    const auditRecord = await prisma.audit_logs.create({
      data: {
        actor_id: actorId || wedding.owner_id || null,
        action: "SEND_WEDDING_EMAIL",
        entity_type: "wedding",
        entity_id: wedding.id,
        new_value: {
          subject: baseSubject,
          senderTitle,
          totalTargeted: targetEmails.length,
          sentCount: sentRecipients.length,
          failedCount: failedRecipients.length,
          personalizedCount,
          recipients: sentRecipients.map(maskEmail),
          failedRecipients: failedRecipients.map((item) => ({
            email: maskEmail(item.email),
            error: item.error,
          })),
          ctaUrl: baseCtaUrl || null,
          sentAt: new Date().toISOString(),
        },
      },
    });
    auditLogId = auditRecord.id;
  } catch (auditErr) {
    console.error("[emailService] Failed to write audit_logs:", auditErr.message);
  }

  if (sentRecipients.length === 0) {
    const firstError = failedRecipients[0]?.error || "Không rõ nguyên nhân";
    throw new AppError(`Gửi email thất bại: ${firstError}`, 502);
  }

  return {
    sentCount: sentRecipients.length,
    failedCount: failedRecipients.length,
    personalizedCount,
    recipients: sentRecipients,
    failedRecipients,
    auditLogId,
  };
}

export async function sendPasswordResetEmail({
  toEmail,
  fullName = "",
  resetToken,
  transporter: customTransporter = null,
}) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173")
    .trim()
    .replace(/\/+$/, "");
  const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(
    resetToken
  )}`;

  if (!customTransporter && (!smtpUser || !smtpPass)) {
    return {
      sent: false,
      skipped: true,
      reason: "SMTP_NOT_CONFIGURED",
      maskedRecipient: maskEmail(toEmail),
    };
  }

  const transporter = customTransporter || createGmailTransporter();
  const safeName = escapeHtml(fullName || "Quý khách");
  const safeUrl = escapeHtml(resetUrl);
  const hardTimeoutMs = Math.max(getSmtpTimeoutMs() + 1500, 6500);

  let timeoutId = null;
  try {
    await Promise.race([
      transporter.sendMail({
        from: `"EverWedding Support" <${smtpUser}>`,
        to: toEmail,
        subject: "Đặt lại mật khẩu tài khoản EverWedding",
        text: `Xin chào ${fullName || "bạn"},\n\nNhấn vào liên kết sau để đặt lại mật khẩu EverWedding (hiệu lực 15 phút):\n${resetUrl}\n\nNếu bạn không yêu cầu thao tác này, vui lòng bỏ qua email này.`,
        html: `<p>Xin chào <strong>${safeName}</strong>,</p><p>Nhấn vào liên kết sau để đặt lại mật khẩu EverWedding (hiệu lực 15 phút):</p><p><a href="${safeUrl}">${safeUrl}</a></p><p>Nếu bạn không yêu cầu thao tác này, vui lòng bỏ qua email này.</p>`,
      }),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          try {
            if (typeof transporter.close === "function") {
              transporter.close();
            }
          } catch {
            // ignore close error
          }
          reject(new Error(`SMTP timeout after ${hardTimeoutMs}ms`));
        }, hardTimeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  return {
    sent: true,
    skipped: false,
    maskedRecipient: maskEmail(toEmail),
  };
}
