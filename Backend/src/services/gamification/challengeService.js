import ChallengeCompletion from "../../models/ChallengeCompletion.js";
import { CHALLENGE_TEMPLATES, pickWeeklyTemplates } from "../../config/challengeTemplates.js";
import { award } from "./pointsService.js";
import { istWeekKey, istWeekRange } from "../../utils/ist.js";
import { activeGroupId } from "../../utils/activeGroup.js";
import { withKeyLock } from "../../utils/keyedLock.js";

/** ISO-8601 week key of the IST week, e.g. "2026-W48" (weeks run Monday 00:00 IST). */
export const getWeekKey = (date = new Date()) => istWeekKey(date);

/** Monday 00:00 IST through the following Monday 00:00 IST. */
export const getWeekRange = (date = new Date()) => istWeekRange(date);

/**
 * Returns this week's challenges for the user, each with LIVE-computed
 * progress, and awards points exactly once per challenge per week the first
 * time it's detected complete. Safe to call as often as the UI wants
 * (idempotent) - the unique index on ChallengeCompletion is what prevents a
 * double-award if this races, not application-level locking.
 */
export const getWeeklyChallenges = async (user) => {
  const groupId = activeGroupId(user);
  const weekKey = getWeekKey();
  const { start, end } = getWeekRange();
  const templates = pickWeeklyTemplates(weekKey);

  if (!groupId) {
    return templates.map((t) => ({
      id: t.id, icon: t.icon, title: t.title, description: t.description,
      progress: 0, target: t.target, pointsReward: t.pointsReward,
      category: t.category, isComplete: false, alreadyAwarded: false,
    }));
  }

  const results = [];
  for (const template of templates) {
    const rawProgress = await template.compute(user._id, groupId, start, end);
    const progress = Math.min(rawProgress, template.target);
    const isComplete = rawProgress >= template.target;

    let alreadyAwarded = false;
    const existing = await ChallengeCompletion.findOne({
      user: user._id, weekKey, templateId: template.id,
    });
    alreadyAwarded = Boolean(existing);

    if (isComplete && !alreadyAwarded) {
      try {
        await ChallengeCompletion.create({
          user: user._id, group: groupId, weekKey,
          templateId: template.id, pointsAwarded: template.pointsReward,
        });
        await withKeyLock(`points:${user._id}`, () => award({
          userId: user._id, groupId,
          points: template.pointsReward,
          reason: `Weekly challenge: ${template.title}`,
          refType: "system",
        }));
        alreadyAwarded = true;
      } catch (err) {
        // Unique-index collision = another concurrent request already
        // awarded it a moment earlier. Not an error, just a race we lost
        // harmlessly - the challenge is still marked complete either way.
        if (err.code !== 11000) throw err;
        alreadyAwarded = true;
      }
    }

    // Completed earlier this week, but the entries behind it were undone since:
    // take the reward back (and it can be earned again honestly).
    if (!isComplete && alreadyAwarded && existing) {
      const removed = await ChallengeCompletion.deleteOne({ _id: existing._id });
      if (removed.deletedCount) {
        await withKeyLock(`points:${user._id}`, () => award({
          userId: user._id, groupId,
          points: -(existing.pointsAwarded || template.pointsReward),
          reason: `Weekly challenge no longer complete (entries undone): ${template.title}`,
          refType: "system",
        }));
      }
      alreadyAwarded = false;
    }

    results.push({
      id: template.id,
      icon: template.icon,
      title: template.title,
      description: template.description,
      progress: Number(progress.toFixed(2)),
      target: template.target,
      pointsReward: template.pointsReward,
      category: template.category,
      isComplete,
      alreadyAwarded,
    });
  }

  return results;
};

export const weekMeta = () => {
  const { start, end } = getWeekRange();
  const msLeft = end.getTime() - Date.now();
  const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
  return { weekKey: getWeekKey(), startsAt: start, endsAt: end, daysLeft };
};

export { CHALLENGE_TEMPLATES };
