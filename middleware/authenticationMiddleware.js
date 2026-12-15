import { UnauthenticatedError, UnauthorizedError } from "../errors/customErrors.js";
import { verifyJWT } from "../utils/jwtUtils.js";
import User from "../models/UserModel.js";

// NOTE: the unused Redis client was removed (it was never connected or used).

export const authenticateUser = async (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1] || req.cookies?.token;
  if (!token) throw new UnauthenticatedError("unable to access");

  let decoded;
  try {
    decoded = verifyJWT(token);
  } catch (error) {
    throw new UnauthenticatedError("Invalid Authorization");
  }

  const user = await User.findById(decoded.userId).catch(() => null);
  // user deleted (or the "logout" token) => not authenticated
  if (!user) throw new UnauthenticatedError("Invalid Authorization");

  const now = new Date();

  // Auto-downgrade expired subscriptions / trials.
  // A "subscriber" without an end date is treated as expired (the old code never expired it).
  if (user.subscriptionType === "subscriber") {
    if (!user.subscriptionEndDate || user.subscriptionEndDate < now) {
      user.subscriptionType = "free-user";
      await user.save();
    }
  } else if (user.subscriptionType === "free-trial") {
    if (!user.freeTrialEnd || user.freeTrialEnd < now) {
      user.subscriptionType = "free-user";
      await user.save();
    }
  }

  req.user = {
    userId: user._id.toString(),
    role: user.role, // role from DB, not from the (possibly stale) token
    subscriptionType: user.subscriptionType || "free-user",
  };
  next();
};

export const isAdmin = (req, res, next) => {
  if (req.user?.role === "admin") return next();
  throw new UnauthorizedError("Access Denied");
};

export const isInstructorOrAdmin = (req, res, next) => {
  if (req.user?.role === "admin" || req.user?.role === "teacher") return next();
  throw new UnauthorizedError("Access Denied");
};

export const isPaidSubscriber = (req, res, next) => {
  if (req.user?.subscriptionType === "subscriber") return next();
  throw new UnauthorizedError("Access Denied");
};
