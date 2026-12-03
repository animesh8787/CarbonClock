import mongoose from "mongoose";

/**
 * Last successful AI-engine result per user. If the engine is asleep or
 * restarting, users get their latest personalised set (clearly labelled with
 * its age) instead of an error. Feedback given meanwhile is queued here and
 * replayed to the engine once it is reachable again.
 */
const recommendationCacheSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", unique: true, required: true },
    payload: { type: mongoose.Schema.Types.Mixed },
    pendingFeedback: [{ recommendationId: String, eventType: String, at: Date }],
  },
  { timestamps: true }
);

export default mongoose.model("RecommendationCache", recommendationCacheSchema);
