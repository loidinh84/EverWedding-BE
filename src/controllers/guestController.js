import guestService from "../services/guestService.js";
import {
  createGuestSchema,
  updateGuestSchema,
  filterGuestQuerySchema,
  rsvpResponseSchema,
  createGuestGroupSchema,
  updateGuestGroupSchema,
} from "../dtos/guestDto.js";
import AppError from "../utils/AppError.js";

const guestController = {
  async createGuest(req, res, next) {
    try {
      const validatedData = createGuestSchema.parse(req.body);
      const { wedding_id, ...guestData } = validatedData;

      const newGuest = await guestService.createGuest(
        wedding_id,
        guestData,
        req.user
      );

      res.status(201).json({
        status: "success",
        message: "Tạo khách mời thành công.",
        data: newGuest,
      });
    } catch (err) {
      next(err);
    }
  },

  async getGuests(req, res, next) {
    try {
      const validatedQuery = filterGuestQuerySchema.parse(req.query);
      const result = await guestService.getGuests(
        validatedQuery.wedding_id,
        validatedQuery,
        req.user
      );

      res.status(200).json({
        status: "success",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async getStats(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ", 400);
      }

      const stats = await guestService.getStats(wedding_id, req.user);

      res.status(200).json({
        status: "success",
        data: stats,
      });
    } catch (err) {
      next(err);
    }
  },

  async getGuestById(req, res, next) {
    try {
      const { id } = req.params;
      const guest = await guestService.getGuestById(id, req.user);

      res.status(200).json({
        status: "success",
        data: guest,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateGuest(req, res, next) {
    try {
      const { id } = req.params;
      const validatedData = updateGuestSchema.parse(req.body);

      const updatedGuest = await guestService.updateGuest(
        id,
        validatedData,
        req.user
      );

      res.status(200).json({
        status: "success",
        message: "Cập nhật thông tin khách mời thành công.",
        data: updatedGuest,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteGuest(req, res, next) {
    try {
      const { id } = req.params;
      const result = await guestService.deleteGuest(id, req.user);

      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  },

  async getGuestGroups(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ", 400);
      }

      const groups = await guestService.getGuestGroups(wedding_id, req.user);

      res.status(200).json({
        status: "success",
        data: groups,
      });
    } catch (err) {
      next(err);
    }
  },

  async createGuestGroup(req, res, next) {
    try {
      const validatedData = createGuestGroupSchema.parse(req.body);
      const { wedding_id, ...groupData } = validatedData;

      const group = await guestService.createGuestGroup(
        wedding_id,
        groupData,
        req.user
      );

      res.status(201).json({
        status: "success",
        message: "Tạo nhóm khách mời thành công.",
        data: group,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateGuestGroup(req, res, next) {
    try {
      const { groupId } = req.params;
      const validatedData = updateGuestGroupSchema.parse(req.body);

      const group = await guestService.updateGuestGroup(
        groupId,
        validatedData,
        req.user
      );

      res.status(200).json({
        status: "success",
        message: "Cập nhật nhóm khách mời thành công.",
        data: group,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteGuestGroup(req, res, next) {
    try {
      const { groupId } = req.params;
      const result = await guestService.deleteGuestGroup(groupId, req.user);

      res.status(200).json({
        status: "success",
        message: result.message,
      });
    } catch (err) {
      next(err);
    }
  },

  async getGuestByToken(req, res, next) {
    try {
      const { token } = req.params;
      const guest = await guestService.getUserByToken(token);

      res.status(200).json({
        status: "success",
        data: { guest },
      });
    } catch (err) {
      next(err);
    }
  },

  async respondRsvp(req, res, next) {
    try {
      const { token } = req.params;
      const validatedData = rsvpResponseSchema.parse(req.body);

      const updatedGuest = await guestService.respondRsvp(token, validatedData);

      res.status(200).json({
        status: "success",
        message: "Xác nhận tham dự thành công! Cảm ơn bạn.",
        data: updatedGuest,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default guestController;
