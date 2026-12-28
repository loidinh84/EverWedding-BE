import { Router } from "express";
import adminController from "../controllers/adminController.js";
import { authenticate, authorize } from "../middlewares/authMiddleware.js";
import { noStoreHeaders } from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);
router.use(authenticate, authorize("admin"));

router.get("/overview", adminController.getOverview);

router.get("/users", adminController.listUsers);
router.patch("/users/:id", adminController.updateUser);

router.get("/weddings", adminController.listWeddings);

router.get("/orders", adminController.listOrders);
router.post("/orders/:id/approve", adminController.approveOrder);
router.post("/orders/:id/reject", adminController.rejectOrder);

router.get("/ai-ops", adminController.getAiOps);
router.patch("/ai-ops/settings", adminController.updateAiSettings);

router.get("/photo-reports", adminController.listPhotoReports);
router.post("/photo-reports/:id/resolve", adminController.resolvePhotoReport);

router.get("/audit-logs/export", adminController.exportAuditLogsCsv);
router.get("/audit-logs", adminController.listAuditLogs);
router.get("/audit-logs/:id", adminController.getAuditLogById);

router.get("/feedbacks", adminController.listFeedbacks);
router.patch("/feedbacks/:id", adminController.updateFeedback);

router.get("/invitation-templates", adminController.listInvitationTemplates);
router.post("/invitation-templates", adminController.createInvitationTemplate);
router.patch(
  "/invitation-templates/:id",
  adminController.updateInvitationTemplate
);
router.delete(
  "/invitation-templates/:id",
  adminController.deleteInvitationTemplate
);

router.get("/budget-templates", adminController.listBudgetTemplates);
router.post("/budget-templates", adminController.createBudgetTemplate);
router.patch("/budget-templates/:id", adminController.updateBudgetTemplate);
router.delete("/budget-templates/:id", adminController.deleteBudgetTemplate);

router.get("/task-templates", adminController.listTaskTemplates);
router.post("/task-templates", adminController.createTaskTemplate);
router.delete("/task-templates/:id", adminController.deleteTaskTemplate);
router.post("/task-templates/:id/items", adminController.addTaskTemplateItem);
router.delete(
  "/task-template-items/:itemId",
  adminController.deleteTaskTemplateItem
);

router.get("/service-categories", adminController.listServiceCategories);
router.post("/service-categories", adminController.createServiceCategory);
router.patch("/service-categories/:id", adminController.updateServiceCategory);
router.delete("/service-categories/:id", adminController.deleteServiceCategory);

router.get("/settings", adminController.listSystemSettings);
router.put("/settings/:key", adminController.upsertSystemSetting);
router.delete("/settings/:key", adminController.deleteSystemSetting);

export default router;
