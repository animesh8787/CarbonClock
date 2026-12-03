import mongoose from "mongoose";

/**
 * Records that a user's completion of a specific weekly challenge has
 * already been awarded points - the only piece of state this feature needs.
 * PROGRESS itself is never stored here; it's computed live from real
 * Transaction/CarbonActivity documents every time (see challengeService.js),
 * which means progress can never drift out of sync with what actually
 * happened - there's no separate counter to get out of step with reality.
 */
const challengeCompletionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: "FriendGroup", index: true },
    weekKey: { type: String, required: true }, // e.g. "2026-W34"
    templateId: { type: String, required: true },
    pointsAwarded: { type: Number, required: true },
  },
  { timestamps: true }
);

// One completion per user per challenge per week - the row's existence IS the
// "already awarded" flag, checked via a unique-key catch, not a boolean read.
challengeCompletionSchema.index({ user: 1, weekKey: 1, templateId: 1 }, { unique: true });

export default mongoose.model("ChallengeCompletion", challengeCompletionSchema);
