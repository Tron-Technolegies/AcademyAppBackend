import { BadRequestError, NotFoundError } from "../errors/customErrors.js";
import { formatImage } from "../middleware/multerMiddleware.js";
import User from "../models/UserModel.js";
import { v2 as cloudinary } from "cloudinary";
import { comparePassword, hashPassword } from "../utils/bcrypt.js";
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const parseDob = (value) => {
  const m = String(value ?? "")
    .trim()
    .match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) throw new BadRequestError("Invalid date of birth. Use DD/MM/YYYY");
  const [, day, month, year] = m;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) {
    throw new BadRequestError("Invalid date of birth. Use DD/MM/YYYY");
  }
  return date;
};

export const addUserDetails = async (req, res) => {
  const { firstName, lastName, dateOfBirth, role, gender, address } = req.body;
  user.dateOfBirth = parseDob(dateOfBirth);
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("User not found");
  user.firstName = firstName;
  user.lastName = lastName;
  user.dateOfBirth = new Date(`${year}-${month}-${day}T00:00:00Z`);
  user.status = role;
  user.gender = gender;
  user.address = address;
  await user.save();
  res.status(200).json({ message: "successfully added details" });
};

export const getUserInfo = async (req, res) => {
  const user = await User.findById(req.user.userId)
    .populate(["saved", "history"])
    .select("-password -otp -faceEmbeddings -faceVerificationHistory");

  if (!user) throw new NotFoundError("user not found");

  res.status(200).json({ user });
};

export const updateUserDetails = async (req, res) => {
  const { firstName, lastName, email, phoneNumber, gender, dateOfBirth, address } = req.body;

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  const [day, month, year] = dateOfBirth.split("/");
  user.firstName = firstName;
  user.lastName = lastName;
  user.email = email;
  user.phoneNumber = phoneNumber;
  user.gender = gender;
  user.dateOfBirth = new Date(`${year}-${month}-${day}T00:00:00Z`);
  user.address = address;
  await user.save();
  res.status(200).json({ message: "successfully updated" });
};

export const updateProfilePic = async (req, res) => {
  //code for updating profile pic
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  if (req.file) {
    const file = formatImage(req.file); //extracting the buffer file into image
    if (user.profilePicPublicId) {
      await cloudinary.uploader.destroy(user.profilePicPublicId); //deleting current profile pic
    }
    const response = await cloudinary.uploader.upload(file);
    user.profilePicUrl = response.secure_url; //storing the new url from cloudinary into the users data base
    user.profilePicPublicId = response.public_id; //storing the new public id from cloudinary into the user database
    await user.save();
    res.status(200).json({ message: "successfully updated", url: user.profilePicUrl });
  } else throw new BadRequestError("no files found");
};

export const saveVideo = async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user.userId, { $addToSet: { saved: req.body.id } });
  if (!user) throw new NotFoundError("user not found");
  res.status(200).json({ message: "successfully saved" });
};

export const unSaveVideo = async (req, res) => {
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  const allVideos = user.saved;
  const newVideos = allVideos.filter((video) => {
    return video.toString() !== req.body.id.toString();
  });
  user.saved = newVideos;
  await user.save();
  res.status(200).json({ message: "unsaved successfully" });
};

export const addToHistory = async (req, res) => {
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  const allVideos = user.history; //here history is an array that created in user model
  const newVideos = allVideos.filter((video) => {
    //to check video(id) not equal to  videos(id) in the history.
    return video.toString() !== req.body.id.toString();
  });
  user.history = newVideos;
  user.history.push(req.body.id);
  await user.save();
  res.status(200).json({ message: "successfully added" });
};

export const clearHistory = async (req, res) => {
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  user.history = [];
  await user.save();
  res.status(200).json({ message: "successfully cleared" });
};

export const removeFromHistory = async (req, res) => {
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  const allVideos = user.history;
  const newVideos = allVideos.filter((video) => {
    return video.toString() !== req.body.id.toString();
  });
  user.history = newVideos;
  await user.save();
  res.status(200).json({ message: "deleted successfully" });
};

export const updatePassword = async (req, res) => {
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  const { currentPassword, newPassword } = req.body;
  if (String(newPassword).length < 8)
    throw new BadRequestError("new password must be at least 8 characters");
  const isMatch = await comparePassword(currentPassword, user.password);

  if (isMatch) {
    const newHashedPassword = await hashPassword(newPassword);
    user.password = newHashedPassword;
    await user.save();
    res.status(200).json({ message: "password updated successfully" });
  } else {
    res.status(400).json({ message: "invalid current password" });
  }
};

export const getAllSavedVideo = async (req, res) => {
  const user = await User.findById(req.user.userId).populate("saved");
  if (!user) throw new NotFoundError("user not found");
  res.status(200).json(user.saved);
};

export const getAllHistory = async (req, res) => {
  const user = await User.findById(req.user.userId).populate("history");
  if (!user) throw new NotFoundError("user not found");
  res.status(200).json(user.history);
};

export const managePlan = async (req, res) => {
  const { planType } = req.body;

  // SECURITY FIX: "subscriber" is only granted by a verified payment, never by this endpoint.
  if (!["free-trial", "free-user"].includes(planType)) {
    throw new BadRequestError("Invalid plan type");
  }

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("No user found");

  if (planType === "free-trial") {
    if (user.freeTrialStart) throw new BadRequestError("Free trial has already been used");
    if (user.subscriptionType === "subscriber")
      throw new BadRequestError("You already have an active subscription");
  }
  if (planType === "free-user" && user.subscriptionType === "subscriber") {
    throw new BadRequestError("Cannot downgrade an active paid subscription");
  }

  user.subscriptionType = planType;
  if (planType === "free-trial") {
    const startDate = new Date();
    user.freeTrialStart = startDate;
    user.freeTrialEnd = new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  await user.save();
  res.status(200).json({ msg: "success" });
};

export const getAllUser = async (req, res) => {
  const { search } = req.query;
  const query = { role: "student" };

  if (search) {
    const regex = escapeRegex(search);
    query.$or = [
      { firstName: { $regex: regex, $options: "i" } },
      { lastName: { $regex: regex, $options: "i" } },
      { email: { $regex: regex, $options: "i" } },
      { phoneNumber: { $regex: regex, $options: "i" } },
    ];
  }
  const students = await User.find(query).select(
    "-password -otp -faceEmbeddings -faceVerificationHistory",
  );
  if (!students) throw new NotFoundError("students not found");
  res.status(200).json(students);
};

export const deleteUser = async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.user.userId);
    if (!user) throw new NotFoundError("No user found");
    res.status(200).json({ message: "successfully deleted " });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message || error.msg });
  }
};
