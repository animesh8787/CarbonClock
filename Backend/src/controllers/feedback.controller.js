import Feedback, { FEEDBACK_CATEGORIES } from "../models/Feedback.js";
import { asyncHandler, badRequest, created } from "../utils/ApiError.js";

export const submitFeedback = asyncHandler(async (req, res) => {
  const rating = Number(req.body.rating);
  const category = FEEDBACK_CATEGORIES.includes(req.body.category) ? req.body.category : "other";
  const message = String(req.body.message || "").trim();
  const page = String(req.body.page || "").slice(0, 120);

  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    throw badRequest("Please choose a rating from 1 to 5");
  if (message.length > 2000) throw badRequest("Feedback is too long (max 2000 characters)");

  await Feedback.create({ user: req.user._id, rating, category, message, page });
  created(res, null, "Thank you - your feedback helps us improve CarbonClock");
});
