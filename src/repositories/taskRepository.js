import prisma from "../config/db.js";
import { DEFAULT_TASK_TEMPLATES } from "../constants/taskTemplates.js";

const TASK_INCLUDE = {
  users: {
    select: {
      id: true,
      full_name: true,
      role: true,
    },
  },
  vendors: {
    select: {
      id: true,
      name: true,
      status: true,
    },
  },
};

const taskRepository = {
  async ensureDefaultTemplates() {
    const count = await prisma.task_templates.count();
    if (count > 0) {
      return prisma.task_templates.findMany({
        include: {
          task_template_items: {
            orderBy: [{ offset_days: "asc" }, { title: "asc" }],
          },
        },
      });
    }

    for (const tpl of DEFAULT_TASK_TEMPLATES) {
      await prisma.task_templates.create({
        data: {
          name: tpl.name,
          milestone: tpl.milestone,
          task_template_items: {
            create: tpl.items.map((item) => ({
              title: item.title,
              offset_days: item.offset_days,
              category: item.category || null,
            })),
          },
        },
      });
    }

    return prisma.task_templates.findMany({
      include: {
        task_template_items: {
          orderBy: [{ offset_days: "asc" }, { title: "asc" }],
        },
      },
    });
  },

  async findAllByWedding({
    weddingId,
    status,
    priority,
    category,
    assigneeId,
    vendorId,
    search,
  } = {}) {
    const where = { wedding_id: weddingId };
    if (status) where.status = status;
    if (priority) where.priority = priority;
    if (category) {
      where.category = { equals: category, mode: "insensitive" };
    }
    if (assigneeId) where.assignee_id = assigneeId;
    if (vendorId) where.vendor_id = vendorId;
    if (search?.trim()) {
      const keyword = search.trim();
      where.OR = [
        { title: { contains: keyword, mode: "insensitive" } },
        { description: { contains: keyword, mode: "insensitive" } },
        { category: { contains: keyword, mode: "insensitive" } },
      ];
    }

    return prisma.tasks.findMany({
      where,
      orderBy: [{ due_date: "asc" }, { title: "asc" }],
      include: TASK_INCLUDE,
    });
  },

  async findById(id) {
    return prisma.tasks.findUnique({
      where: { id },
      include: TASK_INCLUDE,
    });
  },

  async create(data) {
    return prisma.tasks.create({
      data,
      include: TASK_INCLUDE,
    });
  },

  async createMany(records) {
    if (!records || records.length === 0) return { count: 0 };
    return prisma.tasks.createMany({
      data: records,
    });
  },

  async update(id, data) {
    return prisma.tasks.update({
      where: { id },
      data,
      include: TASK_INCLUDE,
    });
  },

  async delete(id) {
    return prisma.tasks.delete({
      where: { id },
    });
  },
};

export default taskRepository;
