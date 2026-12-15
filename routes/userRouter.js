import { Router } from "express";
import { isAdmin } from "../middleware/authenticationMiddleware.js";

import {
  addToHistory,
  addUserDetails,
  clearHistory,
  deleteUser,
  getAllHistory,
  getAllSavedVideo,
  getAllUser,
  getUserInfo,
  managePlan,
  removeFromHistory,
  saveVideo,
  unSaveVideo,
  updatePassword,
  updateProfilePic,
  updateUserDetails,
} from "../controllers/userController.js";
import {
  validateManagePlanInput,
  validateSaveVideoInput,
  validateUpdateDetailsInput,
  validateUpdatePasswordInput,
  validateUserDetailInput,
} from "../middleware/validationMiddleware.js";
import upload from "../middleware/multerMiddleware.js";

const router = Router();
router.post("/addDetails", validateUserDetailInput, addUserDetails);
router.get("/userInfo", getUserInfo);
router.patch("/updateDetails", validateUpdateDetailsInput, updateUserDetails);
router.patch("/updatePic", upload.single("profilePic"), updateProfilePic);
router.patch("/saveVideo", validateSaveVideoInput, saveVideo);
router.patch("/unSaveVideo", validateSaveVideoInput, unSaveVideo);
router.patch("/addToHistory", validateSaveVideoInput, addToHistory);
router.patch("/clearHistory", clearHistory);
router.patch("/removeFromHistory", validateSaveVideoInput, removeFromHistory);
router.patch("/updatePassword", validateUpdatePasswordInput, updatePassword);
router.get("/getAllSavedVideo", getAllSavedVideo);
router.get("/getAllHistory", getAllHistory);
router.patch("/subscription", validateManagePlanInput, managePlan);
router.get("/getAllUser", isAdmin, getAllUser);
router.delete("/deleteUser", deleteUser);
export default router;
