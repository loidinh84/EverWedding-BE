import tableService from "../services/tableService.js";
import {
  assignSeatSchema,
  autoAssignSeatsSchema,
  createTableSchema,
  unassignedGuestsQuerySchema,
  updateSeatAssignmentSchema,
  updateTablePositionsSchema,
  updateTableSchema,
} from "../dtos/tableDto.js";
import AppError from "../utils/AppError.js";

const tableController = {
  async getTables(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const tables = await tableService.getTables(wedding_id, req.user);
      res.status(200).json({
        status: "success",
        data: tables,
      });
    } catch (err) {
      next(err);
    }
  },

  async getTableById(req, res, next) {
    try {
      const table = await tableService.getTableById(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        data: table,
      });
    } catch (err) {
      next(err);
    }
  },

  async createTable(req, res, next) {
    try {
      const validated = createTableSchema.parse(req.body);
      const { wedding_id, ...tableData } = validated;

      const table = await tableService.createTable(
        wedding_id,
        tableData,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Tạo bàn tiệc thành công.",
        data: table,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateTable(req, res, next) {
    try {
      const validated = updateTableSchema.parse(req.body);
      const table = await tableService.updateTable(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật bàn tiệc thành công.",
        data: table,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateTablePositions(req, res, next) {
    try {
      const validated = updateTablePositionsSchema.parse(req.body);
      const tables = await tableService.updateTablePositions(
        validated.wedding_id,
        validated.positions,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Đã cập nhật vị trí sơ đồ bàn tiệc.",
        data: tables,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteTable(req, res, next) {
    try {
      const result = await tableService.deleteTable(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  },

  async assignSeat(req, res, next) {
    try {
      const validated = assignSeatSchema.parse(req.body);
      const result = await tableService.assignSeat(
        req.params.id,
        validated,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Xếp chỗ ngồi thành công.",
        data: result.assignment,
        tableStats: result.tableStats,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateSeatAssignment(req, res, next) {
    try {
      const validated = updateSeatAssignmentSchema.parse(req.body);
      const result = await tableService.updateSeatAssignment(
        req.params.assignmentId,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật chỗ ngồi thành công.",
        data: result.assignment,
        tableStats: result.tableStats,
      });
    } catch (err) {
      next(err);
    }
  },

  async removeSeatAssignment(req, res, next) {
    try {
      const result = await tableService.removeSeatAssignment(
        req.params.assignmentId,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  },

  async removeGuestFromTable(req, res, next) {
    try {
      const result = await tableService.removeGuestFromTable(
        req.params.id,
        req.params.guestId,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  },

  async getUnassignedGuests(req, res, next) {
    try {
      const validated = unassignedGuestsQuerySchema.parse(req.query);
      const guests = await tableService.getUnassignedGuests(
        validated.wedding_id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        data: guests,
      });
    } catch (err) {
      next(err);
    }
  },

  async autoAssignByGroup(req, res, next) {
    try {
      const validated = autoAssignSeatsSchema.parse(req.body);
      const { wedding_id, ...options } = validated;
      const result = await tableService.autoAssignByGroup(
        wedding_id,
        options,
        req.user
      );
      res.status(200).json({
        status: "success",
        message:
          result.assignedCount > 0
            ? `Đã tự động xếp chỗ cho ${result.assignedCount} khách mời (${result.assignedSeats} ghế).`
            : "Không có khách mời nào được xếp thêm vào bàn.",
        data: result,
      });
    } catch (err) {
      next(err);
    }
  },

  async getSummary(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const summary = await tableService.getSummary(wedding_id, req.user);
      res.status(200).json({
        status: "success",
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default tableController;
