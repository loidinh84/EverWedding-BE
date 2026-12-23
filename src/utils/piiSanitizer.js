export const maskEmail = (email) => {
  const value = String(email || "").trim();
  if (!value) return null;
  const atIndex = value.indexOf("@");
  if (atIndex <= 0) return "***";
  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex);
  const visibleCount = local.length <= 2 ? 1 : 2;
  return `${local.slice(0, visibleCount)}***${domain}`;
};

export const maskPhone = (phone) => {
  const value = String(phone || "").trim();
  if (!value) return null;
  if (value.length <= 6) {
    return "*".repeat(value.length);
  }
  const prefix = value.slice(0, 3);
  const suffix = value.slice(-3);
  const maskedMiddle = "*".repeat(value.length - 6);
  return `${prefix}${maskedMiddle}${suffix}`;
};

export const maskAddress = (address) => {
  const value = String(address || "").trim();
  if (!value) return "";
  const parts = value
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return `***, ${parts[parts.length - 1]}`;
  }
  return "***";
};

export const sanitizePublicGuest = (guest) => {
  if (!guest || typeof guest !== "object") return null;
  const sanitized = {
    id: guest.id,
    wedding_id: guest.wedding_id,
    group_id: guest.group_id ?? null,
    full_name: guest.full_name,
    phone: maskPhone(guest.phone),
    email: maskEmail(guest.email),
    max_companions: guest.max_companions ?? 0,
    rsvp_status: guest.rsvp_status,
    attending_count: guest.attending_count ?? 0,
    dietary_note: guest.dietary_note ?? null,
    wish_message: guest.wish_message ?? null,
    responded_at: guest.responded_at ?? null,
  };
  if (guest.weddings !== undefined) {
    sanitized.weddings = guest.weddings;
  }
  if (guest.guest_groups !== undefined) {
    sanitized.guest_groups = guest.guest_groups;
  }
  return sanitized;
};

export const sanitizeGuestForViewer = (guest) => {
  if (!guest || typeof guest !== "object") return null;
  const { invite_token: _ignoredToken, ...rest } = guest;
  return {
    ...rest,
    phone: maskPhone(guest.phone),
    email: maskEmail(guest.email),
  };
};

export const sanitizeFeaturesForViewer = (features = {}) => {
  const rawWeb = features.website_config || {};
  const rawRsvp = features.rsvp_config || {};
  const rawContacts = features.collect_contacts || {};

  const safeGuestList = Array.isArray(rawContacts.guestList)
    ? rawContacts.guestList.map((item) => {
        const { inviteToken: _ignored, ...rest } = item || {};
        return {
          ...rest,
          phone: maskPhone(item?.phone),
          email: maskEmail(item?.email),
          address: maskAddress(item?.address),
        };
      })
    : [];

  const safeSubmissions = Array.isArray(rawContacts.submissions)
    ? rawContacts.submissions.map((item) => ({
        ...item,
        phone: maskPhone(item?.phone),
        email: maskEmail(item?.email),
        address: maskAddress(item?.address),
      }))
    : [];

  return {
    ...features,
    website_config: {
      ...rawWeb,
      hasEventPassword: Boolean(String(rawWeb.eventPassword || "").trim()),
      eventPassword: "",
    },
    rsvp_config: {
      ...rawRsvp,
      hasRsvpPassword: Boolean(
        String(rawRsvp.rsvpPassword || rawWeb.eventPassword || "").trim()
      ),
      rsvpPassword: "",
    },
    collect_contacts: {
      ...rawContacts,
      guestList: safeGuestList,
      submissions: safeSubmissions,
    },
  };
};

export const redactSensitiveUrl = (rawUrl = "") => {
  const url = String(rawUrl || "");
  return url
    .replace(/(\/invitation\/)[^/?#]+/gi, "$1[REDACTED]")
    .replace(/(\/rsvp\/)[^/?#]+/gi, "$1[REDACTED]")
    .replace(
      /([?&](?:token|password|email|phone|stk|account|account_number|bank_account|cccd)=)[^&#]*/gi,
      "$1[REDACTED]"
    )
    .replace(
      /([?&][^=&#]+=[^&#]*?)(?:[a-zA-Z0-9._%+-]+(?:@|%40)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi,
      "$1[EMAIL_REDACTED]"
    )
    .replace(
      /([?&][^=&#]+=[^&#]*?)(?:(?:\+|%2B)?84|0)(?:3|5|7|8|9)\d{8}(?!\d)/gi,
      "$1[PHONE_REDACTED]"
    );
};
