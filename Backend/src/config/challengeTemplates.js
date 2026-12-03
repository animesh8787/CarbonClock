import Transaction from "../models/Transaction.js";
import CarbonActivity from "../models/CarbonActivity.js";
import { isNewCounterparty } from "../services/timeBanking/collusionGuard.js";
import { TRANSACTION_STATUS } from "./constants.js";
import { gramsToKg } from "../utils/units.js";
import { savingsWeight } from "../services/verification/trustPolicy.js";

/**
 * Five challenge templates spanning BOTH modules deliberately - this is the
 * gamification layer proving the Time Bank and Carbon Tracking integration
 * matters day-to-day, not just at the moment a linked transaction completes.
 *
 * Each `compute()` reads real documents for the given week window and
 * returns { count, target }. There is no manually-incremented counter
 * anywhere - progress is always freshly derived from what actually happened,
 * so it can never desync from reality.
 */

const inWeek = (field, start, end) => ({ [field]: { $gte: start, $lt: end } });

export const CHALLENGE_TEMPLATES = [
  {
    id: "exchange_two",
    icon: "🤝",
    title: "Complete 2 service exchanges",
    description: "Provide or receive two services in your circle this week.",
    target: 2,
    pointsReward: 30,
    category: "time_bank",
    compute: async (userId, groupId, start, end) => {
      const count = await Transaction.countDocuments({
        group: groupId,
        status: TRANSACTION_STATUS.COMPLETED,
        $or: [{ provider: userId }, { receiver: userId }],
        ...inWeek("completedAt", start, end),
      });
      return count;
    },
  },
  {
    id: "linked_exchange",
    icon: "🔗",
    title: "Complete a carbon-linked exchange",
    description: "Finish a ride-share, shared errand, repair, or remote-help service — these automatically log a carbon saving too.",
    target: 1,
    pointsReward: 25,
    category: "integration",
    compute: async (userId, groupId, start, end) => {
      const count = await Transaction.countDocuments({
        group: groupId,
        status: TRANSACTION_STATUS.COMPLETED,
        linkedCarbonActivity: { $ne: null },
        $or: [{ provider: userId }, { receiver: userId }],
        ...inWeek("completedAt", start, end),
      });
      return count;
    },
  },
  {
    id: "log_five",
    icon: "🧮",
    title: "Log 5 carbon activities",
    description: "Use the Carbon Calculator five times this week, any domain.",
    target: 5,
    pointsReward: 20,
    category: "carbon",
    compute: async (userId, groupId, start, end) => {
      const count = await CarbonActivity.countDocuments({
        user: userId,
        isReversal: false,
        reversedBy: null, // undone entries don't count
        ...inWeek("occurredAt", start, end),
      });
      return count;
    },
  },
  {
    id: "new_connection",
    icon: "🌱",
    title: "Exchange with someone new",
    description: "Complete your first service exchange with a circle member you haven't worked with before.",
    target: 1,
    pointsReward: 35,
    category: "time_bank",
    compute: async (userId, groupId, start, end) => {
      const txns = await Transaction.find({
        group: groupId,
        status: TRANSACTION_STATUS.COMPLETED,
        $or: [{ provider: userId }, { receiver: userId }],
        ...inWeek("completedAt", start, end),
      }).select("provider receiver").lean();

      for (const t of txns) {
        const other = String(t.provider) === String(userId) ? t.receiver : t.provider;
        // isNewCounterparty checks history BEFORE this transaction only if we
        // exclude it - approximate by checking prior completed count = 1
        // (i.e. this transaction was their first together).
        const priorCount = await Transaction.countDocuments({
          status: TRANSACTION_STATUS.COMPLETED,
          $or: [
            { provider: userId, receiver: other },
            { provider: other, receiver: userId },
          ],
        });
        if (priorCount === 1) return 1; // this week's transaction WAS the first
      }
      return 0;
    },
  },
  {
    id: "save_five_kg",
    icon: "🌍",
    title: "Save 5 kg CO₂e",
    description: "Reach 5 kg of avoided emissions this week, from any combination of logged activities.",
    target: 5,
    pointsReward: 30,
    category: "carbon",
    compute: async (userId, groupId, start, end) => {
      // Evidence-weighted, like points: verified counts in full, self-reported
      // at half, flagged not at all (QA 29 Nov: a typed 30 km walk used to
      // complete it on its own).
      const rows = await CarbonActivity.find({ user: userId, isReversal: false, reversedBy: null, occurredAt: { $gte: start, $lt: end } })
        .select("savedGrams verificationStatus").lean();
      return gramsToKg(rows.reduce((sum, r) => sum + (r.savedGrams || 0) * savingsWeight(r.verificationStatus), 0));
    },
  },
];

export const getTemplate = (id) => CHALLENGE_TEMPLATES.find((t) => t.id === id);

/**
 * Deterministically picks 3 of the 5 templates for a given ISO week key, so
 * every member of a group sees the SAME challenges, and the set rotates
 * predictably week to week without needing a cron job to generate anything.
 */
export const pickWeeklyTemplates = (weekKey, count = 3) => {
  let hash = 0;
  for (let i = 0; i < weekKey.length; i++) hash = (hash * 31 + weekKey.charCodeAt(i)) >>> 0;

  const pool = [...CHALLENGE_TEMPLATES];
  const picked = [];
  for (let i = 0; i < count && pool.length; i++) {
    const idx = (hash + i * 7) % pool.length;
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
};
