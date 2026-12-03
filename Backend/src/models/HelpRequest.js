import mongoose from "mongoose";
import { SERVICE_CATEGORY_KEYS } from "../config/constants.js";

/**
 * "Ask for help": a need posted to your circle with a deadline
 * ("Need someone to fix my cycle before Friday"). The first friend who taps
 * "I can help" takes it (atomic claim), and it becomes an ordinary Time Bank
 * exchange - same escrow, QR proof, billing and anti-fraud rules.
 */
export const HELP_STATUS = { OPEN: "OPEN", TAKEN: "TAKEN", CANCELLED: "CANCELLED", EXPIRED: "EXPIRED" };

const helpRequestSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: "FriendGroup", required: true, index: true },
    // "circle": only your circle sees it; "extended": also friends of your circle's members
    audience: { type: String, enum: ["circle", "extended"], default: "circle" },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, default: "", maxlength: 400 },
    category: { type: String, enum: SERVICE_CATEGORY_KEYS, required: true },
    hours: { type: Number, required: true, min: 0.25, max: 8 },
    deadline: { type: Date, required: true },
    status: { type: String, enum: Object.values(HELP_STATUS), default: HELP_STATUS.OPEN, index: true },
    takenBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    takenAt: { type: Date },
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" },
    reopenedCount: { type: Number, default: 0 },
    cancelReason: { type: String, maxlength: 300 },
  },
  { timestamps: true }
);

helpRequestSchema.index({ status: 1, deadline: 1 });

export default mongoose.model("HelpRequest", helpRequestSchema);
