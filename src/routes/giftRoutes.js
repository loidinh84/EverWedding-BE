import { Router } from "express";
import giftController from "../controllers/giftController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import {
  noStoreHeaders,
  publicGuestRateLimiter,
  publicGuestReadRateLimiter,
} from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);

router.get(
  "/public/:slug",
  publicGuestReadRateLimiter,
  giftController.getPublicGiftBox
);
router.post(
  "/public/:slug",
  publicGuestRateLimiter,
  giftController.submitPublicGift
);

router.use(authenticate);

router.put("/accounts", giftController.upsertBankAccount);
router.post("/accounts", giftController.createBankAccount);
router.delete("/accounts/:accountId", giftController.deleteBankAccount);

router.get("/", giftController.listByWedding);
router.post("/", giftController.createGift);
router.patch("/:id", giftController.updateGift);
router.put("/:id", giftController.updateGift);
router.delete("/:id", giftController.deleteGift);

export default router;
