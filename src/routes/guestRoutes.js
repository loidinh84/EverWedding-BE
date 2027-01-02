import { Router } from "express";
import guestController from "../controllers/guestController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import {
  noStoreHeaders,
  publicGuestRateLimiter,
  publicGuestReadRateLimiter,
} from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.use(noStoreHeaders);

router.get(
  "/invitation/:token",
  publicGuestReadRateLimiter,
  guestController.getGuestByToken
);
router.patch(
  "/rsvp/:token",
  publicGuestRateLimiter,
  guestController.respondRsvp
);

router.use(authenticate);

router.get("/stats", guestController.getStats);

router.get("/groups", guestController.getGuestGroups);
router.post("/groups", guestController.createGuestGroup);
router.patch("/groups/:groupId", guestController.updateGuestGroup);
router.put("/groups/:groupId", guestController.updateGuestGroup);
router.delete("/groups/:groupId", guestController.deleteGuestGroup);

router.get("/", guestController.getGuests);
router.post("/", guestController.createGuest);
router.get("/:id", guestController.getGuestById);
router.put("/:id", guestController.updateGuest);
router.patch("/:id", guestController.updateGuest);
router.delete("/:id", guestController.deleteGuest);

export default router;
