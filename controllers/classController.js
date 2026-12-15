import { BadRequestError, NotFoundError, UnauthorizedError } from "../errors/customErrors.js";
import Class from "../models/ClassModel.js";
import User from "../models/UserModel.js";
import generateAgoraToken from "../utils/agora/agoraToken.js";

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Accepts "DD/MM/YYYY" (what the apps send) AND ISO "YYYY-MM-DD".
 * addClass used `new Date("14/12/2026")` -> Invalid Date, and updateClass produced NaN dates for ISO input.
 * Always stored as UTC midnight.
 */
export const parseClassDate = (value) => {
  const text = String(value ?? "").trim();
  let year, month, day;

  let m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // DD/MM/YYYY
  if (m) {
    [, day, month, year] = m;
  } else if ((m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    [, year, month, day] = m; // ISO
  } else {
    throw new BadRequestError("Invalid date. Use DD/MM/YYYY");
  }

  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  // reject things like 31/02/2026 (JS would silently roll them into March)
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() !== Number(month) - 1 ||
    date.getUTCDate() !== Number(day)
  ) {
    throw new BadRequestError("Invalid date. Use DD/MM/YYYY");
  }
  return date;
};

// admin can manage any class, a teacher only their own
const assertCanManage = (classDoc, user) => {
  if (user.role === "admin") return;
  if (classDoc.instructor?.toString() !== user.userId) {
    throw new UnauthorizedError("You can only manage your own classes");
  }
};

export const addClass = async (req, res) => {
  const { className, date, time, instructor, course, notes } = req.body;

  const newClass = new Class({
    className,
    date: parseClassDate(date),
    time,
    // a teacher can only create classes for themselves; admin may pick any instructor
    instructor: req.user.role === "teacher" ? req.user.userId : instructor,
    course,
    notes: notes || "",
  });
  await newClass.save();
  res.status(201).json({ message: "successfully created" });
};

export const getAllClass = async (req, res) => {
  const classes = await Class.find();
  res.status(200).json(classes);
};

export const getClassByInstructor = async (req, res) => {
  const { currentPage, search } = req.query;
  try {
    const page = Math.max(Number(currentPage) || 1, 1);
    const limit = 10;
    const skip = (page - 1) * limit;
    const queryObject = { instructor: req.user.userId };
    if (search && search.trim() !== "") {
      queryObject.className = { $regex: escapeRegex(search.trim()), $options: "i" };
    }
    const classes = await Class.find(queryObject)
      .populate("course", "courseName")
      .sort({ date: 1 })
      .skip(skip)
      .limit(limit);
    const totalClasses = await Class.countDocuments(queryObject);
    res.status(200).json({ classes, totalClasses, totalPages: Math.ceil(totalClasses / limit) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.msg || error.message });
  }
};

export const updateClass = async (req, res) => {
  const { className, date, time, instructor, course, notes } = req.body;
  const { id } = req.params;

  const classes = await Class.findById(id);
  if (!classes) throw new NotFoundError("class not found");
  assertCanManage(classes, req.user);

  classes.className = className;
  classes.date = parseClassDate(date);
  classes.time = time;
  if (req.user.role === "admin") classes.instructor = instructor; // teachers can't reassign
  classes.course = course;
  if (notes !== undefined) classes.notes = notes; // notes were never updated before
  await classes.save();
  res.status(200).json({ message: "class is updated" });
};

export const getSingleClass = async (req, res) => {
  const { id } = req.params;
  const classes = await Class.findById(id);
  if (!classes) throw new NotFoundError("classes not found");
  res.status(200).json(classes);
};

export const deleteClass = async (req, res) => {
  const { id } = req.params;
  const classes = await Class.findById(id);
  if (!classes) throw new NotFoundError("classes not found");
  assertCanManage(classes, req.user);
  await classes.deleteOne();
  res.status(200).json("deleted successfully");
};

export const startClassSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.user;

    const classSession = await Class.findById(id);
    if (!classSession) throw new NotFoundError("Class Not found");

    if (classSession.instructor.toString() !== userId) {
      throw new UnauthorizedError("Only the Assigned instructor can start this class");
    }
    if (classSession.sessionStatus === "ended") {
      throw new BadRequestError("This class has already ended");
    }

    if (classSession.sessionStatus !== "live") {
      classSession.sessionStatus = "live";
      classSession.startedAt = new Date();
      await classSession.save();
    }
    res.status(200).json({ message: "class started" });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.msg || error.message });
  }
};

export const endClassSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.user;

    const classSession = await Class.findById(id);
    if (!classSession) throw new NotFoundError("Class Not found");

    if (classSession.instructor.toString() !== userId) {
      throw new UnauthorizedError("Only assigned instructor can end the class");
    }
    classSession.sessionStatus = "ended";
    classSession.endedAt = new Date();
    await classSession.save();
    res.status(200).json({ message: "session ended" });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.msg || error.message });
  }
};

export const joinClassSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.user;

    const [user, classSession] = await Promise.all([
      User.findById(userId).select("_id role enrolledCourses.course").lean(),
      Class.findById(id).select("_id instructor course sessionStatus").lean(),
    ]);

    if (!user) throw new NotFoundError("User not found");
    if (!classSession) throw new NotFoundError("Class not found");

    if (classSession.sessionStatus === "ended") {
      throw new BadRequestError("This class has ended");
    }

    const isInstructor = classSession.instructor.toString() === userId;

    if (!isInstructor) {
      if (classSession.sessionStatus !== "live") {
        throw new BadRequestError("Class has not started yet");
      }
      // SECURITY FIX: students must be enrolled in the class's course
      if (user.role === "student") {
        const enrolled = (user.enrolledCourses || []).some(
          (ec) => ec.course?.toString() === classSession.course?.toString(),
        );
        if (!enrolled) throw new UnauthorizedError("You are not enrolled in this course");
      }
    }

    const channelName = `class-${classSession._id}`;
    const account = user._id.toString();
    const token = generateAgoraToken(channelName, account, user.role);

    res.status(200).json({
      token,
      channelName,
      account,
      role: user.role,
      classId: classSession._id,
      sessionStatus: classSession.sessionStatus,
      expiresIn: 3600,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.msg || error.message });
  }
};

export const getClassesOfStudent = async (req, res) => {
  try {
    const { userId } = req.user;
    const { currentPage } = req.query;
    const student = await User.findById(userId).select("enrolledCourses.course");
    if (!student) {
      throw new NotFoundError("No student found");
    }
    const courseIds = student.enrolledCourses.map((ec) => ec.course);

    if (!courseIds.length) {
      // `totalPage` kept for old clients, `totalPages` is what the success response uses
      return res.status(200).json({ classes: [], totalPage: 1, totalPages: 1, totalClasses: 0 });
    }
    const queryObject = {
      course: { $in: courseIds },
      sessionStatus: { $in: ["scheduled", "live"] },
    };
    const page = Math.max(Number(currentPage) || 1, 1);
    const limit = 20;
    const skip = (page - 1) * limit;

    const [classes, totalCount] = await Promise.all([
      Class.find(queryObject)
        .populate("instructor", "firstName lastName profilePicUrl instructorDetails")
        .populate("course", "courseName")
        .sort({ date: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Class.countDocuments(queryObject),
    ]);

    res
      .status(200)
      .json({ classes, totalPages: Math.ceil(totalCount / limit), totalClasses: totalCount });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.msg || error.message });
  }
};
