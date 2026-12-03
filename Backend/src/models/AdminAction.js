import mongoose from "mongoose";

/** Append-only audit trail of everything an admin does. */
const adminActionSchema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // null = automatic job
    action: { type: String, required: true, enum: ["resolve_dispute", "suspend_user", "unsuspend_user"] },
    targetUser: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    targetTransaction: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" },
    detail: { type: String, maxlength: 400 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
adminActionSchema.index({ createdAt: -1 });

export default mongoose.model("AdminAction", adminActionSchema);
