import CarbonActivity from "../../models/CarbonActivity.js";
import Transaction from "../../models/Transaction.js";
import User from "../../models/User.js";
import FriendGroup from "../../models/FriendGroup.js";
import { gramsToKg, creditsToHours } from "../../utils/units.js";
import { CREDITS_PER_HOUR, TRANSACTION_STATUS, CARBON_DOMAINS } from "../../config/constants.js";
import { badgeForPoints } from "../gamification/pointsService.js";
import { istMonthKey, startOfIstDay, istWeekRange, IST_OFFSET_MS } from "../../utils/ist.js";
import { activeGroupId } from "../../utils/activeGroup.js";

const KG_CO2_PER_TREE_YEAR = 21;

/**
 * What "counts" in every total: real records that have not been undone.
 * Undo writes a compensating record AND marks the original; totals must skip
 * both, otherwise an undone entry keeps inflating the dashboard (that was a
 * real bug: only the compensating record was being excluded).
 */
export const COUNTED = { isReversal: false, reversedBy: null };

const kg = (g) => Number(gramsToKg(g));

/**
 * A scanned electricity bill covers its billing period (e.g. 31 days). For the
 * day / week / month charts it is spread evenly over those days, so a monthly
 * bill doesn't appear as one giant spike on the day it was scanned. Totals are
 * unchanged. Everything else is a single point in time.
 */
export const spreadOverPeriod = (a) => {
  const pd = Math.max(1, Math.min(92, Math.round(Number(a.inputs?.periodDays) || 1)));
  const t = new Date(a.occurredAt).getTime();
  if (pd === 1) return [{ when: new Date(t), e: a.emissionsGrams || 0, s: a.savedGrams || 0 }];
  return Array.from({ length: pd }, (_, k) => ({ when: new Date(t - k * 86400000), e: (a.emissionsGrams || 0) / pd, s: (a.savedGrams || 0) / pd }));
};

/** The last n IST month keys, oldest first, e.g. ["2025-12", ..., "2026-11"]. */
export const lastMonths = (n = 12, now = new Date()) => {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() - i, 15));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
};
const monthStart = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1) - IST_OFFSET_MS);
};

/**
 * Totals + series for the dashboard. Bucketing happens here in JS (IST) rather
 * than with $dateToString, so it runs on any MongoDB-compatible database and is
 * covered by the same integration tests everywhere.
 */
/** Modes that count towards the weekly "low-carbon trips" goal on the dashboard. */
export const LOW_CARBON_MODES = new Set(["public_transit", "rail_metro", "walk_cycle", "shared_ride", "electric_vehicle", "e_rickshaw", "electric_two_wheeler"]);
export const WEEKLY_TRIP_GOAL = 5;
const istDayKey = (d) => new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Habit signals for the dashboard, from the days entries were actually made
 * (occurredAt) - never from the charts' spread-out bill shares, so one
 * scanned monthly bill can't fake a 31-day streak.
 *  - streakDays: consecutive IST days with at least one entry, counting back
 *    from today (or from yesterday if nothing is logged yet today, so the
 *    streak isn't "lost" at breakfast).
 *  - weekLowCarbonTrips: bus / metro / walk-cycle / shared / electric trips
 *    logged this IST week (Monday 00:00 onwards).
 */
export const engagementFrom = (acts, now = new Date()) => {
  // A streak day is a day you actually logged (createdAt): back-dating last
  // week's trips today is fine for your totals, but it can't build a streak.
  const days = new Set(acts.map((a) => istDayKey(a.createdAt || a.occurredAt)));
  const today = istDayKey(now);
  let streakDays = 0;
  let cursor = now.getTime() - (days.has(today) ? 0 : 86400000);
  while (days.has(istDayKey(cursor)) && streakDays < 400) { streakDays += 1; cursor -= 86400000; }
  const { start } = istWeekRange(now);
  const todays = acts.filter((a) => istDayKey(a.occurredAt) === today);
  return {
    streakDays,
    loggedToday: todays.length,
    todayEmissionsKg: kg(todays.reduce((s, a) => s + (a.emissionsGrams || 0) / Math.max(1, Number(a.inputs?.periodDays) || 1), 0)),
    todaySavedKg: kg(todays.reduce((s, a) => s + (a.savedGrams || 0), 0)),
    weekLowCarbonTrips: acts.filter((a) => a.domain === "transportation" && LOW_CARBON_MODES.has(a.subtype)
      && new Date(a.occurredAt) >= start && new Date(a.occurredAt) <= now).length,
    weeklyTripGoal: WEEKLY_TRIP_GOAL,
  };
};

export const getSummary = async (userId) => {
  const user = await User.findById(userId).select("firstName lastName email credits heldCredits points badges region groups primaryGroup");
  const months = lastMonths(12);
  const since = monthStart(months[0]);

  const all = await CarbonActivity.find({ user: user._id, ...COUNTED })
    .select("domain subtype emissionsGrams savedGrams occurredAt createdAt inputs.periodDays").lean();

  let emissions = 0, saved = 0;
  const byDomainMap = {};
  const monthly = Object.fromEntries(months.map((m) => [m, { emissions: 0, saved: 0, byDomain: {} }]));
  const day0 = startOfIstDay(new Date(Date.now() - 29 * 86400000));
  const daily = Array.from({ length: 30 }, () => ({ emissions: 0, saved: 0 }));
  const week0 = istWeekRange(new Date(Date.now() - 11 * 7 * 86400000)).start;
  const weekly = Array.from({ length: 12 }, () => ({ emissions: 0, saved: 0 }));

  for (const a of all) {
    emissions += a.emissionsGrams; saved += a.savedGrams;
    const d = (byDomainMap[a.domain] ||= { emissions: 0, saved: 0 });
    d.emissions += a.emissionsGrams; d.saved += a.savedGrams;
    for (const { when, e, s: sv } of spreadOverPeriod(a)) {
      if (when >= since) {
        const m = monthly[istMonthKey(when)];
        if (m) {
          m.emissions += e; m.saved += sv;
          m.byDomain[a.domain] = (m.byDomain[a.domain] || 0) + e;
        }
      }
      const di = Math.floor((when - day0) / 86400000);
      if (di >= 0 && di < 30) { daily[di].emissions += e; daily[di].saved += sv; }
      const wi = Math.floor((when - week0) / (7 * 86400000));
      if (wi >= 0 && wi < 12) { weekly[wi].emissions += e; weekly[wi].saved += sv; }
    }
  }

  let running = 0;
  const cumulativeSavedKg = months.map((m) => kg((running += monthly[m].saved)));

  const earned = await Transaction.find({
    provider: user._id, status: TRANSACTION_STATUS.COMPLETED, completedAt: { $gte: since },
  }).select("credits completedAt").lean();
  const creditByMonth = {};
  for (const t of earned) creditByMonth[istMonthKey(t.completedAt)] = (creditByMonth[istMonthKey(t.completedAt)] || 0) + t.credits;
  let runningCr = 0;
  const monthlyCredits = months.map((m) => (runningCr += creditByMonth[m] || 0));

  const completedTransactions = await Transaction.countDocuments({
    $or: [{ provider: user._id }, { receiver: user._id }], status: TRANSACTION_STATUS.COMPLETED,
  });

  const savedKg = kg(saved);
  const domains = CARBON_DOMAINS.filter((d) => byDomainMap[d]);
  return {
    user: { id: user._id, name: `${user.firstName} ${user.lastName}`, email: user.email, region: user.region },
    credits: user.credits,
    heldCredits: user.heldCredits || 0,
    hours: creditsToHours(user.credits, CREDITS_PER_HOUR),
    points: user.points,
    badge: badgeForPoints(user.points),
    badges: user.badges,
    savedKg,
    emissionsKg: kg(emissions),
    treesEquivalent: Math.floor(savedKg / KG_CO2_PER_TREE_YEAR),
    activityCount: all.length,
    completedTransactions,
    engagement: engagementFrom(all),
    byDomain: domains.map((d) => ({ domain: d, emissionsKg: kg(byDomainMap[d].emissions), savedKg: kg(byDomainMap[d].saved) })),
    series: {
      months,
      cumulativeSavedKg,
      monthlySavedKg: months.map((m) => kg(monthly[m].saved)),
      monthlyEmissionsKg: months.map((m) => kg(monthly[m].emissions)),
      monthlyByDomainKg: Object.fromEntries(CARBON_DOMAINS.map((d) => [d, months.map((m) => kg(monthly[m].byDomain[d] || 0))])),
      monthlyCredits,
      days: Array.from({ length: 30 }, (_, i) => new Date(day0.getTime() + i * 86400000 + IST_OFFSET_MS).toISOString().slice(0, 10)),
      dailyEmissionsKg: daily.map((d) => kg(d.emissions)),
      dailySavedKg: daily.map((d) => kg(d.saved)),
      weeklyEmissionsKg: weekly.map((w) => kg(w.emissions)),
      weeklySavedKg: weekly.map((w) => kg(w.saved)),
    },
  };
};

/**
 * Me vs my active friend circle, month by month. Members of a circle already
 * see each other on the leaderboard, so names are shown; outsiders never are.
 * metric: "emissions" (lower is better) | "saved" (higher is better)
 */
export const getCircleComparison = async (userId, { metric = "emissions", months: n = 6, groupId } = {}) => {
  if (!["emissions", "saved"].includes(metric)) metric = "emissions";
  n = Math.min(12, Math.max(3, Number(n) || 6));
  const user = await User.findById(userId).select("firstName groups primaryGroup");
  const gid = groupId && (user.groups || []).some((g) => String(g) === String(groupId)) ? groupId : activeGroupId(user);
  const group = gid ? await FriendGroup.findById(gid).select("name members").populate("members", "firstName lastName") : null;
  const members = group?.members?.length ? group.members : [{ _id: user._id, firstName: user.firstName, lastName: "" }];

  const months = lastMonths(n);
  const since = monthStart(months[0]);
  const field = metric === "saved" ? "savedGrams" : "emissionsGrams";
  const rows = await CarbonActivity.find({ user: { $in: members.map((m) => m._id) }, occurredAt: { $gte: since }, ...COUNTED })
    .select(`user occurredAt ${field} inputs.periodDays`).lean();

  const per = Object.fromEntries(members.map((m) => [String(m._id), Object.fromEntries(months.map((k) => [k, 0]))]));
  const logged = new Set(rows.map((r) => String(r.user)));
  for (const r of rows) {
    for (const { when, e, s: sv } of spreadOverPeriod(r)) {
      const k = istMonthKey(when);
      if (per[String(r.user)] && k in per[String(r.user)]) per[String(r.user)][k] += metric === "saved" ? sv : e;
    }
  }
  const people = members.map((m) => {
    const values = months.map((k) => kg(per[String(m._id)][k]));
    return {
      id: String(m._id),
      name: String(m._id) === String(user._id) ? "You" : `${m.firstName} ${(m.lastName || "").charAt(0)}`.trim(),
      isMe: String(m._id) === String(user._id),
      values,
      total: Number(values.reduce((s, v) => s + v, 0).toFixed(2)),
      hasData: logged.has(String(m._id)),
    };
  });
  const active = people.filter((p) => p.hasData);
  const average = months.map((_, i) => {
    const vals = active.map((p) => p.values[i]);
    return vals.length ? Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(2)) : 0;
  });
  // People who logged nothing aren't "lowest emitters" - they go last, unranked
  const ranked = [
    ...active.sort((a, b) => (metric === "saved" ? b.total - a.total : a.total - b.total)),
    ...people.filter((p) => !p.hasData),
  ];
  return {
    metric,
    betterIs: metric === "saved" ? "higher" : "lower",
    months,
    circle: group ? { id: group._id, name: group.name, members: members.length } : null,
    average,
    people: ranked.map((p, i) => ({ ...p, rank: p.hasData ? i + 1 : null })),
    myRank: ranked.find((p) => p.isMe)?.hasData ? ranked.findIndex((p) => p.isMe) + 1 : null,
  };
};

export const getActivityHistory = async (userId, { limit = 50, domain } = {}) => {
  const q = { user: userId, isReversal: false };
  if (domain && CARBON_DOMAINS.includes(domain)) q.domain = domain;
  return CarbonActivity.find(q)
    .populate("sourceTransaction", "category hours credits")
    .sort({ occurredAt: -1 })
    .limit(Math.min(200, Math.max(1, Number(limit) || 50)));
};
