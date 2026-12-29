import prisma from "../config/db.js";
import { DEFAULT_SERVICE_CATEGORIES } from "../constants/serviceCategories.js";

const VENDOR_INCLUDE = {
  service_categories: {
    select: {
      id: true,
      name: true,
      icon: true,
    },
  },
  expenses: {
    orderBy: [{ due_date: "asc" }, { title: "asc" }],
    include: {
      budget_categories: {
        select: {
          id: true,
          name: true,
          planned_amount: true,
        },
      },
    },
  },
  tasks: {
    orderBy: [{ due_date: "asc" }, { title: "asc" }],
    select: {
      id: true,
      title: true,
      due_date: true,
      priority: true,
      status: true,
      category: true,
    },
  },
};

const vendorRepository = {
  async ensureDefaultServiceCategories() {
    const count = await prisma.service_categories.count();
    if (count > 0) {
      return prisma.service_categories.findMany({
        orderBy: { name: "asc" },
      });
    }

    for (const item of DEFAULT_SERVICE_CATEGORIES) {
      await prisma.service_categories.upsert({
        where: { name: item.name },
        update: { icon: item.icon },
        create: { name: item.name, icon: item.icon },
      });
    }

    return prisma.service_categories.findMany({
      orderBy: { name: "asc" },
    });
  },

  async findServiceCategoryById(id) {
    return prisma.service_categories.findUnique({ where: { id } });
  },

  async findServiceCategoryByName(name) {
    return prisma.service_categories.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    });
  },

  async createServiceCategory(data) {
    return prisma.service_categories.create({ data });
  },

  async findAll({
    weddingId,
    serviceCategoryId,
    status,
    search,
    page = 1,
    limit = 20,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (safePage - 1) * safeLimit;

    const where = { wedding_id: weddingId };
    if (serviceCategoryId) {
      where.service_category_id = serviceCategoryId;
    }
    if (status) {
      where.status = status;
    }
    if (search?.trim()) {
      const keyword = search.trim();
      where.OR = [
        { name: { contains: keyword, mode: "insensitive" } },
        { phone: { contains: keyword, mode: "insensitive" } },
        { email: { contains: keyword, mode: "insensitive" } },
        { address: { contains: keyword, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.vendors.findMany({
        where,
        skip,
        take: safeLimit,
        orderBy: { name: "asc" },
        include: VENDOR_INCLUDE,
      }),
      prisma.vendors.count({ where }),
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

  async findAllByWeddingUnpaginated(weddingId) {
    return prisma.vendors.findMany({
      where: { wedding_id: weddingId },
      orderBy: { name: "asc" },
      include: VENDOR_INCLUDE,
    });
  },

  async findById(id) {
    return prisma.vendors.findUnique({
      where: { id },
      include: VENDOR_INCLUDE,
    });
  },

  async create(data) {
    return prisma.vendors.create({
      data,
      include: VENDOR_INCLUDE,
    });
  },

  async update(id, data) {
    return prisma.vendors.update({
      where: { id },
      data,
      include: VENDOR_INCLUDE,
    });
  },

  async deleteWithDetach(id) {
    return prisma.$transaction(async (tx) => {
      await tx.expenses.updateMany({
        where: { vendor_id: id },
        data: { vendor_id: null },
      });
      await tx.tasks.updateMany({
        where: { vendor_id: id },
        data: { vendor_id: null },
      });
      return tx.vendors.delete({ where: { id } });
    });
  },

  async findPaymentsByVendor(vendorId) {
    return prisma.expenses.findMany({
      where: { vendor_id: vendorId },
      orderBy: [{ due_date: "asc" }, { title: "asc" }],
      include: {
        budget_categories: {
          select: {
            id: true,
            name: true,
            planned_amount: true,
          },
        },
        vendors: {
          select: {
            id: true,
            name: true,
            status: true,
          },
        },
      },
    });
  },

  async findPaymentById(expenseId) {
    return prisma.expenses.findUnique({
      where: { id: expenseId },
      include: {
        budget_categories: {
          select: {
            id: true,
            name: true,
            planned_amount: true,
          },
        },
        vendors: {
          select: {
            id: true,
            name: true,
            status: true,
          },
        },
      },
    });
  },

  async createPayment(data) {
    return prisma.expenses.create({
      data,
      include: {
        budget_categories: {
          select: {
            id: true,
            name: true,
            planned_amount: true,
          },
        },
        vendors: {
          select: {
            id: true,
            name: true,
            status: true,
          },
        },
      },
    });
  },

  async updatePayment(expenseId, data) {
    return prisma.expenses.update({
      where: { id: expenseId },
      data,
      include: {
        budget_categories: {
          select: {
            id: true,
            name: true,
            planned_amount: true,
          },
        },
        vendors: {
          select: {
            id: true,
            name: true,
            status: true,
          },
        },
      },
    });
  },

  async createNotificationIfNew({ userId, type, content }) {
    if (!userId || !content) return null;
    const existing = await prisma.notifications.findFirst({
      where: {
        user_id: userId,
        type,
        content,
        is_read: false,
      },
      orderBy: { created_at: "desc" },
    });
    if (existing) {
      return { notification: existing, created: false };
    }

    const created = await prisma.notifications.create({
      data: {
        user_id: userId,
        type,
        content,
      },
    });
    return { notification: created, created: true };
  },
};

export default vendorRepository;
