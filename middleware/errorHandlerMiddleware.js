import { StatusCodes } from "http-status-codes";

const errorHandlerMiddleware = (err, req, res, next) => {
  console.log(err);

  let statusCode = err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR;
  let message = err.message || "something went wrong. try again later";

  // Mongoose: bad ObjectId (e.g. /course/getCourse/abc)
  if (err.name === "CastError") {
    statusCode = StatusCodes.BAD_REQUEST;
    message = `Invalid ${err.path || "id"}`;
  }

  // Mongoose: schema validation failed
  if (err.name === "ValidationError" && err.errors) {
    statusCode = StatusCodes.BAD_REQUEST;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(", ");
  }

  // Mongo: duplicate key (unique email / phone)
  if (err.code === 11000) {
    statusCode = StatusCodes.CONFLICT;
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "value";
    message = `${field} already exists`;
  }

  // JWT problems
  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    statusCode = StatusCodes.UNAUTHORIZED;
    message = "Invalid Authorization";
  }

  // CORS rejection
  if (err.message === "Not allowed by CORS") {
    statusCode = StatusCodes.FORBIDDEN;
  }

  // never leak internals on a 500 in production
  if (statusCode === StatusCodes.INTERNAL_SERVER_ERROR && process.env.NODE_ENV === "production") {
    message = "something went wrong. try again later";
  }

  res.status(statusCode).json({ message });
};

export default errorHandlerMiddleware;
