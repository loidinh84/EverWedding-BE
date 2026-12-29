import prisma from "../config/db.js";
import taskRepository from "../repositories/taskRepository.js";
import {
  TASK_MILESTONES,
  inferMilestoneFromOffset,
} from "../constants/taskTemplates.js";
import AppError from "../utils/AppError.js";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

const toDateOnlyString = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
};

const utcDayMs = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

const diffDaysUtc = (targetDate, baseDate = new Date()) => {
  const targetStr = toDateOnlyString(targetDate);
  if (!targetStr) return null;
  const [ty, tm, td] = targetStr.split("-").map(Number);
  const targetMs = Date.UTC(ty, tm - 1, td);
  return Math.round((targetMs - utcDayMs(baseDate)) / MS_PER_DAY);
};

const assertWeddingAccess = async (
  weddingId,
  user,
  { requireWrite = false } = {}
) => {
  assertValidUuid(weddingId, "Thông tin đám cưới");

  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    select: {
      id: true,
      owner_id: true,
      title: true,
      wedding_date: true,
      wedding_members: {
        select: { user_id: true, member_role: true },
      },
    },
  });

  if (!wedding) {
    throw new AppError("Không tìm thấy thông tin đám cưới!", 404);
  }

  if (user?.role === "admin") {
    return { wedding, isAdmin: true, isOwner: false, isViewer: false };
  }

  const isOwner = wedding.owner_id === user?.id;
  const member = wedding.wedding_members.find((m) => m.user_id === user?.id);

  if (!isOwner && !member) {
    throw new AppError(
      "Bạn không có quyền quản trị checklist công việc của đám cưới này!",
      403
    );
  }

  const isViewer = !isOwner && member?.member_role === "viewer";
  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa công việc!",
      403
    );
  }

  return { wedding, isAdmin: false, isOwner, isViewer };
};

const assertValidAssignee = async (assigneeId, wedding) => {
  if (!assigneeId) return;
  const allowedIds = new Set([
    wedding.owner_id,
    ...wedding.wedding_members.map((m) => m.user_id),
  ]);
  if (!allowedIds.has(assigneeId)) {
    throw new AppError(
      "Người được giao việc phải là chủ sự kiện hoặc cộng tác viên của đám cưới!",
      400
    );
  }
};

const assertValidVendor = async (vendorId, weddingId) => {
  if (!vendorId) return;
  const vendor = await prisma.vendors.findUnique({
    where: { id: vendorId },
    select: { id: true, wedding_id: true },
  });
  if (!vendor || vendor.wedding_id !== weddingId) {
    throw new AppError(
      "Nhà cung cấp không tồn tại hoặc không thuộc đám cưới này!",
      404
    );
  }
};

const toDbTaskStatus = (status) => {
  if (status === "in_progress") return "doing";
  return status;
};

const fromDbTaskStatus = (status) => {
  if (status === "doing") return "in_progress";
  return status || "todo";
};

const serializeTask = (task, weddingDate = null) => {
  const normalizedStatus = fromDbTaskStatus(task.status);
  const dueDateStr = toDateOnlyString(task.due_date);
  const daysUntilDue = dueDateStr ? diffDaysUtc(dueDateStr) : null;
  const isOverdue =
    normalizedStatus !== "done" && daysUntilDue !== null && daysUntilDue < 0;

  let milestone = "unscheduled";
  if (dueDateStr && weddingDate) {
    const daysBeforeWedding = diffDaysUtc(weddingDate, dueDateStr);
    milestone = inferMilestoneFromOffset(daysBeforeWedding);
  }

  return {
    id: task.id,
    wedding_id: task.wedding_id,
    assignee_id: task.assignee_id ?? null,
    vendor_id: task.vendor_id ?? null,
    title: task.title,
    description: task.description ?? null,
    due_date: dueDateStr,
    priority: task.priority,
    status: normalizedStatus,
    category: task.category ?? null,
    assignee: task.users ?? null,
    vendor: task.vendors ?? null,
    daysUntilDue,
    isOverdue,
    milestone,
  };
};

const sortTemplatesByMilestone = (templates) => {
  const order = new Map(TASK_MILESTONES.map((m, idx) => [m, idx]));
  return [...templates].sort(
    (a, b) => (order.get(a.milestone) ?? 99) - (order.get(b.milestone) ?? 99)
  );
};

const taskService = {
  async getTemplates() {
    const raw = await taskRepository.ensureDefaultTemplates();
    return sortTemplatesByMilestone(raw);
  },

  async initFromTemplates(weddingId, { milestones } = {}, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user, {
      requireWrite: true,
    });

    const allTemplates = await taskRepository.ensureDefaultTemplates();
    const selectedTemplates =
      Array.isArray(milestones) && milestones.length > 0
        ? allTemplates.filter((t) => milestones.includes(t.milestone))
        : allTemplates;

    const existingTasks = await taskRepository.findAllByWedding({ weddingId });
    const existingTitles = new Set(
      existingTasks.map((t) => t.title.trim().toLowerCase())
    );

    const weddingDateMs = wedding.wedding_date
      ? utcDayMs(wedding.wedding_date)
      : null;

    const toCreate = [];
    for (const tpl of sortTemplatesByMilestone(selectedTemplates)) {
      for (const item of tpl.task_template_items || []) {
        const key = item.title.trim().toLowerCase();
        if (existingTitles.has(key)) continue;
        existingTitles.add(key);

        const dueDate =
          weddingDateMs !== null
            ? new Date(weddingDateMs + item.offset_days * MS_PER_DAY)
            : null;

        toCreate.push({
          wedding_id: weddingId,
          title: item.title,
          due_date: dueDate,
          priority:
            tpl.milestone === "1w" || tpl.milestone === "wedding_day"
              ? "high"
              : "medium",
          status: "todo",
          category: item.category || null,
        });
      }
    }

    const result = await taskRepository.createMany(toCreate);
    const summary = await this.getSummary(weddingId, user);

    return {
      createdCount: result.count,
      summary,
    };
  },

  async getTasks(weddingId, queryParams, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user);

    const rawTasks = await taskRepository.findAllByWedding({
      weddingId,
      status: queryParams.status ? toDbTaskStatus(queryParams.status) : undefined,
      priority: queryParams.priority,
      category: queryParams.category,
      assigneeId: queryParams.assignee_id,
      vendorId: queryParams.vendor_id,
      search: queryParams.search,
    });

    let serialized = rawTasks.map((t) =>
      serializeTask(t, wedding.wedding_date)
    );

    if (queryParams.milestone) {
      serialized = serialized.filter(
        (t) => t.milestone === queryParams.milestone
      );
    }

    const safePage = Math.max(1, Number(queryParams.page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(queryParams.limit) || 50));
    const total = serialized.length;
    const start = (safePage - 1) * safeLimit;
    const items = serialized.slice(start, start + safeLimit);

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

  async getTaskById(taskId, user) {
    assertValidUuid(taskId, "ID công việc");
    const task = await taskRepository.findById(taskId);
    if (!task) {
      throw new AppError("Không tìm thấy công việc!", 404);
    }

    const { wedding } = await assertWeddingAccess(task.wedding_id, user);
    return serializeTask(task, wedding.wedding_date);
  },

  async createTask(weddingId, payload, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user, {
      requireWrite: true,
    });

    await assertValidAssignee(payload.assignee_id, wedding);
    await assertValidVendor(payload.vendor_id, weddingId);

    const created = await taskRepository.create({
      wedding_id: weddingId,
      assignee_id: payload.assignee_id || null,
      vendor_id: payload.vendor_id || null,
      title: payload.title,
      description: payload.description || null,
      due_date: payload.due_date ? new Date(payload.due_date) : null,
      priority: payload.priority || "medium",
      status: toDbTaskStatus(payload.status || "todo"),
      category: payload.category || null,
    });

    return serializeTask(created, wedding.wedding_date);
  },

  async updateTask(taskId, payload, user) {
    assertValidUuid(taskId, "ID công việc");
    const existing = await taskRepository.findById(taskId);
    if (!existing) {
      throw new AppError("Không tìm thấy công việc!", 404);
    }

    const { wedding } = await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (payload.assignee_id !== undefined) {
      await assertValidAssignee(payload.assignee_id, wedding);
    }
    if (payload.vendor_id !== undefined) {
      await assertValidVendor(payload.vendor_id, existing.wedding_id);
    }

    const updateData = {};
    if (payload.assignee_id !== undefined) {
      updateData.assignee_id = payload.assignee_id;
    }
    if (payload.vendor_id !== undefined) {
      updateData.vendor_id = payload.vendor_id;
    }
    if (payload.title !== undefined) updateData.title = payload.title;
    if (payload.description !== undefined) {
      updateData.description = payload.description;
    }
    if (payload.due_date !== undefined) {
      updateData.due_date = payload.due_date ? new Date(payload.due_date) : null;
    }
    if (payload.priority !== undefined) updateData.priority = payload.priority;
    if (payload.status !== undefined) {
      updateData.status = toDbTaskStatus(payload.status);
    }
    if (payload.category !== undefined) updateData.category = payload.category;

    const updated = await taskRepository.update(taskId, updateData);
    return serializeTask(updated, wedding.wedding_date);
  },

  async deleteTask(taskId, user) {
    assertValidUuid(taskId, "ID công việc");
    const existing = await taskRepository.findById(taskId);
    if (!existing) {
      throw new AppError("Không tìm thấy công việc!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    await taskRepository.delete(taskId);
    return { id: taskId, message: "Xóa công việc thành công." };
  },

  async getSummary(weddingId, user) {
    const { wedding } = await assertWeddingAccess(weddingId, user);
    const rawTasks = await taskRepository.findAllByWedding({ weddingId });
    const tasks = rawTasks.map((t) => serializeTask(t, wedding.wedding_date));

    let todoCount = 0;
    let inProgressCount = 0;
    let doneCount = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;
    const byMilestone = {};
    const byCategory = {};

    for (const m of [...TASK_MILESTONES, "unscheduled"]) {
      byMilestone[m] = { total: 0, done: 0 };
    }

    for (const task of tasks) {
      if (task.status === "done") doneCount += 1;
      else if (task.status === "in_progress") inProgressCount += 1;
      else todoCount += 1;

      if (task.isOverdue) {
        overdueCount += 1;
      } else if (
        task.status !== "done" &&
        task.daysUntilDue !== null &&
        task.daysUntilDue >= 0 &&
        task.daysUntilDue <= 7
      ) {
        dueSoonCount += 1;
      }

      if (!byMilestone[task.milestone]) {
        byMilestone[task.milestone] = { total: 0, done: 0 };
      }
      byMilestone[task.milestone].total += 1;
      if (task.status === "done") {
        byMilestone[task.milestone].done += 1;
      }

      const catKey = task.category || "Khác";
      if (!byCategory[catKey]) {
        byCategory[catKey] = { total: 0, done: 0 };
      }
      byCategory[catKey].total += 1;
      if (task.status === "done") {
        byCategory[catKey].done += 1;
      }
    }

    const totalTasks = tasks.length;
    const completionPercent =
      totalTasks > 0 ? Math.round((doneCount / totalTasks) * 10000) / 100 : 0;

    return {
      weddingId,
      weddingDate: toDateOnlyString(wedding.wedding_date),
      totalTasks,
      todoCount,
      inProgressCount,
      doneCount,
      overdueCount,
      dueSoonCount,
      completionPercent,
      byMilestone,
      byCategory,
    };
  },
};

export default taskService;
