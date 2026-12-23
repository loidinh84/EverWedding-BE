import { Router } from "express";
import tableController from "../controllers/tableController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import { noStoreHeaders } from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);
router.use(authenticate);

router.get("/summary", tableController.getSummary);
router.get("/unassigned-guests", tableController.getUnassignedGuests);
router.patch("/positions", tableController.updateTablePositions);
router.post("/auto-assign", tableController.autoAssignByGroup);

router.patch("/seats/:assignmentId", tableController.updateSeatAssignment);
router.put("/seats/:assignmentId", tableController.updateSeatAssignment);
router.delete("/seats/:assignmentId", tableController.removeSeatAssignment);

router.get("/", tableController.getTables);
router.post("/", tableController.createTable);
router.get("/:id", tableController.getTableById);
router.patch("/:id", tableController.updateTable);
router.put("/:id", tableController.updateTable);
router.delete("/:id", tableController.deleteTable);

router.post("/:id/seats", tableController.assignSeat);
router.delete("/:id/seats/:guestId", tableController.removeGuestFromTable);

export default router;
