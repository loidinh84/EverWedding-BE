import { Router } from "express";
import taskController from "../controllers/taskController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import { noStoreHeaders } from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);
router.use(authenticate);

router.get("/templates", taskController.getTemplates);
router.get("/summary", taskController.getSummary);
router.post("/init", taskController.initTasks);

router.get("/", taskController.getTasks);
router.post("/", taskController.createTask);
router.get("/:id", taskController.getTaskById);
router.patch("/:id", taskController.updateTask);
router.put("/:id", taskController.updateTask);
router.delete("/:id", taskController.deleteTask);

export default router;
