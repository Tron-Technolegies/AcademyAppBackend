import crypto from "crypto";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import { BadRequestError, NotFoundError, UnauthenticatedError } from "../errors/customErrors.js";
import User from "../models/UserModel.js";
import { comparePassword, hashPassword } from "../utils/bcrypt.js";
import { createJWT } from "../utils/jwtUtils.js";
import { sendMail, transporter } from "../utils/nodemailer.js";
import FaceCompare from "../utils/faceCompare.js";

const TEN_DAYS = 1000 * 60 * 60 * 24 * 10;
const OTP_TTL = 10 * 60 * 1000; // 10 minutes

const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
};

const setAuthCookie = (res, token) => {
  res.cookie("token", token, { ...cookieOptions, expires: new Date(Date.now() + TEN_DAYS) });
};

// crypto.randomInt instead of Math.random (predictable)
const generateOtp = () => String(crypto.randomInt(1000, 10000));

const mailFrom = { name: "Tron Academy App", address: process.env.NODEMAILER_EMAIL };

export const registerUser = async (req, res) => {
  const { email, password, phoneNumber } = req.body;
  const hashedPassword = await hashPassword(password);

  const code = generateOtp();
  const newUser = new User({
    email,
    phoneNumber,
    password: hashedPassword,
    otp: code,
    otpExpiresAt: new Date(Date.now() + OTP_TTL),
  });
  await newUser.save();

  await sendMail(transporter, {
    from: mailFrom,
    to: newUser.email,
    subject: "verification code",
    text: `You have requested a verification code for your Tron Academy account. Your verification code is ${code}`,
  });

  const token = createJWT({ userId: newUser._id, role: newUser.role });
  setAuthCookie(res, token);

  res.status(201).json({ message: "user created successfully", token });
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) throw new NotFoundError("user not found");

  const isMatch = await comparePassword(password, user.password);
  if (!isMatch) throw new BadRequestError("Invalid credentials");

  const token = createJWT({ userId: user._id, role: user.role });
  setAuthCookie(res, token);

  res.status(201).json({ message: "logged in successfully", token });
};

export const verifyOtp = async (req, res) => {
  const { otp } = req.body;

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("no user found");

  if (!user.otp || String(user.otp) !== String(otp)) {
    throw new UnauthenticatedError("Invalid otp");
  }
  if (user.otpExpiresAt && user.otpExpiresAt < new Date()) {
    throw new UnauthenticatedError("OTP has expired. Please request a new one");
  }

  // one-time use
  user.otp = undefined;
  user.otpExpiresAt = undefined;
  await user.save();

  res.status(200).json({ message: "Successfully verified" });
};

export const logout = async (req, res) => {
  // Mobile clients overwrite their stored token with this instantly-expired one.
  const token = jwt.sign({ userId: "logout" }, process.env.JWT_SECRET, { expiresIn: "1s" });
  res.clearCookie("token", cookieOptions);
  res.status(200).json({ message: "Logged out successfully", token });
};

// ---------- password reset ----------
// SECURITY FIX: the reset link used to contain the raw user id, so anyone who knew/guessed an id
// could set that user's password. The link now carries a signed, 15-minute, single-purpose token.
const createResetToken = (user) =>
  jwt.sign(
    { userId: user._id, purpose: "reset", pv: user.password.slice(-10) },
    process.env.JWT_SECRET,
    {
      expiresIn: "15m",
    },
  );

const readResetToken = async (token) => {
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new BadRequestError("Reset link is invalid or has expired");
  }
  if (decoded.purpose !== "reset")
    throw new BadRequestError("Reset link is invalid or has expired");

  const user = await User.findById(decoded.userId);
  // `pv` ties the token to the current password hash => link stops working after it's used once
  if (!user || user.password.slice(-10) !== decoded.pv) {
    throw new BadRequestError("Reset link is invalid or has expired");
  }
  return user;
};

export const sendResetPassword = async (req, res) => {
  const { id } = req.params; // this is the reset token now
  await readResetToken(id);
  res.render("resetPassword.ejs", { userId: id });
};

export const forgotPassword = async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) throw new NotFoundError("user not found");

  const resetToken = createResetToken(user);

  await sendMail(transporter, {
    from: mailFrom,
    to: user.email,
    subject: "reset password",
    text: `You have requested a password reset for your Tron Academy account. You can reset your password in the following link (valid for 15 minutes).
    https://api.tronacademy.in/api/v1/auth/resetPassword/${resetToken}`,
  });

  res.status(200).json({ message: "link has been sent to your email" });
};

export const resetPassword = async (req, res) => {
  const { password, confirmPassword } = req.body;

  if (password !== confirmPassword) {
    return res.status(400).send("<h1>Password does not match</h1>");
  }
  if (String(password).length < 8) {
    return res.status(400).send("<h1>Password must be at least 8 characters long</h1>");
  }

  const user = await readResetToken(req.params.id);
  user.password = await hashPassword(password);
  await user.save();

  res.status(200).send("<h1>Password has been Updated.</h1>");
};

// ---------- face ----------
const parseFaceData = (raw) => {
  if (!raw) throw new BadRequestError("faceEmbeddings is required");
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    throw new BadRequestError("faceEmbeddings must be valid JSON");
  }
};

export const registerFace = async (req, res) => {
  const faceData = parseFaceData(req.body.faceEmbeddings);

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

  user.faceEmbeddings =
    typeof req.body.faceEmbeddings === "string"
      ? req.body.faceEmbeddings
      : JSON.stringify(faceData);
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
  const faceData = parseFaceData(req.body.faceEmbeddings);

  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("user not found");
  // FIX: used to crash (500) with "Unexpected token n in JSON" when no face was registered
  if (!user.faceEmbeddings) throw new BadRequestError("No face registered for this user");

  const faceCompare = new FaceCompare();
  const { matched, similarity, threshold } = await faceCompare.compareEmbeddings(
    JSON.stringify(faceData),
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

  const code = generateOtp();
  user.otp = code;
  user.otpExpiresAt = new Date(Date.now() + OTP_TTL);
  await user.save();

  await sendMail(transporter, {
    from: mailFrom,
    to: user.email,
    subject: "Resend Verification Code",
    text: `You requested a new verification code for your Tron Academy account. Your new OTP is ${code}`,
  });

  res.status(200).json({ message: "OTP has been resent to your email" });
};

export const logoutAdmin = async (req, res) => {
  res.clearCookie("token", cookieOptions);
  res.status(200).json({ message: "successfully logged out" });
};

// ---------- google ----------
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export const googleLogin = async (req, res) => {
  const { idToken } = req.body;
  if (!idToken) throw new BadRequestError("No token provided");

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch {
    throw new UnauthenticatedError("Invalid Google token");
  }

  const { email, email_verified: emailVerified } = payload;
  if (!email || emailVerified === false) {
    throw new UnauthenticatedError("Google account email is not verified");
  }

  let user = await User.findOne({ email });

  if (!user) {
    // phoneNumber is no longer required in the schema, so this save works now.
    // password used to be the raw Google `sub` id. Store a random hash instead.
    user = new User({
      email,
      password: await hashPassword(crypto.randomBytes(32).toString("hex")),
      firstName: payload.given_name,
      lastName: payload.family_name,
      profilePicUrl: payload.picture,
    });
    await user.save();
  }

  const token = createJWT({ userId: user._id, role: user.role });
  setAuthCookie(res, token);

  res.status(200).json({ message: "Google sign-in successful", token });
};
