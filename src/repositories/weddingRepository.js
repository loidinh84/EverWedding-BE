import prisma from "../config/db.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertValidUuid = (id, label = "ID đám cưới") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ`, 400);
  }
};

const buildWhereClause = ({
  ownerId,
  memberUserId,
  status,
  search,
  fromDate,
  toDate,
} = {}) => {
  const andConditions = [];

  if (memberUserId) {
    assertValidUuid(memberUserId, "user_id");
    andConditions.push({
      OR: [
        { owner_id: memberUserId },
        { wedding_members: { some: { user_id: memberUserId } } },
      ],
    });
  } else if (ownerId) {
    assertValidUuid(ownerId, "owner_id");
    andConditions.push({ owner_id: ownerId });
  }

  if (status) {
    andConditions.push({ status });
  }

  if (fromDate || toDate) {
    const dateRange = {};
    if (fromDate) dateRange.gte = new Date(fromDate);
    if (toDate) dateRange.lte = new Date(toDate);
    andConditions.push({ wedding_date: dateRange });
  }

  if (search?.trim()) {
    const keyword = search.trim();
    andConditions.push({
      OR: [
        { title: { contains: keyword, mode: "insensitive" } },
        { groom_name: { contains: keyword, mode: "insensitive" } },
        { bride_name: { contains: keyword, mode: "insensitive" } },
        { venue_name: { contains: keyword, mode: "insensitive" } },
      ],
    });
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { AND: andConditions };
};

const weddingRepository = {
  async create(data) {
    return prisma.weddings.create({ data });
  },

  async findAll({
    ownerId,
    memberUserId,
    status,
    search,
    fromDate,
    toDate,
    page = 1,
    limit = 10,
    orderBy = { wedding_date: "asc" },
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 10));
    const skip = (safePage - 1) * safeLimit;

    const where = buildWhereClause({
      ownerId,
      memberUserId,
      status,
      search,
      fromDate,
      toDate,
    });

    const [items, total] = await Promise.all([
      prisma.weddings.findMany({
        where,
        skip,
        take: safeLimit,
        orderBy,
        include: {
          _count: { select: { guests: true, tasks: true } },
        },
      }),
      prisma.weddings.count({ where }),
    ]);

    return {
      items,
      pagination: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit) || 1,
      },
    };
  },

  async findById(id) {
    assertValidUuid(id);
    return prisma.weddings.findUnique({
      where: { id },
      include: {
        invitations: true,
        _count: { select: { guests: true, tasks: true, expenses: true } },
      },
    });
  },

  async findByIdOrThrow(id) {
    const wedding = await this.findById(id);
    if (!wedding) {
      throw new AppError("Không tìm thấy thông tin đám cưới", 404);
    }
    return wedding;
  },

  async findBySlug(slug) {
    if (!slug?.trim()) return null;
    return prisma.weddings.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      include: { invitations: true },
    });
  },

  async updateById(id, data) {
    await this.findByIdOrThrow(id);
    return prisma.weddings.update({
      where: { id },
      data,
    });
  },

  async deleteById(id) {
    await this.findByIdOrThrow(id);
    return prisma.weddings.delete({
      where: { id },
    });
  },

  async count({ ownerId, status } = {}) {
    const where = buildWhereClause({ ownerId, status });
    return prisma.weddings.count({ where });
  },

  async getDashboardSummary({ ownerId } = {}) {
    const where = buildWhereClause({ ownerId });

    const [aggregate, statusGroups] = await Promise.all([
      prisma.weddings.aggregate({
        where,
        _count: { id: true },
        _sum: { total_budget: true },
      }),
      prisma.weddings.groupBy({
        by: ["status"],
        where,
        _count: { id: true },
      }),
    ]);

    const countsByStatus = Object.fromEntries(
      statusGroups.map((g) => [g.status, g._count.id])
    );

    return {
      totalWeddings: aggregate._count.id || 0,
      totalBudget: Number(aggregate._sum.total_budget || 0),
      countsByStatus,
    };
  },
};

export default weddingRepository;
