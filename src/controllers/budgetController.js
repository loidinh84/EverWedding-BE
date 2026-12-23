import budgetService from "../services/budgetService.js";
import {
  createBudgetCategorySchema,
  createExpenseSchema,
  filterExpenseQuerySchema,
  initBudgetCategoriesSchema,
  updateBudgetCategorySchema,
  updateExpenseSchema,
  updateTotalBudgetSchema,
} from "../dtos/budgetDto.js";
import AppError from "../utils/AppError.js";

const budgetController = {
  async getTemplates(req, res, next) {
    try {
      const data = await budgetService.getTemplates();
      res.status(200).json({
        status: "success",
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

      const data = await budgetService.getSummary(wedding_id, req.user);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getAlerts(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const data = await budgetService.getAlerts(wedding_id, req.user);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateTotalBudget(req, res, next) {
    try {
      const validated = updateTotalBudgetSchema.parse({
        wedding_id: req.body?.wedding_id || req.query?.wedding_id,
        total_budget: req.body?.total_budget,
      });

      const data = await budgetService.updateTotalBudget(
        validated.wedding_id,
        validated.total_budget,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật tổng ngân sách cưới thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async initCategories(req, res, next) {
    try {
      const validated = initBudgetCategoriesSchema.parse(req.body);
      const { wedding_id, ...options } = validated;

      const data = await budgetService.initCategoriesFromTemplates(
        wedding_id,
        options,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: `Đã khởi tạo ${data.createdCount} danh mục ngân sách theo mẫu.`,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getCategories(req, res, next) {
    try {
      const { wedding_id } = req.query;
      if (!wedding_id) {
        throw new AppError("Thông tin đám cưới không hợp lệ!", 400);
      }

      const data = await budgetService.getCategories(wedding_id, req.user);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createCategory(req, res, next) {
    try {
      const validated = createBudgetCategorySchema.parse(req.body);
      const { wedding_id, ...categoryData } = validated;

      const data = await budgetService.createCategory(
        wedding_id,
        categoryData,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Tạo danh mục ngân sách thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateCategory(req, res, next) {
    try {
      const validated = updateBudgetCategorySchema.parse(req.body);
      const result = await budgetService.updateCategory(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật danh mục ngân sách thành công.",
        data: result.category,
        budgetAlerts: result.budgetAlerts,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteCategory(req, res, next) {
    try {
      const result = await budgetService.deleteCategory(
        req.params.id,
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

  async getExpenses(req, res, next) {
    try {
      const validated = filterExpenseQuerySchema.parse(req.query);
      const result = await budgetService.getExpenses(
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

  async getExpenseById(req, res, next) {
    try {
      const data = await budgetService.getExpenseById(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createExpense(req, res, next) {
    try {
      const validated = createExpenseSchema.parse(req.body);
      const { wedding_id, ...expenseData } = validated;

      const result = await budgetService.createExpense(
        wedding_id,
        expenseData,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Thêm khoản chi thành công.",
        data: result.expense,
        budgetAlerts: result.budgetAlerts,
        overallUsagePercent: result.overallUsagePercent,
        overallAlertLevel: result.overallAlertLevel,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateExpense(req, res, next) {
    try {
      const validated = updateExpenseSchema.parse(req.body);
      const result = await budgetService.updateExpense(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật khoản chi thành công.",
        data: result.expense,
        budgetAlerts: result.budgetAlerts,
        overallUsagePercent: result.overallUsagePercent,
        overallAlertLevel: result.overallAlertLevel,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteExpense(req, res, next) {
    try {
      const result = await budgetService.deleteExpense(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        message: result.message,
        budgetAlerts: result.budgetAlerts,
        overallUsagePercent: result.overallUsagePercent,
        overallAlertLevel: result.overallAlertLevel,
      });
    } catch (err) {
      next(err);
    }
  },
};

export default budgetController;
