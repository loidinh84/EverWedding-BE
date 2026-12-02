import { Router } from "express";
import { uploadImage } from "../middlewares/uploadMiddleware.js";
import {
  getCloudinaryImages,
  removeImage,
  uploadSingleImage,
} from "../controllers/uploadController.js";

const router = Router();

router.get("/images", getCloudinaryImages);
router.post("/image", uploadImage.single("image"), uploadSingleImage);
router.delete("/image", removeImage);

export default router;
