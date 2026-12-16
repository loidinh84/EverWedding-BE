import { Router } from "express";
import budgetController from "../controllers/budgetController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import { noStoreHeaders } from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);
router.use(authenticate);

router.get("/templates", budgetController.getTemplates);
router.get("/summary", budgetController.getSummary);
router.get("/alerts", budgetController.getAlerts);
router.patch("/total", budgetController.updateTotalBudget);
router.put("/total", budgetController.updateTotalBudget);

router.post("/categories/init", budgetController.initCategories);
router.get("/categories", budgetController.getCategories);
router.post("/categories", budgetController.createCategory);
router.patch("/categories/:id", budgetController.updateCategory);
router.put("/categories/:id", budgetController.updateCategory);
router.delete("/categories/:id", budgetController.deleteCategory);

router.get("/expenses", budgetController.getExpenses);
router.post("/expenses", budgetController.createExpense);
router.get("/expenses/:id", budgetController.getExpenseById);
router.patch("/expenses/:id", budgetController.updateExpense);
router.put("/expenses/:id", budgetController.updateExpense);
router.delete("/expenses/:id", budgetController.deleteExpense);

export default router;
