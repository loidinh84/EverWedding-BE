import { Router } from "express";
import weddingController from "../controllers/weddingController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import {
  noStoreHeaders,
  publicGuestRateLimiter,
  publicGuestReadRateLimiter,
  publicPasswordRateLimiter,
} from "../middlewares/rateLimitMiddleware.js";

const router = Router();

router.get(
  "/public/invitation",
  noStoreHeaders,
  publicGuestReadRateLimiter,
  weddingController.getPublicInvitation
);
router.get(
  "/public/contact/:slug",
  noStoreHeaders,
  publicGuestReadRateLimiter,
  weddingController.getPublicContactForm
);
router.post(
  "/public/contact/:slug",
  noStoreHeaders,
  publicGuestRateLimiter,
  weddingController.submitPublicContactForm
);
router.get(
  "/public/site/:slug",
  noStoreHeaders,
  publicGuestReadRateLimiter,
  weddingController.getPublicWeddingSite
);
router.post(
  "/public/site/:slug/verify-password",
  noStoreHeaders,
  publicPasswordRateLimiter,
  weddingController.verifyPublicSitePassword
);
router.get(
  "/public/rsvp/:slug",
  noStoreHeaders,
  publicGuestReadRateLimiter,
  weddingController.getPublicRsvpForm
);
router.post(
  "/public/rsvp/:slug",
  noStoreHeaders,
  publicGuestRateLimiter,
  weddingController.submitPublicRsvp
);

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

router.get("/:id/features", weddingController.getFeatures);
router.patch("/:id/features/:section", weddingController.updateFeatureSection);
router.put("/:id/features/:section", weddingController.updateFeatureSection);
router.post("/:id/send-email", weddingController.sendEmail);

export default router;
