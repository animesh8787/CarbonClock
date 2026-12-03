import mongoose from "mongoose";

const friendGroupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: [60, "Circle name must be under 60 characters"] },
    description: { type: String, trim: true, default: "", maxlength: 300 },
    inviteCode: { type: String, required: true, unique: true, index: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // FORMING (<5 members) hides leaderboards - a 2-person ranking is meaningless
    status: { type: String, enum: ["FORMING", "ACTIVE"], default: "FORMING" },
  },
  { timestamps: true }
);

friendGroupSchema.methods.refreshStatus = function () {
  this.status = this.members.length >= 5 ? "ACTIVE" : "FORMING";
};

/**
 * Recompute status from the CURRENT member count in the database, touching
 * only the status field - never re-saves the members array, so concurrent
 * joins/leaves can't overwrite each other (lost-update bug fixed 28 Nov).
 */
friendGroupSchema.statics.syncStatus = async function (groupId) {
  const g = await this.findById(groupId).select("members").lean();
  if (!g) return null;
  const status = g.members.length >= 5 ? "ACTIVE" : "FORMING";
  await this.updateOne({ _id: groupId }, { $set: { status } });
  return { memberCount: g.members.length, status };
};

export default mongoose.model("FriendGroup", friendGroupSchema);
