import prisma from "../config/db.js";

const EXPENSE_INCLUDE = {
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
    },
  },
};

const budgetRepository = {
  async findTemplates() {
    return prisma.budget_category_templates.findMany({
      orderBy: { suggested_percent: "desc" },
    });
  },

  async findCategoriesByWedding(weddingId) {
    return prisma.budget_categories.findMany({
      where: { wedding_id: weddingId },
      orderBy: [{ planned_amount: "desc" }, { name: "asc" }],
      include: {
        expenses: {
          orderBy: { id: "asc" },
        },
      },
    });
  },

  async findCategoryById(id) {
    return prisma.budget_categories.findUnique({
      where: { id },
      include: {
        expenses: true,
      },
    });
  },

  async findCategoryByWeddingAndName(weddingId, name) {
    return prisma.budget_categories.findFirst({
      where: {
        wedding_id: weddingId,
        name: { equals: name, mode: "insensitive" },
      },
    });
  },

  async createCategory(data) {
    return prisma.budget_categories.create({
      data,
      include: {
        expenses: true,
      },
    });
  },

  async updateCategory(id, data) {
    return prisma.budget_categories.update({
      where: { id },
      data,
      include: {
        expenses: true,
      },
    });
  },

  async deleteCategory(id) {
    return prisma.budget_categories.delete({
      where: { id },
    });
  },

  async updateWeddingTotalBudget(weddingId, totalBudget) {
    return prisma.weddings.update({
      where: { id: weddingId },
      data: { total_budget: totalBudget },
      select: {
        id: true,
        title: true,
        total_budget: true,
      },
    });
  },

  async findExpenses({
    weddingId,
    categoryId,
    vendorId,
    paymentStatus,
    search,
    page = 1,
    limit = 20,
  } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    const skip = (safePage - 1) * safeLimit;

    const where = {
      wedding_id: weddingId,
    };

    if (categoryId) {
      where.category_id = categoryId;
    }

    if (vendorId) {
      where.vendor_id = vendorId;
    }

    if (paymentStatus) {
      where.payment_status = paymentStatus;
    }

    if (search?.trim()) {
      where.title = {
        contains: search.trim(),
        mode: "insensitive",
      };
    }

    const [items, total] = await Promise.all([
      prisma.expenses.findMany({
        where,
        skip,
        take: safeLimit,
        orderBy: [{ due_date: "asc" }, { title: "asc" }],
        include: EXPENSE_INCLUDE,
      }),
      prisma.expenses.count({ where }),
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

  async findExpenseById(id) {
    return prisma.expenses.findUnique({
      where: { id },
      include: EXPENSE_INCLUDE,
    });
  },

  async createExpense(data) {
    return prisma.expenses.create({
      data,
      include: EXPENSE_INCLUDE,
    });
  },

  async updateExpense(id, data) {
    return prisma.expenses.update({
      where: { id },
      data,
      include: EXPENSE_INCLUDE,
    });
  },

  async deleteExpense(id) {
    return prisma.expenses.delete({
      where: { id },
    });
  },

  async createNotificationIfNew({ userId, type, content }) {
    if (!userId || !content) return null;
    const recent = await prisma.notifications.findFirst({
      where: {
        user_id: userId,
        type,
        content,
        is_read: false,
      },
      orderBy: { created_at: "desc" },
    });
    if (recent) return recent;

    return prisma.notifications.create({
      data: {
        user_id: userId,
        type,
        content,
      },
    });
  },
};

export default budgetRepository;
