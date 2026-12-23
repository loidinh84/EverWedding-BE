import taskService from "../services/taskService.js";
import {
  createTaskSchema,
  filterTaskQuerySchema,
  initTasksSchema,
  updateTaskSchema,
} from "../dtos/taskDto.js";
import AppError from "../utils/AppError.js";

const taskController = {
  async getTemplates(req, res, next) {
    try {
      const data = await taskService.getTemplates();
      res.status(200).json({ status: "success", data });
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

      const data = await taskService.getSummary(wedding_id, req.user);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async initTasks(req, res, next) {
    try {
      const validated = initTasksSchema.parse(req.body || {});
      const { wedding_id, ...options } = validated;
      const data = await taskService.initFromTemplates(
        wedding_id,
        options,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: `Đã khởi tạo ${data.createdCount} công việc theo mốc thời gian.`,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async getTasks(req, res, next) {
    try {
      const validated = filterTaskQuerySchema.parse(req.query);
      const result = await taskService.getTasks(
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

  async getTaskById(req, res, next) {
    try {
      const data = await taskService.getTaskById(req.params.id, req.user);
      res.status(200).json({ status: "success", data });
    } catch (err) {
      next(err);
    }
  },

  async createTask(req, res, next) {
    try {
      const validated = createTaskSchema.parse(req.body || {});
      const { wedding_id, ...taskData } = validated;
      const data = await taskService.createTask(
        wedding_id,
        taskData,
        req.user
      );
      res.status(201).json({
        status: "success",
        message: "Tạo công việc thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateTask(req, res, next) {
    try {
      const validated = updateTaskSchema.parse(req.body || {});
      const data = await taskService.updateTask(
        req.params.id,
        validated,
        req.user
      );
      res.status(200).json({
        status: "success",
        message: "Cập nhật công việc thành công.",
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async deleteTask(req, res, next) {
    try {
      const result = await taskService.deleteTask(req.params.id, req.user);
      res.status(200).json({
        status: "success",
        message: result.message,
        data: { id: result.id },
      });
    } catch (err) {
      next(err);
    }
  },
};

export default taskController;
