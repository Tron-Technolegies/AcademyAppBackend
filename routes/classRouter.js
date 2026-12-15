// routes/classRouter.js
import { Router } from "express";
import { validateClassInput } from "../middleware/validationMiddleware.js";
import { isInstructorOrAdmin } from "../middleware/authenticationMiddleware.js";
import {
  addClass,
  deleteClass,
  endClassSession,
  getAllClass,
  getClassByInstructor,
  getClassesOfStudent,
  getSingleClass,
  joinClassSession,
  startClassSession,
  updateClass,
} from "../controllers/classController.js";

const router = Router();

router.post("/addClass", isInstructorOrAdmin, validateClassInput, addClass);
router.patch("/updateClass/:id", isInstructorOrAdmin, validateClassInput, updateClass);
router.delete("/deleteClass/:id", isInstructorOrAdmin, deleteClass);
router.post("/startClass/:id", isInstructorOrAdmin, startClassSession);
router.post("/endClass/:id", isInstructorOrAdmin, endClassSession);

router.get("/getAllClass", getAllClass);
router.get("/getClassByInstructor", isInstructorOrAdmin, getClassByInstructor);
router.get("/studentClasses", getClassesOfStudent);
router.get("/getAllClass/:id", getSingleClass);
router.post("/joinClass/:id", joinClassSession);

export default router;
