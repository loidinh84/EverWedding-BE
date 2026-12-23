import subscriptionService from "../services/subscriptionService.js";
import {
  activateFreePlanSchema,
  createOrderSchema,
} from "../dtos/subscriptionDto.js";

const subscriptionController = {
  getPublicPlans(req, res, next) {
    try {
      const lang = req.query?.lang === "en" ? "en" : "vi";
      const data = subscriptionService.getPublicPlans(lang);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async getMySubscription(req, res, next) {
    try {
      const weddingId = req.query?.wedding_id || null;
      const data = await subscriptionService.getMySubscription(
        req.user.id,
        weddingId
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async activateFreePlan(req, res, next) {
    try {
      const validated = activateFreePlanSchema.parse(req.body || {});
      const subscription = await subscriptionService.activateFreePlan(
        req.user.id,
        validated
      );
      res.status(200).json({
        status: "success",
        message: "Đã kích hoạt Gói Cơ Bản.",
        data: subscription,
      });
    } catch (err) {
      next(err);
    }
  },

  async createOrder(req, res, next) {
    try {
      const validated = createOrderSchema.parse(req.body || {});
      const order = await subscriptionService.createOrder(
        req.user.id,
        validated
      );
      res.status(201).json({
        status: "success",
        message: "Đã tạo đơn nâng cấp gói.",
        data: order,
      });
    } catch (err) {
      next(err);
    }
  },

  async confirmOrderPayment(req, res, next) {
    try {
      const data = await subscriptionService.confirmOrderPayment(
        req.user,
        req.params.id
      );
      res.status(200).json({
        status: "success",
        message: data.idempotent
          ? "Đơn hàng đã được xác nhận thanh toán trước đó."
          : "Thanh toán & kích hoạt gói thành công!",
        data,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default subscriptionController;
