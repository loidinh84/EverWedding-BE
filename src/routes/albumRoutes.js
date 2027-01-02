import { Router } from "express";
import albumController from "../controllers/albumController.js";
import { authenticate } from "../middlewares/authMiddleware.js";
import { uploadImage } from "../middlewares/uploadMiddleware.js";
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
  albumController.getPublicAlbums
);
router.post(
  "/public/:slug/:albumId/photos",
  publicGuestRateLimiter,
  uploadImage.single("image"),
  albumController.uploadPublicGuestPhoto
);
router.post(
  "/public/photos/:photoId/report",
  publicGuestRateLimiter,
  albumController.reportPublicPhoto
);

router.use(authenticate);

router.get("/moderation/queue", albumController.getModerationQueue);
router.get("/reports", albumController.getReports);
router.patch("/reports/:reportId", albumController.resolveReport);

router.patch("/photos/:photoId/moderate", albumController.moderatePhoto);
router.delete("/photos/:photoId", albumController.deletePhoto);

router.get("/", albumController.getAlbums);
router.post("/", albumController.createAlbum);
router.get("/:id", albumController.getAlbumById);
router.patch("/:id", albumController.updateAlbum);
router.put("/:id", albumController.updateAlbum);
router.delete("/:id", albumController.deleteAlbum);

router.post(
  "/:id/photos",
  uploadImage.single("image"),
  albumController.addPhotoToAlbum
);

export default router;
