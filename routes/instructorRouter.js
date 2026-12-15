import { Router } from "express";
import {
  validateInstructorInput,
  validateUpdateInstructorInput,
} from "../middleware/validationMiddleware.js";
import {
  addInstructor,
  deleteInstructor,
  getAllCoursesByInstructor,
  getAllEnrolledStudents,
  getAllInstructor,
  getSingleInstructor,
  updateInstructor,
} from "../controllers/instructorController.js";
import { isAdmin, isInstructorOrAdmin } from "../middleware/authenticationMiddleware.js";

const router = Router();
router.post("/addInstructor", validateInstructorInput, isAdmin, addInstructor);
router.get("/getInstructor", getAllInstructor);
router.patch("/updateInstructor/:id", validateUpdateInstructorInput, isAdmin, updateInstructor);
router.get("/getInstructor/:id", getSingleInstructor);
router.delete("/deleteInstructor/:id", isAdmin, deleteInstructor);
router.get("/getAllEnrolled", isInstructorOrAdmin, getAllEnrolledStudents);
router.get("/getCoursesByInstructor", isInstructorOrAdmin, getAllCoursesByInstructor);
export default router;
