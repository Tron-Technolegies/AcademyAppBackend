import "express-async-errors";
// FIX: `dotenv.config()` used to run AFTER all imports were evaluated, so modules that read
// process.env at import time (stripe.js, Google client...) only worked by accident. This loads .env first.
import "dotenv/config";
import mongoose from "mongoose";
import express from "express";
import cookieParser from "cookie-parser";
import path, { dirname } from "path";
import { fileURLToPath } from "url";
import { v2 as cloudinary } from "cloudinary";
import cors from "cors";
import morgan from "morgan";

//router imports
import authRouter from "./routes/authRouter.js";
import userRouter from "./routes/userRouter.js";
import courseCategoryRouter from "./routes/courseCategoryRouter.js";
import courseRouter from "./routes/courseRouter.js";
import instructorRouter from "./routes/instructorRouter.js";
import moduleRouter from "./routes/moduleRouter.js";
import communityRouter from "./routes/communityRouter.js";
import videoRouter from "./routes/videoRouter.js";
import subCommunityRouter from "./routes/subCommunityRouter.js";
import classRouter from "./routes/classRouter.js";
import messageRouter from "./routes/messageRouter.js";
import planRouter from "./routes/planRouter.js";
import paymentRouter from "./routes/paymentRouter.js";
import chatRoomRouter from "./routes/chatRoomRouter.js";
import adminRouter from "./routes/adminRouter.js";
import quizRouter from "./routes/quizRouter.js";
//custom middleware imports
import errorHandlerMiddleware from "./middleware/errorHandlerMiddleware.js";
import { authenticateUser } from "./middleware/authenticationMiddleware.js";
import { app, server } from "./socket/socket.js";
import { stripeWebHook } from "./controllers/paymentController.js";
import allowedOrigins from "./config/allowedOrigins.js";

// Fail fast if something critical is missing (instead of crashing later at runtime)
const requiredEnv = ["MONGODB_URI", "JWT_SECRET"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length) {
  console.error(`Missing required environment variables: ${missingEnv.join(", ")}`);
  process.exit(1);
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUDNAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const _dirname = dirname(fileURLToPath(import.meta.url));

// We run behind Nginx / Cloudflare, so trust the first proxy (correct req.ip for rate-limit + logs)
app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.resolve(_dirname, "./views"));

const corsOptions = {
  credentials: true,
  origin(origin, callback) {
    // no Origin header = mobile app / curl / server-to-server
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Not allowed by CORS"));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
};

app.use(cors(corsOptions));

// Stripe needs the RAW body, so this MUST stay above the JSON parser.
app.post("/api/v1/payments/webhook", express.raw({ type: "application/json" }), stripeWebHook);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.static(path.resolve(_dirname, "./public")));
app.use(morgan("tiny"));

app.options("*", cors(corsOptions));

app.get("/", (req, res) => {
  res.sendFile(path.resolve(_dirname, "./public/index.html"));
});

//routes:
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/user", authenticateUser, userRouter);
app.use("/api/v1/category", authenticateUser, courseCategoryRouter);
app.use("/api/v1/course", authenticateUser, courseRouter);
app.use("/api/v1/instructor", authenticateUser, instructorRouter);
app.use("/api/v1/module", authenticateUser, moduleRouter);
app.use("/api/v1/community", authenticateUser, communityRouter);
app.use("/api/v1/video", authenticateUser, videoRouter);
app.use("/api/v1/subCommunity", authenticateUser, subCommunityRouter);
app.use("/api/v1/class", authenticateUser, classRouter);
app.use("/api/v1/messages", authenticateUser, messageRouter);
app.use("/api/v1/plan", authenticateUser, planRouter);
app.use("/api/v1/payments", authenticateUser, paymentRouter);
app.use("/api/v1/chatRoom", authenticateUser, chatRoomRouter);
app.use("/api/v1/admin", authenticateUser, adminRouter);
app.use("/api/v1/quiz", authenticateUser, quizRouter);

app.use("*", (req, res) => {
  res.status(404).json({ message: "not found" }); //triggers when no route matches
});

app.use(errorHandlerMiddleware); //all errors other than 404

// FIX: was `3000 || process.env.port` -> always 3000
const port = Number(process.env.PORT || process.env.port) || 3000;

try {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("database successfully connected");
  server.listen(port, () => {
    console.log(`server connected on ${port}`);
  });
} catch (error) {
  console.log(error);
  process.exit(1);
}
