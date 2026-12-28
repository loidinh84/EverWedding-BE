import prisma from "../config/db.js";
import tableRepository, {
  SEAT_ASSIGNMENT_WITH_TABLE_INCLUDE,
  TABLE_INCLUDE,
} from "../repositories/tableRepository.js";
import { sanitizeGuestForViewer } from "../utils/piiSanitizer.js";
import { recordAuditLog } from "../utils/auditLogger.js";
import AppError from "../utils/AppError.js";

const lockTablesInTransaction = async (tx, tableIds = []) => {
  const uniqueSorted = Array.from(new Set(tableIds.filter(Boolean))).sort();
  for (const id of uniqueSorted) {
    await tx.$queryRaw`SELECT id FROM tables WHERE id = ${id}::uuid FOR UPDATE`;
  }
};

const getOccupiedSeatsInTransaction = async (
  tx,
  tableId,
  excludeAssignmentId = null
) => {
  const where = { table_id: tableId };
  if (excludeAssignmentId) {
    where.id = { not: excludeAssignmentId };
  }
  const agg = await tx.seat_assignments.aggregate({
    where,
    _sum: { seat_count: true },
  });
  return agg._sum.seat_count || 0;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const assertValidUuid = (id, label = "ID") => {
  if (!id || !UUID_REGEX.test(String(id))) {
    throw new AppError(`${label} không hợp lệ!`, 400);
  }
};

const assertWeddingAccess = async (
  weddingId,
  user,
  { requireWrite = false } = {}
) => {
  assertValidUuid(weddingId, "Thông tin đám cưới");

  const wedding = await prisma.weddings.findUnique({
    where: { id: weddingId },
    include: {
      wedding_members: {
        select: { user_id: true, member_role: true },
      },
    },
  });

  if (!wedding) {
    throw new AppError("Không tìm thấy thông tin đám cưới!", 404);
  }

  if (user?.role === "admin") {
    return { isAdmin: true, isOwner: false, isViewer: false };
  }

  const isOwner = wedding.owner_id === user?.id;
  const member = wedding.wedding_members.find((m) => m.user_id === user?.id);

  if (!isOwner && !member) {
    throw new AppError(
      "Bạn không có quyền quản trị sơ đồ bàn tiệc của đám cưới này!",
      403
    );
  }

  const isViewer = !isOwner && member?.member_role === "viewer";

  if (requireWrite && isViewer) {
    throw new AppError(
      "Tài khoản cộng tác viên chỉ có quyền xem, không thể chỉnh sửa bàn tiệc & chỗ ngồi!",
      403
    );
  }

  return { isAdmin: false, isOwner, isViewer };
};

const formatTable = (table, { isViewer = false } = {}) => {
  const assignments = (table.seat_assignments || []).map((item) => ({
    ...item,
    guests:
      isViewer && item.guests
        ? sanitizeGuestForViewer(item.guests)
        : item.guests,
  }));

  const occupiedSeats = assignments.reduce(
    (sum, item) => sum + (item.seat_count || 0),
    0
  );

  return {
    ...table,
    seat_assignments: assignments,
    occupiedSeats,
    availableSeats: Math.max(0, table.capacity - occupiedSeats),
  };
};

const tableService = {
  async getTables(weddingId, user) {
    const access = await assertWeddingAccess(weddingId, user);
    const tables = await tableRepository.findAllByWedding(weddingId);
    return tables.map((table) => formatTable(table, access));
  },

  async getTableById(tableId, user) {
    assertValidUuid(tableId, "ID bàn tiệc");
    const table = await tableRepository.findById(tableId);
    if (!table) {
      throw new AppError("Không tìm thấy bàn tiệc!", 404);
    }

    const access = await assertWeddingAccess(table.wedding_id, user);
    return formatTable(table, access);
  },

  async createTable(weddingId, tableData, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    const duplicate = await tableRepository.findByWeddingAndName(
      weddingId,
      tableData.name
    );
    if (duplicate) {
      throw new AppError("Tên bàn này đã tồn tại trong sự kiện!", 409);
    }

    const created = await tableRepository.create({
      wedding_id: weddingId,
      name: tableData.name,
      capacity: tableData.capacity,
      shape: tableData.shape || "round",
      menu: tableData.menu ?? null,
      pos_x: tableData.pos_x ?? 0,
      pos_y: tableData.pos_y ?? 0,
    });

    await recordAuditLog({
      actorId: user?.id || null,
      action: "CREATE_TABLE",
      entityType: "table",
      entityId: created.id,
      newValue: {
        wedding_id: weddingId,
        name: created.name,
        capacity: created.capacity,
      },
    });

    return formatTable(created);
  },

  async updateTable(tableId, updateData, user) {
    assertValidUuid(tableId, "ID bàn tiệc");
    const existing = await tableRepository.findById(tableId);
    if (!existing) {
      throw new AppError("Không tìm thấy bàn tiệc!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    if (
      updateData.name &&
      updateData.name.toLowerCase() !== existing.name.toLowerCase()
    ) {
      const duplicate = await tableRepository.findByWeddingAndName(
        existing.wedding_id,
        updateData.name
      );
      if (duplicate && duplicate.id !== tableId) {
        throw new AppError("Tên bàn này đã tồn tại trong sự kiện!", 409);
      }
    }

    if (updateData.capacity !== undefined) {
      const updated = await prisma.$transaction(async (tx) => {
        await lockTablesInTransaction(tx, [tableId]);
        const occupied = await getOccupiedSeatsInTransaction(tx, tableId);
        if (updateData.capacity < occupied) {
          throw new AppError(
            `Sức chứa mới (${updateData.capacity}) không thể nhỏ hơn số ghế đang sử dụng (${occupied})!`,
            400
          );
        }
        return tx.tables.update({
          where: { id: tableId },
          data: updateData,
          include: TABLE_INCLUDE,
        });
      });
      return formatTable(updated);
    }

    const updated = await tableRepository.update(tableId, updateData);
    return formatTable(updated);
  },

  async updateTablePositions(weddingId, positions, user) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    const ids = Array.from(new Set(positions.map((p) => p.id)));
    const existingTables = await prisma.tables.findMany({
      where: {
        wedding_id: weddingId,
        id: { in: ids },
      },
      select: { id: true },
    });

    if (existingTables.length !== ids.length) {
      throw new AppError(
        "Một hoặc nhiều bàn không tồn tại hoặc không thuộc đám cưới này!",
        404
      );
    }

    const updated = await tableRepository.updatePositions(positions);
    return updated.map((table) => formatTable(table));
  },

  async deleteTable(tableId, user) {
    assertValidUuid(tableId, "ID bàn tiệc");
    const existing = await tableRepository.findById(tableId);
    if (!existing) {
      throw new AppError("Không tìm thấy bàn tiệc!", 404);
    }

    await assertWeddingAccess(existing.wedding_id, user, {
      requireWrite: true,
    });

    await tableRepository.delete(tableId);
    return { id: tableId, message: "Xóa bàn tiệc thành công." };
  },

  async assignSeat(tableId, { guest_id, seat_count, move = false }, user) {
    assertValidUuid(tableId, "ID bàn tiệc");
    assertValidUuid(guest_id, "ID khách mời");

    const table = await tableRepository.findById(tableId);
    if (!table) {
      throw new AppError("Không tìm thấy bàn tiệc!", 404);
    }

    await assertWeddingAccess(table.wedding_id, user, { requireWrite: true });

    const guest = await prisma.guests.findUnique({
      where: { id: guest_id },
      select: {
        id: true,
        wedding_id: true,
        attending_count: true,
      },
    });

    if (!guest) {
      throw new AppError("Không tìm thấy khách mời!", 404);
    }

    if (guest.wedding_id !== table.wedding_id) {
      throw new AppError("Khách mời không thuộc hồ sơ đám cưới này!", 400);
    }

    const effectiveSeatCount =
      seat_count !== undefined
        ? seat_count
        : guest.attending_count > 0
          ? guest.attending_count
          : 1;

    const precheckAssignment =
      await tableRepository.findAssignmentByGuestId(guest_id);

    const lockTableIds = [tableId];
    if (precheckAssignment?.table_id) {
      lockTableIds.push(precheckAssignment.table_id);
    }

    return prisma.$transaction(async (tx) => {
      await lockTablesInTransaction(tx, lockTableIds);

      const lockedTable = await tx.tables.findUnique({
        where: { id: tableId },
        select: { id: true, name: true, capacity: true, wedding_id: true },
      });
      if (!lockedTable) {
        throw new AppError("Không tìm thấy bàn tiệc!", 404);
      }

      const existingAssignment = await tx.seat_assignments.findUnique({
        where: { guest_id },
        include: {
          tables: { select: { id: true, name: true } },
        },
      });

      if (existingAssignment) {
        if (existingAssignment.table_id === tableId) {
          throw new AppError("Khách mời này đã được xếp vào bàn này rồi!", 409);
        }
        if (!move) {
          throw new AppError(
            `Khách mời này đã được xếp ở bàn "${existingAssignment.tables?.name || ""}". Vui lòng chuyển bàn hoặc gỡ chỗ trước!`,
            409
          );
        }
      }

      const occupiedSeats = await getOccupiedSeatsInTransaction(tx, tableId);
      const availableSeats = Math.max(0, lockedTable.capacity - occupiedSeats);

      if (effectiveSeatCount > availableSeats) {
        throw new AppError(
          `Bàn "${lockedTable.name}" không đủ chỗ trống (còn ${availableSeats} ghế, cần ${effectiveSeatCount} ghế)!`,
          400
        );
      }

      const assignment = existingAssignment
        ? await tx.seat_assignments.update({
            where: { id: existingAssignment.id },
            data: {
              table_id: tableId,
              seat_count: effectiveSeatCount,
            },
            include: SEAT_ASSIGNMENT_WITH_TABLE_INCLUDE,
          })
        : await tx.seat_assignments.create({
            data: {
              table_id: tableId,
              guest_id,
              seat_count: effectiveSeatCount,
            },
            include: SEAT_ASSIGNMENT_WITH_TABLE_INCLUDE,
          });

      const newOccupied = occupiedSeats + effectiveSeatCount;
      await recordAuditLog({
        tx,
        actorId: user?.id || null,
        action: "ASSIGN_SEAT",
        entityType: "table",
        entityId: tableId,
        newValue: {
          guest_id,
          table_name: lockedTable.name,
          seat_count: effectiveSeatCount,
          occupiedSeats: newOccupied,
          capacity: lockedTable.capacity,
        },
      });
      return {
        assignment,
        tableStats: {
          tableId,
          capacity: lockedTable.capacity,
          occupiedSeats: newOccupied,
          availableSeats: Math.max(0, lockedTable.capacity - newOccupied),
        },
      };
    });
  },

  async updateSeatAssignment(assignmentId, updateData, user) {
    assertValidUuid(assignmentId, "ID xếp chỗ ngồi");

    const existing = await tableRepository.findAssignmentById(assignmentId);
    if (!existing) {
      throw new AppError("Không tìm thấy thông tin xếp chỗ ngồi!", 404);
    }

    const weddingId = existing.tables.wedding_id;
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    const targetTableId =
      updateData.table_id && updateData.table_id !== existing.table_id
        ? updateData.table_id
        : existing.table_id;

    return prisma.$transaction(async (tx) => {
      await lockTablesInTransaction(tx, [existing.table_id, targetTableId]);

      const currentAssignment = await tx.seat_assignments.findUnique({
        where: { id: assignmentId },
        include: { tables: true },
      });
      if (!currentAssignment) {
        throw new AppError("Không tìm thấy thông tin xếp chỗ ngồi!", 404);
      }

      let targetTable = currentAssignment.tables;
      if (targetTableId !== currentAssignment.table_id) {
        const nextTable = await tx.tables.findUnique({
          where: { id: targetTableId },
        });
        if (!nextTable) {
          throw new AppError("Không tìm thấy bàn đích!", 404);
        }
        if (nextTable.wedding_id !== weddingId) {
          throw new AppError("Bàn đích không thuộc hồ sơ đám cưới này!", 400);
        }
        targetTable = nextTable;
      }

      const nextSeatCount =
        updateData.seat_count !== undefined
          ? updateData.seat_count
          : currentAssignment.seat_count;

      const occupiedExcludingSelf = await getOccupiedSeatsInTransaction(
        tx,
        targetTable.id,
        targetTable.id === currentAssignment.table_id ? assignmentId : null
      );
      const availableSeats = Math.max(
        0,
        targetTable.capacity - occupiedExcludingSelf
      );

      if (nextSeatCount > availableSeats) {
        throw new AppError(
          `Bàn "${targetTable.name}" không đủ chỗ trống (còn ${availableSeats} ghế, cần ${nextSeatCount} ghế)!`,
          400
        );
      }

      const updated = await tx.seat_assignments.update({
        where: { id: assignmentId },
        data: {
          ...(updateData.table_id ? { table_id: updateData.table_id } : {}),
          ...(updateData.seat_count !== undefined
            ? { seat_count: updateData.seat_count }
            : {}),
        },
        include: SEAT_ASSIGNMENT_WITH_TABLE_INCLUDE,
      });

      const newOccupied = occupiedExcludingSelf + nextSeatCount;
      return {
        assignment: updated,
        tableStats: {
          tableId: targetTable.id,
          capacity: targetTable.capacity,
          occupiedSeats: newOccupied,
          availableSeats: Math.max(0, targetTable.capacity - newOccupied),
        },
      };
    });
  },

  async removeSeatAssignment(assignmentId, user) {
    assertValidUuid(assignmentId, "ID xếp chỗ ngồi");

    const existing = await tableRepository.findAssignmentById(assignmentId);
    if (!existing) {
      throw new AppError("Không tìm thấy thông tin xếp chỗ ngồi!", 404);
    }

    await assertWeddingAccess(existing.tables.wedding_id, user, {
      requireWrite: true,
    });

    await tableRepository.deleteAssignment(assignmentId);
    return { id: assignmentId, message: "Đã gỡ khách mời khỏi bàn tiệc." };
  },

  async removeGuestFromTable(tableId, guestId, user) {
    assertValidUuid(tableId, "ID bàn tiệc");
    assertValidUuid(guestId, "ID khách mời");

    const table = await tableRepository.findById(tableId);
    if (!table) {
      throw new AppError("Không tìm thấy bàn tiệc!", 404);
    }

    await assertWeddingAccess(table.wedding_id, user, { requireWrite: true });

    const existing = await tableRepository.findAssignmentByTableAndGuest(
      tableId,
      guestId
    );
    if (!existing) {
      throw new AppError("Khách mời không có trong bàn tiệc này!", 404);
    }

    await tableRepository.deleteAssignment(existing.id);
    return {
      id: existing.id,
      guestId,
      tableId,
      message: "Đã gỡ khách mời khỏi bàn tiệc.",
    };
  },

  async getUnassignedGuests(weddingId, queryParams, user) {
    const access = await assertWeddingAccess(weddingId, user);
    const guests = await tableRepository.findUnassignedGuests({
      weddingId,
      groupId: queryParams.group_id,
      rsvpStatus: queryParams.rsvp_status,
      search: queryParams.search,
    });

    return guests.map((guest) => {
      const safeGuest = access.isViewer
        ? sanitizeGuestForViewer(guest)
        : guest;
      return {
        ...safeGuest,
        suggestedSeatCount:
          guest.attending_count > 0 ? guest.attending_count : 1,
      };
    });
  },

  async autoAssignByGroup(
    weddingId,
    {
      group_id = null,
      only_attending = false,
      include_declined = false,
      reset_existing = false,
    } = {},
    user
  ) {
    await assertWeddingAccess(weddingId, user, { requireWrite: true });

    if (group_id) {
      const group = await prisma.guest_groups.findUnique({
        where: { id: group_id },
        select: { id: true, wedding_id: true },
      });
      if (!group || group.wedding_id !== weddingId) {
        throw new AppError(
          "Nhóm khách mời không tồn tại hoặc không thuộc đám cưới này!",
          404
        );
      }
    }

    if (reset_existing) {
      await tableRepository.deleteAssignmentsByWedding({
        weddingId,
        groupId: group_id || undefined,
      });
    }

    const tables = await tableRepository.findAllByWedding(weddingId);
    if (tables.length === 0) {
      throw new AppError(
        "Chưa có bàn tiệc nào trong sự kiện! Vui lòng tạo bàn trước khi tự động xếp chỗ.",
        400
      );
    }

    const rawUnassigned = await tableRepository.findUnassignedGuests({
      weddingId,
      groupId: group_id || undefined,
    });

    const ATTENDING_STATUSES = new Set(["attending", "accepted"]);
    const candidates = rawUnassigned.filter((guest) => {
      if (only_attending) {
        return ATTENDING_STATUSES.has(guest.rsvp_status);
      }
      if (!include_declined && guest.rsvp_status === "declined") {
        return false;
      }
      return true;
    });

    if (candidates.length === 0) {
      const summary = await tableRepository.getSummary(weddingId);
      return {
        assignedCount: 0,
        assignedSeats: 0,
        unassignedCount: 0,
        assignments: [],
        unassigned: [],
        summary,
      };
    }

    // Track live table state (remaining seats & groups currently seated at each table)
    const tableStates = tables.map((table) => {
      const occupied = (table.seat_assignments || []).reduce(
        (sum, item) => sum + (item.seat_count || 0),
        0
      );
      const groupIds = new Set();
      for (const item of table.seat_assignments || []) {
        if (item.guests?.group_id) {
          groupIds.add(item.guests.group_id);
        }
      }
      return {
        id: table.id,
        name: table.name,
        capacity: table.capacity,
        occupiedSeats: occupied,
        availableSeats: Math.max(0, table.capacity - occupied),
        groupIds,
      };
    });

    // Cluster candidates by group_id (named groups first by total seat demand desc, ungrouped last)
    const buckets = new Map();
    for (const guest of candidates) {
      const key = guest.group_id || "__UNGROUPED__";
      const seatCount = guest.attending_count > 0 ? guest.attending_count : 1;
      if (!buckets.has(key)) {
        buckets.set(key, {
          groupId: guest.group_id || null,
          totalSeats: 0,
          guests: [],
        });
      }
      const bucket = buckets.get(key);
      bucket.totalSeats += seatCount;
      bucket.guests.push({ guest, seatCount });
    }

    const orderedBuckets = Array.from(buckets.values()).sort((a, b) => {
      if (a.groupId && !b.groupId) return -1;
      if (!a.groupId && b.groupId) return 1;
      return b.totalSeats - a.totalSeats;
    });

    const pickTableForGuest = (groupId, seatCount) => {
      const fitting = tableStates.filter((t) => t.availableSeats >= seatCount);
      if (fitting.length === 0) return null;

      // 1. Prefer table that already holds members from the same group (best-fit remaining)
      if (groupId) {
        const sameGroup = fitting
          .filter((t) => t.groupIds.has(groupId))
          .sort((a, b) => a.availableSeats - b.availableSeats);
        if (sameGroup.length > 0) return sameGroup[0];
      }

      // 2. Otherwise prefer a completely empty table so the group gets a dedicated table
      const emptyTables = fitting
        .filter((t) => t.occupiedSeats === 0)
        .sort((a, b) => a.availableSeats - b.availableSeats);
      if (emptyTables.length > 0) return emptyTables[0];

      // 3. Fallback: best-fit available table
      return fitting.sort((a, b) => a.availableSeats - b.availableSeats)[0];
    };

    const plannedAssignments = [];
    const unassigned = [];

    for (const bucket of orderedBuckets) {
      bucket.guests.sort((a, b) => b.seatCount - a.seatCount);

      for (const { guest, seatCount } of bucket.guests) {
        const target = pickTableForGuest(bucket.groupId, seatCount);
        if (!target) {
          unassigned.push({
            guest_id: guest.id,
            full_name: guest.full_name,
            group_id: guest.group_id,
            seat_count: seatCount,
            reason: `Không còn bàn nào đủ ${seatCount} ghế trống liên tiếp.`,
          });
          continue;
        }

        target.occupiedSeats += seatCount;
        target.availableSeats -= seatCount;
        if (bucket.groupId) {
          target.groupIds.add(bucket.groupId);
        }

        plannedAssignments.push({
          table_id: target.id,
          guest_id: guest.id,
          seat_count: seatCount,
        });
      }
    }

    const createdAssignments =
      await tableRepository.createAssignmentsBatch(plannedAssignments);
    const summary = await tableRepository.getSummary(weddingId);

    const assignedSeats = plannedAssignments.reduce(
      (sum, item) => sum + item.seat_count,
      0
    );

    return {
      assignedCount: createdAssignments.length,
      assignedSeats,
      unassignedCount: unassigned.length,
      assignments: createdAssignments,
      unassigned,
      summary,
    };
  },

  async getSummary(weddingId, user) {
    await assertWeddingAccess(weddingId, user);
    return tableRepository.getSummary(weddingId);
  },
};

export default tableService;
