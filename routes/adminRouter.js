// routes/adminRouter.js
import { Router } from "express";
import { getUserStats } from "../controllers/adminController.js";
import { isAdmin } from "../middleware/authenticationMiddleware.js";

const router = Router();
router.get("/getUsers", isAdmin, getUserStats);
export default router;
