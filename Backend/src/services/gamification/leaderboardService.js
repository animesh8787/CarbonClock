import mongoose from "mongoose";
import PointsLedger from "../../models/PointsLedger.js";
import CarbonActivity from "../../models/CarbonActivity.js";
import FriendGroup from "../../models/FriendGroup.js";
import User from "../../models/User.js";
import { gramsToKg } from "../../utils/units.js";
import { startOfIstDay } from "../../utils/ist.js";

// Undone entries never count (see dashboardAggregator.COUNTED)
const COUNTED = { isReversal: false, reversedBy: null };

/**
 * THREE PARALLEL LEADERBOARDS - solves the baseline fairness problem.
 *
 *  absolute    -> lowest total footprint (rewards those already low-impact)
 *  improvement -> biggest reduction vs their OWN 30-day baseline
 *                 (rewards someone switching from car to transit)
 *  consistency -> longest streak of logging days (rewards engagement)
 *
 * A single leaderboard would structurally lock out one of these groups.
 */

const memberIds = async (groupId) => {
  const group = await FriendGroup.findById(groupId).select("members status");
  if (!group) return { ids: [], status: "FORMING" };
  return { ids: group.members, status: group.status };
};

/**
 * QA 29 Nov: totals rewarded NOT logging (one 1 km walk = 0 kg = rank #1) and
 * logging less looked like "improving". Now:
 *  - a "logged day" is a day you actually opened the app and logged
 *    (createdAt, IST) - back-dated entries can't manufacture days;
 *  - footprint boards compare kg per logged day, and only rank people with
 *    at least MIN_LOGGED_DAYS logged days in the window; everyone else is
 *    listed below as "not enough data yet".
 */
export const MIN_LOGGED_DAYS = 7;
export const MIN_BASELINE_DAYS = 5;

const userNames = async (ids) => {
  const users = await User.find({ _id: { $in: ids } }).select("firstName lastName");
  return new Map(users.map((u) => [String(u._id), `${u.firstName} ${u.lastName}`]));
};

/** Per member: emissions, savings and distinct logged days in [from, to). */
const windowStats = async (ids, from, to) => {
  const acts = await CarbonActivity.find({ user: { $in: ids }, ...COUNTED, occurredAt: { $gte: from, $lt: to } })
    .select("user emissionsGrams savedGrams createdAt occurredAt").lean();
  const m = new Map();
  for (const a of acts) {
    const k = String(a.user);
    if (!m.has(k)) m.set(k, { emissions: 0, saved: 0, days: new Set() });
    const r = m.get(k);
    r.emissions += a.emissionsGrams || 0;
    r.saved += a.savedGrams || 0;
    r.days.add(startOfIstDay(a.createdAt || a.occurredAt).getTime());
  }
  return m;
};

export const absoluteBoard = async (groupId) => {
  const { ids } = await memberIds(groupId);
  if (!ids.length) return [];
  const now = new Date();
  const stats = await windowStats(ids, new Date(now - 30 * 86400000), new Date(now.getTime() + 60000));
  const names = await userNames(ids);
  const rows = ids.map((id) => {
    const r = stats.get(String(id));
    const days = r ? r.days.size : 0;
    return {
      userId: id,
      name: names.get(String(id)) || "Unknown",
      daysLogged: days,
      perDayKg: days ? Number(gramsToKg(r.emissions / days).toFixed(2)) : null,
      emissionsKg: r ? gramsToKg(r.emissions) : 0,
      savedKg: r ? gramsToKg(r.saved) : 0,
      noData: days < MIN_LOGGED_DAYS,
      daysNeeded: Math.max(0, MIN_LOGGED_DAYS - days),
    };
  });
  rows.sort((a, b) => (a.noData - b.noData) || (a.noData ? b.daysLogged - a.daysLogged : a.perDayKg - b.perDayKg));
  return rows.map((r, i) => ({ rank: i + 1, ...r }));
};

export const improvementBoard = async (groupId) => {
  const { ids } = await memberIds(groupId);
  if (!ids.length) return [];
  const now = Date.now();
  const d30 = new Date(now - 30 * 86400000), d60 = new Date(now - 60 * 86400000);
  const [recent, baseline] = await Promise.all([windowStats(ids, d30, new Date(now + 60000)), windowStats(ids, d60, d30)]);
  const names = await userNames(ids);
  const rows = ids.map((id) => {
    const k = String(id), b = baseline.get(k), c = recent.get(k);
    const bDays = b ? b.days.size : 0, cDays = c ? c.days.size : 0;
    // per logged day, so logging less often never looks like emitting less
    const basePerDay = bDays ? b.emissions / bDays : 0, currPerDay = cDays ? c.emissions / cDays : 0;
    const insufficientData = bDays < MIN_BASELINE_DAYS || cDays < MIN_BASELINE_DAYS || basePerDay <= 0;
    const pct = insufficientData ? 0 : ((basePerDay - currPerDay) / basePerDay) * 100;
    return {
      userId: id,
      name: names.get(k) || "Unknown",
      baselineKg: Number(gramsToKg(basePerDay).toFixed(2)),
      currentKg: Number(gramsToKg(currPerDay).toFixed(2)),
      reducedKg: Number(gramsToKg(basePerDay - currPerDay).toFixed(2)),
      perDay: true,
      percentChange: Number(pct.toFixed(1)),
      insufficientData,
    };
  });
  rows.sort((a, b) => (a.insufficientData - b.insufficientData) || b.percentChange - a.percentChange);
  return rows.map((r, i) => ({ rank: i + 1, ...r }));
};

export const consistencyBoard = async (groupId) => {
  const { ids } = await memberIds(groupId);
  if (!ids.length) return [];
  // days you actually logged (createdAt), not the dates typed on entries
  const since = new Date(Date.now() - 30 * 86400000);
  const acts = await CarbonActivity.find({ user: { $in: ids }, ...COUNTED, createdAt: { $gte: since } })
    .select("user createdAt").lean();
  const days = new Map();
  for (const a of acts) {
    const k = String(a.user);
    if (!days.has(k)) days.set(k, new Set());
    days.get(k).add(startOfIstDay(a.createdAt).getTime());
  }
  const names = await userNames(ids);
  const rows = ids.map((id) => ({ userId: id, name: names.get(String(id)) || "Unknown", activeDays: days.get(String(id))?.size || 0, outOf: 30 }));
  rows.sort((a, b) => b.activeDays - a.activeDays);
  return rows.map((r, i) => ({ rank: i + 1, ...r }));
};

/** Points board, excluding ledger entries the collusion guard flagged. */
export const pointsBoard = async (groupId) => {
  const { ids } = await memberIds(groupId);
  if (!ids.length) return [];

  const rows = await PointsLedger.aggregate([
    { $match: { user: { $in: ids }, countsForLeaderboard: true } },
    { $group: { _id: "$user", total: { $sum: "$points" } } },
    { $sort: { total: -1 } },
  ]);

  const users = await User.find({ _id: { $in: ids } }).select("firstName lastName badges");
  const map = new Map(users.map((u) => [String(u._id), u]));

  const seen = new Set(rows.map((r) => String(r._id)));
  const tail = ids.filter((id) => !seen.has(String(id))).map((id) => ({ _id: id, total: 0 }));

  return [...rows, ...tail].map((r, i) => {
    const u = map.get(String(r._id));
    return {
      rank: i + 1,
      userId: r._id,
      name: u ? `${u.firstName} ${u.lastName}` : "Unknown",
      points: r.total,
      badges: u?.badges || [],
    };
  });
};

export const allBoards = async (groupId) => {
  const { status } = await memberIds(groupId);
  // A 5-member minimum was originally applied because ranking 2 people is
  // statistically meaningless. But hiding the ENTIRE page until then means a
  // new user - or a solo demo - sees nothing at all, which is worse. Boards
  // now always render; below 5 members they carry an `isProvisional` flag so
  // the UI can label them honestly ("provisional - unlocks fully at 5") while
  // still showing real standings.
  const PROVISIONAL_THRESHOLD = 5;

  const [points, absolute, improvement, consistency] = await Promise.all([
    pointsBoard(groupId),
    absoluteBoard(groupId),
    improvementBoard(groupId),
    consistencyBoard(groupId),
  ]);
  const { ids } = await memberIds(groupId);
  return {
    status,
    memberCount: ids.length,
    membersNeeded: Math.max(0, PROVISIONAL_THRESHOLD - ids.length),
    isProvisional: ids.length < PROVISIONAL_THRESHOLD,
    points, absolute, improvement, consistency,
  };
};
