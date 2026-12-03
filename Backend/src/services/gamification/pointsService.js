import PointsLedger from "../../models/PointsLedger.js";
import CarbonActivity from "../../models/CarbonActivity.js";
import User from "../../models/User.js";
import { eventBus, EVENTS } from "../../events/eventBus.js";
import { POINTS } from "../../config/constants.js";
import { shouldCountForLeaderboard, isNewCounterparty } from "../timeBanking/collusionGuard.js";
import { gramsToKg } from "../../utils/units.js";
import { startOfIstDay } from "../../utils/ist.js";
import { savingsWeight, UNVERIFIED_SAVINGS_POINTS_PER_DAY } from "../verification/trustPolicy.js";
import { withKeyLock } from "../../utils/keyedLock.js";

// Logging itself earns a little, but only for the first few entries a day:
// a thousand one-item entries must not buy the top badge.
export const LOGGING_POINT_ENTRIES_PER_DAY = 10;
// Even evidence-backed savings have a daily ceiling (the km/kWh caps already
// bound them; this is the last line of defence).
export const VERIFIED_SAVINGS_POINTS_PER_DAY = 200;

/**
 * Carbon points are weighted by evidence: verified savings count in full,
 * self-reported savings at half weight (and at most N points per day),
 * flagged records earn only the logging point. Typing "500 km by bicycle"
 * therefore cannot buy a leaderboard rank.
 */
export const carbonPointsFor = async ({ userId, savedGrams, verificationStatus }) => {
  const savedKg = Math.max(0, gramsToKg(savedGrams || 0));
  let savingsPoints = Math.round(savedKg * POINTS.PER_KG_CO2_SAVED * savingsWeight(verificationStatus));

  // Today's carbon awards (IST day). Summed in JS so it works on any
  // MongoDB-compatible store.
  const since = startOfIstDay(); // the cap resets at midnight IST, not server (UTC) midnight
  const today = await PointsLedger.find({ user: userId, refType: "carbon", createdAt: { $gte: since } })
    .select("points reason meta").lean();
  const awarded = today.filter((r) => r.points > 0);
  const loggingPoint = awarded.length >= LOGGING_POINT_ENTRIES_PER_DAY ? 0 : POINTS.CARBON_LOGGED;

  if (savingsPoints > 0) {
    const verified = verificationStatus === "verified";
    const cap = verified ? VERIFIED_SAVINGS_POINTS_PER_DAY : UNVERIFIED_SAVINGS_POINTS_PER_DAY;
    const reason = verified ? "Carbon activity logged (verified)" : "Carbon activity logged (self-reported)";
    // savings part of each award = points minus the logging point it carried
    const already = awarded.filter((r) => r.reason === reason)
      .reduce((sum, r) => sum + Math.max(0, r.points - (r.meta?.loggingPoint ?? POINTS.CARBON_LOGGED)), 0);
    savingsPoints = Math.max(0, Math.min(savingsPoints, cap - already));
  }
  return { total: loggingPoint + savingsPoints, loggingPoint };
};

const BADGE_TIERS = [
  { threshold: 0, key: "seedling", label: "Seedling" },
  { threshold: 100, key: "eco_starter", label: "Eco Starter" },
  { threshold: 300, key: "green_warrior", label: "Green Warrior" },
  { threshold: 700, key: "climate_hero", label: "Climate Hero" },
  { threshold: 1500, key: "planet_saver", label: "Planet Saver" },
];

export const badgeForPoints = (points) =>
  [...BADGE_TIERS].reverse().find((b) => points >= b.threshold) || BADGE_TIERS[0];

const TIER_THRESHOLD = Object.fromEntries(BADGE_TIERS.map((b) => [b.key, b.threshold]));

export const award = async ({ userId, groupId, points, reason, refType, refId, counts = true, meta }) => {
  if (!points) return;
  await PointsLedger.create({
    user: userId,
    group: groupId,
    points,
    reason,
    refType,
    refId,
    countsForLeaderboard: counts,
    ...(meta ? { meta } : {}),
  });
  await User.updateOne({ _id: userId }, { $inc: { points } });

  const user = await User.findById(userId).select("points badges");
  if (user) {
    const badge = badgeForPoints(user.points);
    // Points-tier badges follow the balance both ways: a badge earned with
    // points that were later clawed back (undo) is taken back too.
    const kept = user.badges.filter((k) => !(k in TIER_THRESHOLD) || TIER_THRESHOLD[k] <= user.points);
    if (!kept.includes(badge.key)) kept.push(badge.key);
    if (kept.length !== user.badges.length || kept.some((k, i) => k !== user.badges[i])) {
      user.badges = kept;
      await user.save();
    }
  }
};

/** Registers all gamification listeners. Called once at startup. */
export const registerGamificationListeners = () => {
  eventBus.on(EVENTS.TRANSACTION_COMPLETED, async (payload) => {
    try {
      const { providerId, receiverId, groupId, transactionId, pointsEligible = true } = payload;

      // Trust policy: an exchange without the evidence its category needs
      // (or a mirror swap) moves credits but earns no points at all.
      if (!pointsEligible) return;

      // Collusion guard: farming pairs still transact, but stop scoring.
      const providerCounts = await shouldCountForLeaderboard(providerId, receiverId);
      const receiverCounts = await shouldCountForLeaderboard(receiverId, providerId);

      await withKeyLock(`points:${providerId}`, () => award({
        userId: providerId,
        groupId,
        points: POINTS.SERVICE_COMPLETED,
        reason: "Service provided",
        refType: "transaction",
        refId: transactionId,
        counts: providerCounts,
      }));

      await withKeyLock(`points:${receiverId}`, () => award({
        userId: receiverId,
        groupId,
        points: Math.round(POINTS.SERVICE_COMPLETED / 2),
        reason: "Service received",
        refType: "transaction",
        refId: transactionId,
        counts: receiverCounts,
      }));

      // Diversity bonus - rewards breadth of counterparties, not volume
      if (await isNewCounterparty(providerId, receiverId, transactionId)) {
        await withKeyLock(`points:${providerId}`, () => award({
          userId: providerId,
          groupId,
          points: POINTS.NEW_COUNTERPARTY_BONUS,
          reason: "First exchange with a new group member",
          refType: "transaction",
          refId: transactionId,
        }));
      }
    } catch (err) {
      console.error("[gamification] transaction listener failed:", err.message);
    }
  });

  eventBus.on(EVENTS.CARBON_LOGGED, async ({ userId, activityId, savedGrams, verificationStatus, noPoints }) => {
    if (noPoints) return; // e.g. the carbon side of a flagged Time Bank exchange
    try {
      // One award at a time per person, so parallel logs can't all slip
      // under today's caps.
      await withKeyLock(`points:${userId}`, async () => {
        // undone before this award ran: nothing to give (and nothing to claw back)
        const act = await CarbonActivity.findById(activityId).select("reversedBy").lean();
        if (act?.reversedBy) return;
        const { total, loggingPoint } = await carbonPointsFor({ userId, savedGrams, verificationStatus });
        await award({
          userId,
          points: total,
          reason:
            verificationStatus === "verified"
              ? "Carbon activity logged (verified)"
              : "Carbon activity logged (self-reported)",
          refType: "carbon",
          refId: activityId,
          meta: { loggingPoint },
        });
      });
    } catch (err) {
      console.error("[gamification] carbon listener failed:", err.message);
    }
  });

  // Clawback when a carbon record is reversed - keeps points honest
  eventBus.on(EVENTS.CARBON_REVERSED, async ({ userId, activityId, savedGrams }) => {
    try {
      // Claw back exactly what was awarded (weights/caps may have reduced it).
      // An entry that earned nothing (over the daily cap, flagged) costs nothing
      // to undo - QA 29 Nov: it used to cost 5 points.
      await withKeyLock(`points:${userId}`, async () => {
      const original = await PointsLedger.findOne({ user: userId, refType: "carbon", refId: activityId, points: { $gt: 0 } });
      const clawed = await PointsLedger.exists({ user: userId, refType: "carbon", refId: activityId, points: { $lt: 0 } });
      if (!original || clawed) return;
      const points = -original.points;
      await award({
        userId,
        points,
        reason: "Carbon activity reversed - points clawed back",
        refType: "carbon",
        refId: activityId,
      });
      });
    } catch (err) {
      console.error("[gamification] reversal listener failed:", err.message);
    }
  });

  console.log("Gamification listeners registered");
};

export { BADGE_TIERS };
