import { Router } from "express";
import weddingController from "../controllers/weddingController.js";
import { authenticate } from "../middlewares/authMiddleware.js";

const router = Router();

router.use(authenticate);

router.get("/", weddingController.getWeddings);
router.post("/", weddingController.createWedding);
router.get("/:id", weddingController.getWeddingById);
router.patch("/:id", weddingController.updateWedding);
router.put("/:id", weddingController.updateWedding);
router.delete("/:id", weddingController.deleteWedding);

router.get("/:id/members", weddingController.getMembers);
router.post("/:id/members", weddingController.addMember);
router.delete("/:id/members/:userId", weddingController.removeMember);

export default router;
