import { RateLimiterMemory } from "rate-limiter-flexible";
import { StatusCodes } from "http-status-codes";
import { verifyJWT } from "../utils/jwtUtils.js";

// Key = email (if sent) -> else logged-in user id (from a VALID token) -> else IP.
// Using the user/email instead of only the IP avoids blocking a whole college/office behind one NAT.
const getKey = (req) => {
  const email = req.body?.email?.toString().toLowerCase();
  if (email) return `email:${email}`;

  const token = req.headers.authorization?.split(" ")[1] || req.cookies?.token;
  if (token) {
    try {
      return `user:${verifyJWT(token).userId}`;
    } catch {
      /* invalid token -> fall back to IP */
    }
  }
  return `ip:${req.ip}`;
};

const buildLimiter = ({ points, duration, keyPrefix }) => {
  const limiter = new RateLimiterMemory({ points, duration, keyPrefix });

  return async (req, res, next) => {
    try {
      await limiter.consume(getKey(req));
      next();
    } catch (rejRes) {
      const retrySecs = Math.ceil((rejRes?.msBeforeNext || 1000) / 1000);
      res.set("Retry-After", String(retrySecs));
      res.status(StatusCodes.TOO_MANY_REQUESTS).json({
        message: `Too many attempts. Try again in ${retrySecs} seconds`,
      });
    }
  };
};

// login / forgot-password / google: 10 tries per 15 minutes
export const authLimiter = buildLimiter({ points: 10, duration: 15 * 60, keyPrefix: "auth" });
// 4-digit OTP is brute-forceable, keep this strict: 5 tries per 10 minutes
export const otpLimiter = buildLimiter({ points: 5, duration: 10 * 60, keyPrefix: "otp" });
