import vendorService from "../services/vendorService.js";
import {
  createServiceCategorySchema,
  createVendorPaymentSchema,
  createVendorSchema,
  filterVendorQuerySchema,
  notifyVendorRemindersSchema,
  updateVendorPaymentSchema,
  updateVendorSchema,
  upsertVendorContractSchema,
  vendorRemindersQuerySchema,
} from "../dtos/vendorDto.js";
import AppError from "../utils/AppError.js";

const vendorController = {
  async getServiceCategories(req, res, next) {
    try {
      const data = await vendorService.getServiceCategories();
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async createServiceCategory(req, res, next) {
    try {
      const validated = createServiceCategorySchema.parse(req.body || {});
      const data = await vendorService.createServiceCategory(validated);
      res.status(201).json({
        status: "success",
        message: "Tạo danh mục dịch vụ thành công.",
        data,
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

      const data = await vendorService.getSummary(wedding_id, req.user);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async getPaymentReminders(req, res, next) {
    try {
      const validated = vendorRemindersQuerySchema.parse(req.query);
      const data = await vendorService.getPaymentReminders(
        validated.wedding_id,
        validated,
        req.user
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async notifyPaymentReminders(req, res, next) {
    try {
      const validated = notifyVendorRemindersSchema.parse(req.body || {});
      const data = await vendorService.dispatchPaymentReminderNotifications(
        validated.wedding_id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: `Đã xử lý ${data.matchedRemindersCount} nhắc hạn thanh toán/đặt cọc.`,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getVendors(req, res, next) {
    try {
      const validated = filterVendorQuerySchema.parse(req.query);
      const result = await vendorService.getVendors(
        validated.wedding_id,
        validated,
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

  async getVendorById(req, res, next) {
    try {
      const data = await vendorService.getVendorById(req.params.id, req.user);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async createVendor(req, res, next) {
    try {
      const validated = createVendorSchema.parse(req.body || {});
      const { wedding_id, ...vendorData } = validated;
      const data = await vendorService.createVendor(
        wedding_id,
        vendorData,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Thêm nhà cung cấp thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateVendor(req, res, next) {
    try {
      const validated = updateVendorSchema.parse(req.body || {});
      const data = await vendorService.updateVendor(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật nhà cung cấp thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteVendor(req, res, next) {
    try {
      const result = await vendorService.deleteVendor(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        message: result.message,
        data: { id: result.id },
      });
    } catch (err) {
      next(err);
    }
  },

  async upsertContract(req, res, next) {
    try {
      const validated = upsertVendorContractSchema.parse(req.body || {});
      const data = await vendorService.upsertContract(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Đã lưu thông tin hợp đồng nhà cung cấp.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getVendorPayments(req, res, next) {
    try {
      const data = await vendorService.getVendorPayments(
        req.params.id,
        req.user
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async createVendorPayment(req, res, next) {
    try {
      const validated = createVendorPaymentSchema.parse(req.body || {});
      const result = await vendorService.createVendorPayment(
        req.params.id,
        validated,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Đã thêm đợt thanh toán/đặt cọc nhà cung cấp.",
        data: result.payment,
        budgetAlerts: result.budgetAlerts,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateVendorPayment(req, res, next) {
    try {
      const validated = updateVendorPaymentSchema.parse(req.body || {});
      const result = await vendorService.updateVendorPayment(
        req.params.expenseId,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Đã cập nhật đợt thanh toán nhà cung cấp.",
        data: result.payment,
        budgetAlerts: result.budgetAlerts,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default vendorController;
