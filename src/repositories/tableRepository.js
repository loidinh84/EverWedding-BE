import prisma from "../config/db.js";

const ATTENDING_STATUSES = ["attending", "accepted"];

export const SEAT_ASSIGNMENT_INCLUDE = {
  guests: {
    include: {
      guest_groups: {
        select: {
          id: true,
          name: true,
          side: true,
        },
      },
    },
  },
};

export const TABLE_INCLUDE = {
  seat_assignments: {
    orderBy: { id: "asc" },
    include: SEAT_ASSIGNMENT_INCLUDE,
  },
};

export const SEAT_ASSIGNMENT_WITH_TABLE_INCLUDE = {
  ...SEAT_ASSIGNMENT_INCLUDE,
  tables: {
    select: {
      id: true,
      name: true,
      capacity: true,
      shape: true,
      menu: true,
    },
  },
};

const tableRepository = {
  async findById(id) {
    return prisma.tables.findUnique({
      where: { id },
      include: TABLE_INCLUDE,
    });
  },

  async findByWeddingAndName(weddingId, name) {
    return prisma.tables.findFirst({
      where: {
        wedding_id: weddingId,
        name: { equals: name, mode: "insensitive" },
      },
    });
  },

  async findAllByWedding(weddingId) {
    return prisma.tables.findMany({
      where: { wedding_id: weddingId },
      orderBy: { name: "asc" },
      include: TABLE_INCLUDE,
    });
  },

  async create(data) {
    return prisma.tables.create({
      data,
      include: TABLE_INCLUDE,
    });
  },

  async update(id, data) {
    return prisma.tables.update({
      where: { id },
      data,
      include: TABLE_INCLUDE,
    });
  },

  async delete(id) {
    return prisma.tables.delete({
      where: { id },
    });
  },

  async updatePositions(positions) {
    return prisma.$transaction(
      positions.map((item) =>
        prisma.tables.update({
          where: { id: item.id },
          data: {
            pos_x: item.pos_x,
            pos_y: item.pos_y,
          },
          include: TABLE_INCLUDE,
        })
      )
    );
  },

  async findAssignmentById(assignmentId) {
    return prisma.seat_assignments.findUnique({
      where: { id: assignmentId },
      include: {
        ...SEAT_ASSIGNMENT_INCLUDE,
        tables: true,
      },
    });
  },

  async findAssignmentByGuestId(guestId) {
    return prisma.seat_assignments.findUnique({
      where: { guest_id: guestId },
      include: {
        ...SEAT_ASSIGNMENT_INCLUDE,
        tables: true,
      },
    });
  },

  async findAssignmentByTableAndGuest(tableId, guestId) {
    return prisma.seat_assignments.findFirst({
      where: {
        table_id: tableId,
        guest_id: guestId,
      },
      include: {
        ...SEAT_ASSIGNMENT_INCLUDE,
        tables: true,
      },
    });
  },

  async createAssignment(data) {
    return prisma.seat_assignments.create({
      data,
      include: {
        ...SEAT_ASSIGNMENT_INCLUDE,
        tables: {
          select: {
            id: true,
            name: true,
            capacity: true,
            shape: true,
            menu: true,
          },
        },
      },
    });
  },

  async createAssignmentsBatch(assignments) {
    if (!assignments || assignments.length === 0) return [];
    return prisma.$transaction(
      assignments.map((item) =>
        prisma.seat_assignments.create({
          data: item,
          include: {
            ...SEAT_ASSIGNMENT_INCLUDE,
            tables: {
              select: {
                id: true,
                name: true,
                capacity: true,
                shape: true,
                menu: true,
              },
            },
          },
        })
      )
    );
  },

  async updateAssignment(assignmentId, data) {
    return prisma.seat_assignments.update({
      where: { id: assignmentId },
      data,
      include: {
        ...SEAT_ASSIGNMENT_INCLUDE,
        tables: {
          select: {
            id: true,
            name: true,
            capacity: true,
            shape: true,
            menu: true,
          },
        },
      },
    });
  },

  async deleteAssignmentsByWedding({ weddingId, groupId } = {}) {
    return prisma.seat_assignments.deleteMany({
      where: {
        guests: {
          wedding_id: weddingId,
          ...(groupId ? { group_id: groupId } : {}),
        },
      },
    });
  },

  async deleteAssignment(assignmentId) {
    return prisma.seat_assignments.delete({
      where: { id: assignmentId },
    });
  },

  async getOccupiedSeats(tableId, excludeAssignmentId = null) {
    const where = { table_id: tableId };
    if (excludeAssignmentId) {
      where.id = { not: excludeAssignmentId };
    }
    const agg = await prisma.seat_assignments.aggregate({
      where,
      _sum: { seat_count: true },
    });
    return agg._sum.seat_count || 0;
  },

  async findUnassignedGuests({ weddingId, groupId, rsvpStatus, search } = {}) {
    const where = {
      wedding_id: weddingId,
      seat_assignments: null,
    };

    if (groupId) {
      where.group_id = groupId;
    }

    if (rsvpStatus) {
      where.rsvp_status = ATTENDING_STATUSES.includes(rsvpStatus)
        ? { in: ATTENDING_STATUSES }
        : rsvpStatus;
    }

    if (search?.trim()) {
      const keyword = search.trim();
      where.OR = [
        { full_name: { contains: keyword, mode: "insensitive" } },
        { phone: { contains: keyword, mode: "insensitive" } },
        { email: { contains: keyword, mode: "insensitive" } },
      ];
    }

    return prisma.guests.findMany({
      where,
      orderBy: { full_name: "asc" },
      include: {
        guest_groups: {
          select: {
            id: true,
            name: true,
            side: true,
          },
        },
      },
    });
  },

  async getSummary(weddingId) {
    const [tables, totalGuests, unassignedGuests] = await Promise.all([
      prisma.tables.findMany({
        where: { wedding_id: weddingId },
        select: {
          id: true,
          capacity: true,
          seat_assignments: {
            select: { seat_count: true },
          },
        },
      }),
      prisma.guests.count({
        where: { wedding_id: weddingId },
      }),
      prisma.guests.count({
        where: {
          wedding_id: weddingId,
          seat_assignments: null,
        },
      }),
    ]);

    let totalCapacity = 0;
    let assignedSeats = 0;
    let assignedGuests = 0;
    let fullTables = 0;

    for (const table of tables) {
      totalCapacity += table.capacity;
      const tableUsed = table.seat_assignments.reduce(
        (sum, item) => sum + (item.seat_count || 0),
        0
      );
      assignedSeats += tableUsed;
      assignedGuests += table.seat_assignments.length;
      if (tableUsed >= table.capacity) {
        fullTables += 1;
      }
    }

    return {
      totalTables: tables.length,
      totalCapacity,
      assignedSeats,
      availableSeats: Math.max(0, totalCapacity - assignedSeats),
      totalGuests,
      assignedGuests,
      unassignedGuests,
      fullTables,
    };
  },
};

export default tableRepository;
