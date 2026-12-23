import giftService from "../services/giftService.js";
import {
  bankAccountSchema,
  createGiftSchema,
  publicGiftSchema,
  updateGiftSchema,
} from "../dtos/giftDto.js";
import AppError from "../utils/AppError.js";

const giftController = {
  async listByWedding(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thiếu thông tin đám cưới (wedding_id).", 400);
      }

      const data = await giftService.listByWedding(
        wedding_id,
        req.query,
        req.user
      );
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async createGift(req, res, next) {
    try {
      const validated = createGiftSchema.parse(req.body || {});
      const gift = await giftService.createGift(validated, req.user);
      res.status(201).json({
        status: "success",
        message: "Đã ghi nhận quà mừng cưới.",
        data: gift,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateGift(req, res, next) {
    try {
      const validated = updateGiftSchema.parse(req.body || {});
      const gift = await giftService.updateGift(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Đã cập nhật khoản mừng cưới.",
        data: gift,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteGift(req, res, next) {
    try {
      const data = await giftService.deleteGift(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        message: "Đã xóa khoản mừng cưới.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async upsertBankAccount(req, res, next) {
    try {
      const validated = bankAccountSchema.parse(req.body || {});
      const account = await giftService.upsertBankAccount(validated, req.user);
      res.status(200).json({
        status: "success",
        message: "Đã lưu tài khoản nhận mừng cưới VietQR.",
        data: account,
      });
    } catch (err) {
      next(err);
    }
  },

  async createBankAccount(req, res, next) {
    try {
      const validated = bankAccountSchema.parse(req.body || {});
      const account = await giftService.createBankAccount(validated, req.user);
      res.status(201).json({
        status: "success",
        message: "Đã thêm tài khoản nhận mừng cưới VietQR.",
        data: account,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteBankAccount(req, res, next) {
    try {
      const data = await giftService.deleteBankAccount(
        req.params.accountId,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Đã xóa tài khoản nhận mừng cưới VietQR.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getPublicGiftBox(req, res, next) {
    try {
      const data = await giftService.getPublicGiftBox(req.params.slug);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async submitPublicGift(req, res, next) {
    try {
      const validated = publicGiftSchema.parse(req.body || {});
      const gift = await giftService.submitPublicGift(
        req.params.slug,
        validated
      );
      res.status(201).json({
        status: "success",
        message: "Đã gửi lời chúc & ghi nhận mừng cưới!",
        data: gift,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default giftController;
