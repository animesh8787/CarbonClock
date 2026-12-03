import mongoose from "mongoose";

/**
 * In-app user feedback (proposal Objective 5 / Method §9: "feedback is
 * collected from users during testing phases to identify usability issues").
 * Kept separate from ContactSubmission, which is the public contact form.
 */
export const FEEDBACK_CATEGORIES = ["bug", "idea", "praise", "other"];

const feedbackSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 }, // overall satisfaction
    category: { type: String, enum: FEEDBACK_CATEGORIES, default: "other" },
    message: { type: String, trim: true, maxlength: 2000, default: "" },
    page: { type: String, trim: true, maxlength: 120, default: "" }, // where they were
  },
  { timestamps: true }
);

feedbackSchema.index({ createdAt: -1 });

export default mongoose.model("Feedback", feedbackSchema);
