import { isAdminUser } from "../config/admin.js";
import { forbidden } from "../utils/ApiError.js";
import { isSuspended } from "../utils/reputation.js";

/** Must run AFTER `protect`. */
export const requireAdmin = (req, res, next) =>
  isAdminUser(req.user) ? next() : next(forbidden("Admin access required"));

/** Suspended accounts can read but cannot use the Time Bank. */
export const notSuspended = (req, res, next) => {
  if (!isSuspended(req.user)) return next();
  const until = req.user.suspended.until ? ` until ${new Date(req.user.suspended.until).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST` : " while an admin reviews it";
  return next(forbidden(`Your account is suspended from the Time Bank${until}. Contact support if you think this is a mistake.`));
};
