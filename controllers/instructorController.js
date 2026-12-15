import mongoose from "mongoose";
import { BadRequestError, NotFoundError } from "../errors/customErrors.js";
import Course from "../models/CourseModel.js";
import User from "../models/UserModel.js";
import { hashPassword } from "../utils/bcrypt.js";

// user-typed search text must not be used as a raw regex (crashes on "(" and allows ReDoS)
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const addInstructor = async (req, res) => {
  const { fullName, email, password, phoneNumber, gender, designation } = req.body;
  const hashedPassword = await hashPassword(password);
  const newUser = new User({
    email,
    password: hashedPassword,
    phoneNumber,
    gender,
    firstName: fullName,
    role: "teacher",
    instructorDetails: {
      instructorName: fullName,
      instructorRole: designation,
    },
  });
  await newUser.save();
  res.status(201).json({ message: "successfully created" });
};

export const getAllInstructor = async (req, res) => {
  const { search } = req.query;
  const query = { role: "teacher" };

  if (search) {
    const regex = escapeRegex(search);
    query.$or = [
      { "instructorDetails.instructorName": { $regex: regex, $options: "i" } },
      { email: { $regex: regex, $options: "i" } },
    ];
  }
  const instructors = await User.find(query).select(
    "-password -otp -faceEmbeddings -faceVerificationHistory",
  );
  res.status(200).json(instructors);
};

export const updateInstructor = async (req, res) => {
  const { fullName, email, phoneNumber, gender, designation, password } = req.body;
  const { id } = req.params;
  const instructor = await User.findOne({ _id: id, role: "teacher" });
  if (!instructor) throw new NotFoundError("instructor not found");

  // FIX: instructorDetails is a single sub-document, NOT an array.
  // `instructorDetails[0].instructorName = ...` threw "Cannot set properties of undefined".
  instructor.instructorDetails = {
    ...(instructor.instructorDetails?.toObject?.() || {}),
    instructorName: fullName,
    instructorRole: designation,
  };
  instructor.firstName = fullName;
  instructor.email = email;
  instructor.phoneNumber = phoneNumber;
  instructor.gender = gender;

  // the admin panel can send a new password (optional)
  if (password) {
    if (String(password).length < 8)
      throw new BadRequestError("Password must be at least 8 characters");
    instructor.password = await hashPassword(password);
  }

  await instructor.save();
  res.status(200).json({ message: "Instructor updated successfully" });
};

export const getSingleInstructor = async (req, res) => {
  const { id } = req.params;
  const instructor = await User.findById(id).select(
    "-password -otp -faceEmbeddings -faceVerificationHistory",
  );
  if (!instructor) throw new NotFoundError("instructor not found");
  res.status(200).json(instructor);
};

export const deleteInstructor = async (req, res) => {
  const { id } = req.params;
  // FIX: only teachers can be deleted here (this endpoint could delete ANY user, even admins)
  const instructor = await User.findOneAndDelete({ _id: id, role: "teacher" });
  if (!instructor) throw new NotFoundError("instructor not found");
  res.status(200).json({ message: "deleted successfully" });
};

export const getAllEnrolledStudents = async (req, res) => {
  try {
    const { userId } = req.user;
    const { currentPage = 1, search = "", courseId = "" } = req.query;

    // FIX: `limit` from the query string is a STRING -> `$limit: "10"` made Mongo throw.
    const page = Math.max(Number(currentPage) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
    const skip = (page - 1) * limit;

    const myCourses = await Course.find({ instructor: userId }).select("_id");
    const courseIds = myCourses.map((c) => c._id);
    if (!courseIds.length) {
      return res
        .status(200)
        .json({ success: true, totalStudents: 0, page, totalPages: 1, students: [] });
    }

    let matchCourseIds = courseIds;
    if (courseId) {
      if (!mongoose.Types.ObjectId.isValid(courseId)) {
        throw new BadRequestError("Invalid CourseId for filtering");
      }
      const isOwnCourse = courseIds.some((id) => id.equals(courseId));
      if (!isOwnCourse) {
        throw new BadRequestError("This course doesn't belong to you");
      }
      matchCourseIds = [new mongoose.Types.ObjectId(courseId)];
    }
    const searchRegex = new RegExp(escapeRegex(search), "i");

    const result = await User.aggregate([
      { $match: { role: "student" } },
      { $unwind: "$enrolledCourses" },
      { $match: { "enrolledCourses.course": { $in: matchCourseIds } } },
      {
        $lookup: {
          from: "courses",
          localField: "enrolledCourses.course",
          foreignField: "_id",
          as: "courseDetails",
        },
      },
      { $unwind: "$courseDetails" },
      {
        $group: {
          _id: "$_id",
          firstName: { $first: "$firstName" },
          lastName: { $first: "$lastName" },
          email: { $first: "$email" },
          phoneNumber: { $first: "$phoneNumber" },
          profilePicUrl: { $first: "$profilePicUrl" },
          courses: {
            $push: {
              courseId: "$courseDetails._id",
              courseName: "$courseDetails.courseName",
              progress: "$enrolledCourses.progress",
            },
          },
        },
      },
      ...(search
        ? [
            {
              $match: {
                $or: [
                  { firstName: searchRegex },
                  { lastName: searchRegex },
                  { "courses.courseName": searchRegex },
                ],
              },
            },
          ]
        : []),
      { $sort: { firstName: 1, _id: 1 } },
      {
        $facet: {
          data: [{ $skip: skip }, { $limit: limit }],
          totalCount: [{ $count: "count" }],
        },
      },
    ]);

    const students = result[0]?.data || [];
    const total = result[0]?.totalCount[0]?.count || 0;
    res.status(200).json({
      success: true,
      totalStudents: total,
      page,
      totalPages: Math.max(Math.ceil(total / limit), 1),
      students,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.msg || error.message });
  }
};

export const getAllCoursesByInstructor = async (req, res) => {
  try {
    const courses = await Course.find({ instructor: req.user.userId }).select("courseName").lean();
    res.status(200).json(courses);
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.msg || error.message });
  }
};
