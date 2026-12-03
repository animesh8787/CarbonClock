import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { unauthorized } from "../utils/ApiError.js";

export const signToken = (userId, version = 0) =>
  jwt.sign({ id: userId, v: version || 0 }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });

export const protect = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return next(unauthorized("No token provided"));

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);
    if (!user) return next(unauthorized("User no longer exists"));
    // Password changed or "sign out of all devices" since this token was issued
    if ((decoded.v || 0) !== (user.tokenVersion || 0)) return next(unauthorized("Your session has ended - please sign in again"));

    req.user = user;
    next();
  } catch (err) {
    next(unauthorized("Invalid or expired token"));
  }
};
