import prisma from "../config/db.js";
import { getPlanById } from "../constants/pricingPlans.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

const buildVietQrImageUrl = (bankCode, accountNumber) =>
  `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNumber)}-compact2.png`;

const buildVietQrDynamicUrl = (bankCode, accountNumber, accountName) =>
  `${buildVietQrImageUrl(bankCode, accountNumber)}?accountName=${encodeURIComponent(accountName)}`;

async function assertWeddingAccess(
  weddingId,
  user,
  { requireWrite = false } = {}
) {
  assertValidUuid(weddingId, "Thông tin đám cưới");

  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    select: {
      id: true,
      owner_id: true,
      title: true,
      slug: true,
      groom_name: true,
      bride_name: true,
      wedding_members: {
        select: { user_id: true, member_role: true },
      },
    },
  });

  if (!wedding) {
    throw new AppError("Không tìm thấy hồ sơ đám cưới.", 404);
  }

  if (user?.role === "admin") {
    return { wedding, isAdmin: true, isOwner: false, isViewer: false };
  }

  const isOwner = wedding.owner_id === user?.id;
  const member = wedding.wedding_members.find((m) => m.user_id === user?.id);

  if (!isOwner && !member) {
    throw new AppError("Bạn không có quyền truy cập đám cưới này.", 403);
  }

  const isViewer = !isOwner && member?.member_role === "viewer";
  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa hộp quà mừng.",
      403
    );
  }

  return { wedding, isAdmin: false, isOwner, isViewer };
}

function serializeGift(row) {
  return {
    id: row.id,
    wedding_id: row.wedding_id,
    guest_id: row.guest_id ?? null,
    giver_name: row.giver_name,
    amount: Math.round(Number(row.amount || 0)),
    message: row.message || "",
    status: row.status,
    created_at: row.created_at,
  };
}

function serializeAccount(row) {
  const qrImage =
    row.qr_image || buildVietQrImageUrl(row.bank_code, row.account_number);
  return {
    id: row.id,
    wedding_id: row.wedding_id,
    bank_code: row.bank_code,
    account_number: row.account_number,
    account_name: row.account_name,
    qr_image: qrImage,
    qr_url: buildVietQrDynamicUrl(
      row.bank_code,
      row.account_number,
      row.account_name
    ),
    is_enabled: Boolean(row.is_enabled),
  };
}

function buildGiftSummary(gifts) {
  let confirmedCount = 0;
  let pendingCount = 0;
  let totalConfirmedAmount = 0;
  let totalPendingAmount = 0;

  for (const g of gifts) {
    if (g.status === "confirmed") {
      confirmedCount += 1;
      totalConfirmedAmount += g.amount;
    } else {
      pendingCount += 1;
      totalPendingAmount += g.amount;
    }
  }

  return {
    totalGifts: gifts.length,
    confirmedCount,
    pendingCount,
    totalConfirmedAmount,
    totalPendingAmount,
    totalAmount: totalConfirmedAmount + totalPendingAmount,
  };
}

async function assertBankAccountLimit(wedding) {
  const [ownerSub, currentCount] = await Promise.all([
    prisma.subscriptions.findUnique({
      where: { user_id: wedding.owner_id },
      select: { plan_id: true, status: true, expires_at: true },
    }),
    prisma.gift_accounts.count({
      where: { wedding_id: wedding.id },
    }),
  ]);

  const isActive =
    ownerSub &&
    ownerSub.status === "active" &&
    (!ownerSub.expires_at || ownerSub.expires_at.getTime() > Date.now());
  const plan = getPlanById(isActive ? ownerSub.plan_id : "free") || getPlanById("free");
  const maxAccounts = plan?.limits?.maxGiftAccounts;

  if (maxAccounts !== null && maxAccounts !== undefined && currentCount >= maxAccounts) {
    throw new AppError(
      `Gói ${plan.name} chỉ hỗ trợ tối đa ${maxAccounts} tài khoản VietQR. Vui lòng nâng cấp gói để thêm tài khoản.`,
      403
    );
  }
}

const giftService = {
  async listByWedding(weddingId, query = {}, user) {
    await assertWeddingAccess(weddingId, user);

    const where = { wedding_id: weddingId };
    if (query.status === "pending" || query.status === "confirmed") {
      where.status = query.status;
    }
    if (query.search?.trim()) {
      const keyword = query.search.trim();
      where.OR = [
        { giver_name: { contains: keyword, mode: "insensitive" } },
        { message: { contains: keyword, mode: "insensitive" } },
      ];
    }

    const [gifts, allGifts, accounts] = await Promise.all([
      prisma.gifts.findMany({
        where,
        orderBy: { created_at: "desc" },
      }),
      prisma.gifts.findMany({
        where: { wedding_id: weddingId },
        select: { amount: true, status: true },
      }),
      prisma.gift_accounts.findMany({
        where: { wedding_id: weddingId },
        orderBy: { id: "asc" },
      }),
    ]);

    const serializedGifts = gifts.map(serializeGift);
    const serializedAllForSummary = allGifts.map((row) => ({
      amount: Math.round(Number(row.amount || 0)),
      status: row.status,
    }));

    return {
      gifts: serializedGifts,
      accounts: accounts.map(serializeAccount),
      summary: buildGiftSummary(serializedAllForSummary),
    };
  },

  async createGift(payload, user) {
    await assertWeddingAccess(payload.wedding_id, user, { requireWrite: true });

    if (payload.guest_id) {
      const guest = await prisma.guests.findUnique({
        where: { id: payload.guest_id },
        select: { id: true, wedding_id: true },
      });
      if (!guest || guest.wedding_id !== payload.wedding_id) {
        throw new AppError(
          "Khách mời không tồn tại hoặc không thuộc đám cưới này.",
          404
        );
      }
    }

    const created = await prisma.gifts.create({
      data: {
        wedding_id: payload.wedding_id,
        guest_id: payload.guest_id || null,
        giver_name: payload.giver_name,
        amount: Math.round(Number(payload.amount || 0)),
        message: payload.message || null,
        status: payload.status === "pending" ? "pending" : "confirmed",
      },
    });

    return serializeGift(created);
  },

  async updateGift(id, payload, user) {
    assertValidUuid(id, "ID khoản mừng cưới");
    const existing = await prisma.gifts.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError("Không tìm thấy khoản mừng cưới.", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    const data = {};
    if (payload.giver_name !== undefined) {
      data.giver_name = payload.giver_name;
    }
    if (payload.amount !== undefined) {
      data.amount = Math.round(Number(payload.amount || 0));
    }
    if (payload.status !== undefined) {
      data.status = payload.status === "pending" ? "pending" : "confirmed";
    }
    if (payload.message !== undefined) {
      data.message = payload.message || null;
    }

    const updated = await prisma.gifts.update({ where: { id }, data });
    return serializeGift(updated);
  },

  async deleteGift(id, user) {
    assertValidUuid(id, "ID khoản mừng cưới");
    const existing = await prisma.gifts.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError("Không tìm thấy khoản mừng cưới.", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    await prisma.gifts.delete({ where: { id } });
    return { id };
  },

  async upsertBankAccount(payload, user) {
    const { wedding } = await assertWeddingAccess(payload.wedding_id, user, {
      requireWrite: true,
    });

    const cleanBank = payload.bank_code.toUpperCase().slice(0, 20);
    const cleanAcc = payload.account_number.slice(0, 30);
    const cleanName = payload.account_name.toUpperCase().slice(0, 255);
    const qrImage = buildVietQrImageUrl(cleanBank, cleanAcc);

    let target = null;
    if (payload.id) {
      target = await prisma.gift_accounts.findUnique({
        where: { id: payload.id },
      });
      if (!target || target.wedding_id !== wedding.id) {
        throw new AppError(
          "Không tìm thấy tài khoản VietQR trong hồ sơ đám cưới này.",
          404
        );
      }
    } else {
      target = await prisma.gift_accounts.findFirst({
        where: { wedding_id: wedding.id },
        orderBy: { id: "asc" },
      });
    }

    if (target) {
      const updated = await prisma.gift_accounts.update({
        where: { id: target.id },
        data: {
          bank_code: cleanBank,
          account_number: cleanAcc,
          account_name: cleanName,
          qr_image: qrImage,
          is_enabled: Boolean(payload.is_enabled),
        },
      });
      return serializeAccount(updated);
    }

    const created = await prisma.gift_accounts.create({
      data: {
        wedding_id: wedding.id,
        bank_code: cleanBank,
        account_number: cleanAcc,
        account_name: cleanName,
        qr_image: qrImage,
        is_enabled: Boolean(payload.is_enabled),
      },
    });
    return serializeAccount(created);
  },

  async createBankAccount(payload, user) {
    const { wedding } = await assertWeddingAccess(payload.wedding_id, user, {
      requireWrite: true,
    });

    await assertBankAccountLimit(wedding);

    const cleanBank = payload.bank_code.toUpperCase().slice(0, 20);
    const cleanAcc = payload.account_number.slice(0, 30);
    const cleanName = payload.account_name.toUpperCase().slice(0, 255);
    const qrImage = buildVietQrImageUrl(cleanBank, cleanAcc);

    const created = await prisma.gift_accounts.create({
      data: {
        wedding_id: wedding.id,
        bank_code: cleanBank,
        account_number: cleanAcc,
        account_name: cleanName,
        qr_image: qrImage,
        is_enabled: Boolean(payload.is_enabled),
      },
    });

    return serializeAccount(created);
  },

  async deleteBankAccount(accountId, user) {
    assertValidUuid(accountId, "ID tài khoản ngân hàng");
    const existing = await prisma.gift_accounts.findUnique({
      where: { id: accountId },
    });
    if (!existing) {
      throw new AppError("Không tìm thấy tài khoản nhận mừng cưới.", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    await prisma.gift_accounts.delete({ where: { id: accountId } });
    return { id: accountId };
  },

  async getPublicGiftBox(slug) {
    const normalizedSlug = String(slug || "").trim();
    if (!normalizedSlug) {
      throw new AppError("Thiếu đường dẫn sự kiện (slug).", 400);
    }

    const wedding = await prisma.weddings.findFirst({
      where: { slug: normalizedSlug },
      select: {
        id: true,
        slug: true,
        title: true,
        groom_name: true,
        bride_name: true,
      },
    });
    if (!wedding) {
      throw new AppError("Không tìm thấy hồ sơ đám cưới.", 404);
    }

    const [accounts, wishes] = await Promise.all([
      prisma.gift_accounts.findMany({
        where: {
          wedding_id: wedding.id,
          is_enabled: true,
        },
        orderBy: { id: "asc" },
      }),
      prisma.gifts.findMany({
        where: {
          wedding_id: wedding.id,
          status: "confirmed",
          message: { not: null },
        },
        orderBy: { created_at: "desc" },
        take: 20,
        select: {
          id: true,
          giver_name: true,
          message: true,
          created_at: true,
        },
      }),
    ]);

    const coupleNames =
      [wedding.groom_name, wedding.bride_name].filter(Boolean).join(" & ") ||
      wedding.title ||
      "EverWedding";

    return {
      weddingId: wedding.id,
      slug: wedding.slug,
      coupleNames,
      accounts: accounts.map(serializeAccount),
      wishes: wishes.filter((w) => String(w.message || "").trim().length > 0),
    };
  },

  async submitPublicGift(slug, payload) {
    const normalizedSlug = String(slug || "").trim();
    if (!normalizedSlug) {
      throw new AppError("Thiếu đường dẫn sự kiện (slug).", 400);
    }

    const wedding = await prisma.weddings.findFirst({
      where: { slug: normalizedSlug },
      select: { id: true, slug: true },
    });
    if (!wedding) {
      throw new AppError("Không tìm thấy hồ sơ đám cưới.", 404);
    }

    const enabledCount = await prisma.gift_accounts.count({
      where: {
        wedding_id: wedding.id,
        is_enabled: true,
      },
    });
    if (enabledCount === 0) {
      throw new AppError("Hộp quà mừng VietQR hiện đang tạm đóng.", 403);
    }

    const created = await prisma.gifts.create({
      data: {
        wedding_id: wedding.id,
        giver_name: payload.giver_name,
        amount: Math.round(Number(payload.amount || 0)),
        message: payload.message || null,
        status: "pending",
      },
    });

    return serializeGift(created);
  },
};

export default giftService;
