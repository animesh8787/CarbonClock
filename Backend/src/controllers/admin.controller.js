import Feedback from "../models/Feedback.js";
import { getUsageAnalytics } from "../services/analytics/usageAnalytics.js";
import { asyncHandler, ok, badRequest, notFound, forbidden } from "../utils/ApiError.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import Transaction from "../models/Transaction.js";
import CarbonActivity from "../models/CarbonActivity.js";
import AdminAction from "../models/AdminAction.js";
import { isAdminUser } from "../config/admin.js";
import { isSuspended } from "../utils/reputation.js";

export const analytics = asyncHandler(async (req, res) => {
  ok(res, await getUsageAnalytics());
});

export const listFeedback = asyncHandler(async (req, res) => {
  const items = await Feedback.find()
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("user", "firstName lastName email");
  ok(
    res,
    items.map((f) => ({
      id: f._id,
      rating: f.rating,
      category: f.category,
      message: f.message,
      page: f.page,
      createdAt: f.createdAt,
      user: f.user ? { name: `${f.user.firstName} ${f.user.lastName}`, email: f.user.email } : null,
    }))
  );
});

/* ---------------------------------------------------------------------- */
/* Moderation: risk signals, suspend / unsuspend, audit trail             */
/* ---------------------------------------------------------------------- */

const FLAG_LABEL = {
  shared_device: "Both accounts used on the same phone",
  copied_location: "Identical GPS fix on two phones",
  too_short: "Session under 10 minutes",
  circular_swap: "Credits going round in a circle",
  device_unknown: "A phone sent no install id (two-phone check not possible)",
  disputed_after_proof: "Disputed after the end QR proved delivery - decide by hand",
};
const nameOf = (u) => (u ? `${u.firstName} ${u.lastName}` : "—");

/** People and pairs an admin should look at, newest evidence first. Read-only. */
export const riskSignals = asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const txns = await Transaction.find({ updatedAt: { $gte: since }, "riskFlags.0": { $exists: true } })
    .sort({ updatedAt: -1 }).limit(300)
    .populate("provider receiver", "firstName lastName email suspended").lean();
  const pairs = new Map();
  for (const t of txns) {
    if (!t.provider || !t.receiver) continue;
    const key = [String(t.provider._id), String(t.receiver._id)].sort().join(":");
    const p = pairs.get(key) || { users: [t.provider, t.receiver], exchanges: 0, flags: {}, last: t.updatedAt };
    p.exchanges += 1;
    for (const f of t.riskFlags) p.flags[f] = (p.flags[f] || 0) + 1;
    pairs.set(key, p);
  }
  const flaggedTrips = await CarbonActivity.find({ verificationStatus: "flagged", createdAt: { $gte: since } }).select("user").lean();
  const tripCount = {};
  for (const a of flaggedTrips) tripCount[a.user] = (tripCount[a.user] || 0) + 1;
  const tripUsers = await User.find({ _id: { $in: Object.keys(tripCount).filter((k) => tripCount[k] >= 3) } })
    .select("firstName lastName email suspended").lean();
  const disputes = await Transaction.countDocuments({ status: "DISPUTED" });

  ok(res, {
    openDisputes: disputes,
    pairs: [...pairs.values()]
      .map((p) => ({
        users: p.users.map((u) => ({ id: u._id, name: nameOf(u), email: u.email, suspended: isSuspended(u) })),
        exchanges: p.exchanges,
        flags: Object.entries(p.flags).map(([k, n]) => ({ key: k, label: FLAG_LABEL[k] || k, count: n })),
        score: Object.values(p.flags).reduce((s, n) => s + n, 0),
        last: p.last,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 50),
    flaggedTrips: tripUsers
      .map((u) => ({ id: u._id, name: nameOf(u), email: u.email, count: tripCount[u._id], suspended: isSuspended(u) }))
      .sort((a, b) => b.count - a.count),
  });
});

const loadTarget = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw badRequest("Invalid user id");
  const target = await User.findById(req.params.id);
  if (!target) throw notFound("User not found");
  if (String(target._id) === String(req.user._id)) throw forbidden("Admins can't change their own account status");
  if (isAdminUser(target)) throw forbidden("Another admin can only be changed in server configuration");
  return target;
};

export const suspendUser = asyncHandler(async (req, res) => {
  const reason = String(req.body?.reason || "").trim().slice(0, 300);
  if (reason.length < 5) throw badRequest("Give a short reason (at least 5 characters) - it is recorded in the audit log");
  // Optional temporary suspension ("1-week ban"): ends by itself after N days
  let until;
  if (req.body?.days !== undefined && req.body.days !== null && req.body.days !== "") {
    const days = Number(req.body.days);
    if (!Number.isInteger(days) || days < 1 || days > 90) throw badRequest("A temporary suspension is 1 to 90 days (leave empty for until lifted)");
    until = new Date(Date.now() + days * 86400000);
  }
  const target = await loadTarget(req);
  target.suspended = { at: new Date(), reason, by: req.user._id, ...(until ? { until } : {}) };
  await target.save();
  await AdminAction.create({ admin: req.user._id, action: "suspend_user", targetUser: target._id, detail: until ? `${reason} (for ${req.body.days} days)` : reason });
  ok(res, { id: target._id, suspended: true, until: until || null }, `${target.firstName} is suspended from the Time Bank${until ? ` for ${req.body.days} days` : " until lifted"}`);
});

export const unsuspendUser = asyncHandler(async (req, res) => {
  const target = await loadTarget(req);
  target.suspended = undefined;
  await target.save();
  await AdminAction.create({ admin: req.user._id, action: "unsuspend_user", targetUser: target._id, detail: String(req.body?.reason || "").slice(0, 300) });
  ok(res, { id: target._id, suspended: false }, `${target.firstName} can use the Time Bank again`);
});

export const auditLog = asyncHandler(async (req, res) => {
  const rows = await AdminAction.find().sort({ createdAt: -1 }).limit(100)
    .populate("admin targetUser", "firstName lastName").lean();
  ok(res, rows.map((r) => ({
    id: r._id, at: r.createdAt, action: r.action, detail: r.detail,
    admin: r.admin ? nameOf(r.admin) : "Automatic",
    target: r.targetUser ? nameOf(r.targetUser) : r.targetTransaction ? `Exchange …${String(r.targetTransaction).slice(-6)}` : "—",
  })));
});
