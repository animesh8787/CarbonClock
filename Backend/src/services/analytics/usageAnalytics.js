import User from "../../models/User.js";
import FriendGroup from "../../models/FriendGroup.js";
import ServiceListing from "../../models/ServiceListing.js";
import Transaction from "../../models/Transaction.js";
import CarbonActivity from "../../models/CarbonActivity.js";
import Feedback from "../../models/Feedback.js";
import { TRANSACTION_STATUS } from "../../config/constants.js";
import { istWeekRange, IST_OFFSET_MS } from "../../utils/ist.js";

const DAY = 86400000;
const WEEKS = 8;
const kg = (g) => Math.round(((g || 0) / 1000) * 100) / 100;

/** Start of the IST week (Monday 00:00 IST) containing `d`, as a real instant. */
export const weekStart = (d) => istWeekRange(d).start;

/** "YYYY-MM-DD" of an instant as read on an IST calendar. */
const istDateKey = (d) => new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** Fills a fixed window of weekly buckets (IST weeks) so charts never have holes. */
export const fillWeeks = (rows, now = new Date(), weeks = WEEKS) => {
  const byKey = new Map(rows.map((r) => [istDateKey(r._id), r.count]));
  const start = weekStart(new Date(now.getTime() - (weeks - 1) * 7 * DAY));
  return Array.from({ length: weeks }, (_, i) => {
    const key = istDateKey(new Date(start.getTime() + i * 7 * DAY));
    return { week: key, count: byKey.get(key) || 0 };
  });
};

/**
 * Behaviour change (proposal Objective 5): for every user with carbon data in
 * BOTH the last 30 days and the 30 days before, did their emissions fall?
 */
export const summariseBehaviour = (rows) => {
  const comparable = rows.filter((r) => r.recent > 0 && r.previous > 0);
  if (!comparable.length) return { comparableUsers: 0, reducedPct: null, avgChangePct: null };
  const reduced = comparable.filter((r) => r.recent < r.previous).length;
  const avgChange =
    comparable.reduce((a, r) => a + ((r.recent - r.previous) / r.previous) * 100, 0) / comparable.length;
  return {
    comparableUsers: comparable.length,
    reducedPct: Math.round((reduced / comparable.length) * 100),
    avgChangePct: Math.round(avgChange * 10) / 10,
  };
};

export const getUsageAnalytics = async (now = new Date()) => {
  const d7 = new Date(now.getTime() - 7 * DAY);
  const d30 = new Date(now.getTime() - 30 * DAY);
  const d60 = new Date(now.getTime() - 60 * DAY);
  const windowStart = weekStart(new Date(now.getTime() - (WEEKS - 1) * 7 * DAY));
  // Weekly buckets (Monday 00:00 IST) are counted in JS so this works on any
  // MongoDB-compatible store, not only on servers with $dateTrunc.
  const bucketByWeek = (rows, field) => {
    const m = new Map();
    for (const r of rows) {
      const k = istWeekRange(r[field]).start.getTime();
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].map(([k, count]) => ({ _id: new Date(k), count }));
  };

  // Demo accounts (npm run seed:demo) never count towards real usage figures.
  const demoIds = await User.find({ isDemo: true }).distinct("_id");
  const realUser = { _id: { $nin: demoIds } };
  const realBy = (field) => ({ [field]: { $nin: demoIds } });
  const realTxn = { provider: { $nin: demoIds }, receiver: { $nin: demoIds } };

  const [
    users, verifiedUsers, groups, listings,
    txnByStatus, txnAgg, ratingAgg,
    carbonTotals, carbonByDomain, linkedCount,
    activeCarbon7, activeCarbon30, activeTxnProvider30, activeTxnReceiver30, activeTxn7p, activeTxn7r,
    signupRows, activityRows, behaviourRows,
    feedbackAgg, feedbackByCat, feedbackCount, activities30,
  ] = await Promise.all([
    User.countDocuments(realUser),
    User.countDocuments({ ...realUser, isVerified: true }),
    FriendGroup.countDocuments({ owner: { $nin: demoIds } }),
    ServiceListing.countDocuments(realBy("provider")),

    Transaction.aggregate([{ $match: realTxn }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Transaction.aggregate([
      { $match: { ...realTxn, status: TRANSACTION_STATUS.COMPLETED } },
      { $group: { _id: null, hours: { $sum: "$hours" }, credits: { $sum: "$credits" } } },
    ]),
    Transaction.aggregate([
      { $match: { ...realTxn, "feedback.rating": { $exists: true } } },
      { $group: { _id: null, sum: { $sum: "$feedback.rating" }, n: { $sum: 1 } } },
    ]),

    // Net totals over every record (an undo's compensating record cancels its original);
    // the count is of entries still standing.
    // Savings are summed in JS over the (few) rows that carry a saving, like
    // the dashboard does: some MongoDB-compatible stores mis-sum this field in
    // $group, and the admin figure must be right everywhere.
    Promise.all([
      CarbonActivity.aggregate([{ $match: realBy("user") }, { $group: { _id: null, emissions: { $sum: "$emissionsGrams" } } }]),
      CarbonActivity.find({ ...realBy("user"), savedGrams: { $ne: 0 } }).select("savedGrams").lean(),
      CarbonActivity.countDocuments({ ...realBy("user"), isReversal: { $ne: true }, reversedBy: null }),
    ]).then(([t, savedRows, count]) => [{ emissions: t[0]?.emissions || 0, saved: savedRows.reduce((sum, r) => sum + (Number(r.savedGrams) || 0), 0), count }]),
    CarbonActivity.aggregate([
      { $match: { ...realBy("user"), isReversal: { $ne: true }, reversedBy: null } },
      { $group: { _id: "$domain", count: { $sum: 1 }, emissions: { $sum: "$emissionsGrams" } } },
    ]),
    CarbonActivity.countDocuments({ ...realBy("user"), source: "time_bank_linked", isReversal: { $ne: true }, reversedBy: null }),

    CarbonActivity.distinct("user", { ...realBy("user"), occurredAt: { $gte: d7 }, isReversal: { $ne: true } }),
    CarbonActivity.distinct("user", { ...realBy("user"), occurredAt: { $gte: d30 }, isReversal: { $ne: true } }),
    Transaction.distinct("provider", { ...realTxn, createdAt: { $gte: d30 } }),
    Transaction.distinct("receiver", { ...realTxn, createdAt: { $gte: d30 } }),
    Transaction.distinct("provider", { ...realTxn, createdAt: { $gte: d7 } }),
    Transaction.distinct("receiver", { ...realTxn, createdAt: { $gte: d7 } }),

    User.find({ ...realUser, createdAt: { $gte: windowStart } }).select("createdAt").lean().then((r) => bucketByWeek(r, "createdAt")),
    CarbonActivity.find({ ...realBy("user"), occurredAt: { $gte: windowStart }, isReversal: { $ne: true }, reversedBy: null })
      .select("occurredAt").lean().then((r) => bucketByWeek(r, "occurredAt")),
    CarbonActivity.find({ ...realBy("user"), occurredAt: { $gte: d60 }, isReversal: { $ne: true }, reversedBy: null })
      .select("user occurredAt emissionsGrams").lean()
      .then((rows) => {
        const m = new Map();
        for (const r of rows) {
          const k = String(r.user);
          const o = m.get(k) || { recent: 0, previous: 0 };
          if (r.occurredAt >= d30) o.recent += r.emissionsGrams; else o.previous += r.emissionsGrams;
          m.set(k, o);
        }
        return [...m.values()];
      }),

    // average only over feedback that actually carries a rating
    Feedback.aggregate([{ $match: { ...realBy("user"), rating: { $type: "number" } } }, { $group: { _id: null, sum: { $sum: "$rating" }, n: { $sum: 1 } } }]),
    Feedback.aggregate([{ $match: realBy("user") }, { $group: { _id: "$category", count: { $sum: 1 } } }]),
    Feedback.countDocuments(realBy("user")),
    CarbonActivity.countDocuments({ ...realBy("user"), occurredAt: { $gte: d30 }, isReversal: { $ne: true }, reversedBy: null }),
  ]);

  const uniq = (...lists) => new Set(lists.flat().map(String)).size;
  const statusMap = Object.fromEntries(txnByStatus.map((s) => [s._id, s.count]));
  const totalTxn = txnByStatus.reduce((a, s) => a + s.count, 0);
  const completed = statusMap[TRANSACTION_STATUS.COMPLETED] || 0;
  const c = carbonTotals[0] || { emissions: 0, saved: 0, count: 0 };
  const active30 = uniq(activeCarbon30, activeTxnProvider30, activeTxnReceiver30);

  return {
    generatedAt: now.toISOString(),
    demoAccountsExcluded: demoIds.length,
    totals: { users, verifiedUsers, groups, listings },
    engagement: {
      activeUsers7d: uniq(activeCarbon7, activeTxn7p, activeTxn7r),
      activeUsers30d: active30,
      activeRate30dPct: users ? Math.round((active30 / users) * 100) : 0,
      activitiesPerActiveUser: active30 ? Math.round((activities30 / active30) * 10) / 10 : 0,
    },
    timeBank: {
      transactions: totalTxn,
      byStatus: statusMap,
      completionRatePct: totalTxn ? Math.round((completed / totalTxn) * 100) : 0,
      hoursExchanged: txnAgg[0]?.hours || 0,
      creditsCirculated: txnAgg[0]?.credits || 0,
      avgServiceRating: ratingAgg[0]?.n ? Math.round((ratingAgg[0].sum / ratingAgg[0].n) * 100) / 100 : null,
      ratedServices: ratingAgg[0]?.n || 0,
    },
    carbon: {
      activities: c.count,
      timeBankLinkedActivities: linkedCount,
      savedKg: kg(c.saved),
      emissionsKg: kg(c.emissions),
      byDomain: carbonByDomain.map((d) => ({ domain: d._id, count: d.count, emissionsKg: kg(d.emissions) })),
    },
    behaviourChange: summariseBehaviour(behaviourRows),
    growth: {
      signupsPerWeek: fillWeeks(signupRows, now),
      activitiesPerWeek: fillWeeks(activityRows, now),
    },
    feedback: {
      count: feedbackCount,
      avgSatisfaction: feedbackAgg[0]?.n ? Math.round((feedbackAgg[0].sum / feedbackAgg[0].n) * 100) / 100 : null,
      byCategory: Object.fromEntries(feedbackByCat.map((f) => [f._id, f.count])),
    },
  };
};
