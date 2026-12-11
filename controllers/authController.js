import { BadRequestError, NotFoundError, UnauthenticatedError } from "../errors/customErrors.js";
import jwt from "jsonwebtoken";
import User from "../models/UserModel.js";
import { comparePassword, hashPassword } from "../utils/bcrypt.js";
import { createJWT } from "../utils/jwtUtils.js";
import { sendMail, transporter } from "../utils/nodemailer.js";
import FaceCompare from "../utils/faceCompare.js";
import { OAuth2Client } from "google-auth-library";

const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
};

export const registerUser = async (req, res) => {
  const { email, password, phoneNumber } = req.body;
  const hashedPassword = await hashPassword(password);

  const newUser = new User({
    email,
    phoneNumber,
    password: hashedPassword,
  });

  const code = Math.floor(1000 + Math.random() * 9000);
  newUser.otp = code;
  await newUser.save();

  const mailOptions = {
    from: {
      name: "Tron Academy App",
      address: process.env.NODEMAILER_EMAIL,
    },
    to: newUser.email,
    subject: "verification code",
    text: `You have requested a verification code for your Tron Academy account. Your verification code is ${code}`,
  };

  await sendMail(transporter, mailOptions);

  const token = createJWT({
    userId: newUser._id,
    role: newUser.role,
  });

  const thirtyDays = 1000 * 60 * 60 * 24 * 30;

  res.cookie("token", token, {
    ...cookieOptions,
    expires: new Date(Date.now() + thirtyDays),
  });

  res.status(201).json({
    message: "user created successfully",
    token,
  });
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) throw new NotFoundError("user not found");

  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) throw new BadRequestError("Invalid credentials");

  const token = createJWT({
    userId: user._id,
    role: user.role,
  });

  const thirtyDays = 1000 * 60 * 60 * 24 * 30;

  res.cookie("token", token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    expires: new Date(Date.now() + thirtyDays),
  });

  res.status(201).json({
    message: "logged in successfully",
    token,
  });
};

export const verifyOtp = async (req, res) => {
  const { otp } = req.body;

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("no user found");

  if (user.otp == otp) {
    res.status(200).json({ message: "Successfully verified" });
  } else {
    throw new UnauthenticatedError("Invalid otp");
  }
};

export const logout = async (req, res) => {
  const token = jwt.sign({ userId: "logout" }, process.env.JWT_SECRET, { expiresIn: "1s" });

  const tenDay = 1000 * 60 * 60 * 24 * 10;

  res.cookie("token", token, {
    ...cookieOptions,
    expires: new Date(Date.now() + tenDay),
  });

  res.status(200).json({
    message: "Logged out successfully",
    token,
  });
};

export const sendResetPassword = async (req, res) => {
  const { id } = req.params;
  res.render("resetPassword.ejs", { userId: id });
};

export const forgotPassword = async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) throw new NotFoundError("user not found");

  const mailOptions = {
    from: {
      name: "Tron Academy App",
      address: process.env.NODEMAILER_EMAIL,
    },
    to: user.email,
    subject: "reset password",
    text: `You have requested a password reset for your Tron Academy account. You can reset your password in the following link.
    https://api.tronacademy.in/api/v1/auth/resetPassword/${user.id}`,
  };

  await sendMail(transporter, mailOptions);

  res.status(200).json({
    message: "link has been sent to your email",
  });
};

export const resetPassword = async (req, res) => {
  const { password, confirmPassword } = req.body;

  if (password === confirmPassword) {
    const user = await User.findById(req.params.id);
    if (!user) throw new NotFoundError("user not found");

    const hashedPassword = await hashPassword(password);
    user.password = hashedPassword;
    await user.save();

    res.status(200).send("<h1>Password has been Updated.</h1>");
  } else {
    res.status(400).send("<h1>Password does not match</h1>");
  }
};

export const registerFace = async (req, res) => {
  const { faceEmbeddings } = req.body;
  const faceData = JSON.parse(faceEmbeddings);

  if (!faceData.landmarks || Object.keys(faceData.landmarks).length < 3) {
    throw new BadRequestError("invalid face data : insufficient facial land marks");
  }

  const requiredLandmarks = ["leftEye", "rightEye", "noseBase"];
  const missingLandmarks = requiredLandmarks.filter((landmark) => !faceData.landmarks[landmark]);

  if (missingLandmarks.length > 0) {
    throw new BadRequestError("invalid face data missing required land marks");
  }

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");

  user.faceEmbeddings = faceEmbeddings;
  user.faceVerificationHistory.push({
    timestamp: new Date(),
    success: true,
    ipAddress: req.ip || null,
    deviceInfo: req.headers["user-agent"] || null,
  });

  await user.save();

  res.status(200).json({ message: "created successfully" });
};

export const verifyFace = async (req, res) => {
  const { faceEmbeddings } = req.body;

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");

  const faceCompare = new FaceCompare();

  const { matched, similarity, threshold } = await faceCompare.compareEmbeddings(
    faceEmbeddings,
    user.faceEmbeddings,
  );

  user.faceVerificationHistory.push({
    timestamp: new Date(),
    success: matched,
    ipAddress: req.ip || null,
    deviceInfo: req.headers["user-agent"] || null,
  });

  await user.save();

  res.status(200).json({
    success: true,
    matched,
    similarity: similarity.toFixed(4),
    threshold,
  });
};

export const resendOtp = async (req, res) => {
  const { email } = req.body;
  if (!email) throw new BadRequestError("Email is required");

  const user = await User.findOne({ email });
  if (!user) throw new NotFoundError("User not found");

  const code = Math.floor(1000 + Math.random() * 9000);
  user.otp = code;
  await user.save();

  const mailOptions = {
    from: {
      name: "Tron Academy App",
      address: process.env.NODEMAILER_EMAIL,
    },
    to: user.email,
    subject: "Resend Verification Code",
    text: `You requested a new verification code for your Tron Academy account. Your new OTP is ${code}`,
  };

  await sendMail(transporter, mailOptions);

  res.status(200).json({
    message: "OTP has been resent to your email",
  });
};

export const logoutAdmin = async (req, res) => {
  res.clearCookie("token", cookieOptions);

  res.status(200).json({
    message: "successfully logged out",
  });
};

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export const googleLogin = async (req, res) => {
  const { idToken } = req.body;
  if (!idToken) throw new BadRequestError("No token provided");

  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: process.env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  const { email, sub: googleId } = payload;

  let user = await User.findOne({ email });

  if (!user) {
    user = new User({
      email,
      password: googleId,
    });
    await user.save();
  }

  const token = createJWT({
    userId: user._id,
    role: user.role,
  });

  res.cookie("token", token, {
    ...cookieOptions,
  });

  res.status(200).json({
    message: "Google sign-in successful",
    token,
  });
};
