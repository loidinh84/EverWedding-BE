import { Router } from "express";
import vendorController from "../controllers/vendorController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import { noStoreHeaders } from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);
router.use(authenticate);

router.get("/categories", vendorController.getServiceCategories);
router.post("/categories", vendorController.createServiceCategory);

router.get("/summary", vendorController.getSummary);
router.get("/reminders", vendorController.getPaymentReminders);
router.post("/reminders/notify", vendorController.notifyPaymentReminders);

router.patch("/payments/:expenseId", vendorController.updateVendorPayment);
router.put("/payments/:expenseId", vendorController.updateVendorPayment);

router.get("/", vendorController.getVendors);
router.post("/", vendorController.createVendor);
router.get("/:id", vendorController.getVendorById);
router.patch("/:id", vendorController.updateVendor);
router.put("/:id", vendorController.updateVendor);
router.delete("/:id", vendorController.deleteVendor);

router.put("/:id/contract", vendorController.upsertContract);
router.patch("/:id/contract", vendorController.upsertContract);

router.get("/:id/payments", vendorController.getVendorPayments);
router.post("/:id/payments", vendorController.createVendorPayment);

export default router;
