import { Router } from "express";
import { authenticate } from "../middlewares/authMiddleware.js";
import { uploadImage } from "../middlewares/uploadMiddleware.js";
import {
  getCloudinaryImages,
  removeImage,
  uploadSingleImage,
} from "../controllers/uploadController.js";

const router = Router();

router.use(authenticate);

router.get("/images", getCloudinaryImages);
router.post("/image", uploadImage.single("image"), uploadSingleImage);
router.delete("/image", removeImage);

export default router;
