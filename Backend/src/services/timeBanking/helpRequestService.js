import HelpRequest, { HELP_STATUS } from "../../models/HelpRequest.js";
import Transaction from "../../models/Transaction.js";
import User from "../../models/User.js";
import { CREDITS_PER_HOUR, SERVICE_CATEGORY_KEYS, TRANSACTION_STATUS as S } from "../../config/constants.js";
import { badRequest, conflict, forbidden, notFound } from "../../utils/ApiError.js";
import { hoursToCredits, strictNumber } from "../../utils/units.js";
import { withKeyLock } from "../../utils/keyedLock.js";
import { checkPairVelocity, checkDailyHours } from "./collusionGuard.js";
import { acceptRequest } from "./transactionService.js";
import { reliabilityOf } from "../../utils/reputation.js";

/**
 * ASK FOR HELP (need-first posts), from the team's design board:
 *   post a task + deadline -> visible to your circle -> friends tap "I can help"
 *   -> the FIRST one gets it -> it runs as a normal exchange (escrow, QR, GPS,
 *   measured billing) -> deadline prompt -> confirm / extend / cancel.
 *
 * Board edge cases handled here:
 *  1. Many friends accept at once  -> atomic claim: exactly one wins, others are told it's taken.
 *  2. Helper drops out             -> cancelling with a reason reopens the post for others
 *                                      (and counts against the helper's reliability).
 *  3. Nobody accepts               -> optional "friends of friends" audience, with a trust
 *                                      gate (helper needs 1 verified exchange) and QR-only completion.
 *  -  Deadline passes untaken      -> the post expires by itself.
 */
const MAX_OPEN_POSTS = 3;
const MIN_LEAD_MS = 30 * 60 * 1000; // deadline at least 30 min ahead
const MAX_LEAD_MS = 30 * 86400000; // and at most 30 days ahead
const ACTIVE_TXN = [S.REQUESTED, S.ACCEPTED, S.IN_PROGRESS, S.EXECUTED];

const clean = (v, max) => (typeof v === "string" ? v.replace(/[<>{}$]/g, "").trim().slice(0, max) : "");

/** Groups that the members of my circles belong to (second degree). */
const extendedGroupIds = async (me) => {
  const myGroups = (me.groups || []).map(String);
  if (!myGroups.length) return [];
  const friends = await User.find({ groups: { $in: me.groups } }).select("_id").lean();
  const theirGroups = await User.find({ _id: { $in: friends.map((f) => f._id) } }).distinct("groups");
  return theirGroups.map(String).filter((g) => !myGroups.includes(g));
};

/** Expired posts are closed lazily whenever the board is read (no extra job). */
const expireOld = () =>
  HelpRequest.updateMany({ status: HELP_STATUS.OPEN, deadline: { $lte: new Date() } }, { $set: { status: HELP_STATUS.EXPIRED } });

export const createHelpRequest = async ({ user, body }) => {
  const title = clean(body.title, 80);
  const description = clean(body.description, 400);
  if (title.length < 3) throw badRequest("Say what you need help with (at least 3 characters)");
  if (!SERVICE_CATEGORY_KEYS.includes(body.category)) throw badRequest("Pick a category");
  const hours = strictNumber(body.hours ?? 1);
  if (!(hours >= 0.25 && hours <= 8)) throw badRequest("Hours must be between 0.25 and 8");
  const deadline = new Date(body.deadline);
  if (Number.isNaN(deadline.getTime())) throw badRequest("Pick a deadline");
  const lead = deadline.getTime() - Date.now();
  if (lead < MIN_LEAD_MS) throw badRequest("The deadline must be at least 30 minutes from now");
  if (lead > MAX_LEAD_MS) throw badRequest("The deadline can be at most 30 days away");
  const audience = body.audience === "extended" ? "extended" : "circle";

  const me = await User.findById(user._id).select("groups primaryGroup credits");
  const groupId = body.groupId || me.primaryGroup || me.groups?.[0];
  if (!groupId || !(me.groups || []).some((g) => String(g) === String(groupId)))
    throw forbidden("Post to a circle you're a member of");

  const credits = hoursToCredits(hours, CREDITS_PER_HOUR);
  if (me.credits < credits) throw conflict(`This needs ${credits} credits and you have ${me.credits}`);
  const open = await HelpRequest.countDocuments({ owner: user._id, status: HELP_STATUS.OPEN, deadline: { $gt: new Date() } });
  if (open >= MAX_OPEN_POSTS) throw conflict(`You already have ${open} open requests for help - close one first`);

  return HelpRequest.create({ owner: user._id, group: groupId, audience, title, description, category: body.category, hours, deadline });
};

const view = (p, me) => ({
  id: p._id, title: p.title, description: p.description, category: p.category, hours: p.hours,
  credits: hoursToCredits(p.hours, CREDITS_PER_HOUR), deadline: p.deadline, status: p.status, audience: p.audience,
  isMine: String(p.owner?._id || p.owner) === String(me._id),
  owner: p.owner?.firstName ? { id: p.owner._id, name: `${p.owner.firstName} ${(p.owner.lastName || "").charAt(0)}`.trim() } : undefined,
  takenBy: p.takenBy?.firstName ? { id: p.takenBy._id, name: `${p.takenBy.firstName} ${(p.takenBy.lastName || "").charAt(0)}`.trim(), reliability: reliabilityOf(p.takenBy) } : undefined,
  transaction: p.transaction || undefined, reopenedCount: p.reopenedCount, createdAt: p.createdAt,
});

/** Open posts I can help with (my circles, plus "extended" posts from friends' circles), and my own posts. */
export const listHelpRequests = async ({ user }) => {
  await expireOld();
  const me = await User.findById(user._id).select("groups");
  const ext = await extendedGroupIds(me);
  const now = new Date();
  const [forMe, mine] = await Promise.all([
    HelpRequest.find({
      owner: { $ne: user._id }, status: HELP_STATUS.OPEN, deadline: { $gt: now },
      $or: [{ group: { $in: me.groups || [] } }, { audience: "extended", group: { $in: ext } }],
    }).populate("owner", "firstName lastName").sort({ deadline: 1 }).limit(50).lean(),
    HelpRequest.find({ owner: user._id }).populate("takenBy", "firstName lastName servicesProvided dropouts")
      .sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const inMyCircle = new Set((me.groups || []).map(String));
  return {
    open: forMe.map((p) => ({ ...view(p, me), fromExtended: !inMyCircle.has(String(p.group)) })),
    mine: mine.map((p) => view(p, me)),
  };
};

/**
 * "I can help": the first person to tap wins. The claim is one conditional
 * update (status OPEN -> TAKEN), serialised per post in this process too, so
 * five simultaneous taps produce exactly one helper.
 */
export const acceptHelpRequest = async ({ user, id }) =>
  withKeyLock(`help:${id}`, async () => {
    const post = await HelpRequest.findById(id);
    if (!post) throw notFound("That request for help no longer exists");
    if (String(post.owner) === String(user._id)) throw badRequest("You can't take your own request");
    if (post.status !== HELP_STATUS.OPEN || post.deadline <= new Date())
      throw conflict(post.status === HELP_STATUS.TAKEN ? "Someone else already took this one - thanks for offering!" : "This request is no longer open");

    const me = await User.findById(user._id).select("groups verifiedExchanges isVerified");
    const sameCircle = (me.groups || []).some((g) => String(g) === String(post.group));
    if (!sameCircle) {
      if (post.audience !== "extended") throw forbidden("This request is only for its own circle");
      const ext = await extendedGroupIds(me);
      if (!ext.includes(String(post.group))) throw forbidden("This request isn't shared with your circles");
      // Trust gate for friends of friends: proven once before, QR-only completion
      if (!((me.verifiedExchanges || 0) >= 1)) throw forbidden("Helping outside your circle unlocks after your first QR-verified exchange");
    }

    // Same limits as any exchange
    const credits = hoursToCredits(post.hours, CREDITS_PER_HOUR);
    const open = await Transaction.countDocuments({ receiver: post.owner, status: { $in: ACTIVE_TXN } });
    if (open >= 5) throw conflict("The person asking already has 5 open exchanges - try again later");
    await checkPairVelocity(post.owner, user._id);
    await checkDailyHours(user._id, post.hours);

    // The atomic claim
    const claimed = await HelpRequest.findOneAndUpdate(
      { _id: post._id, status: HELP_STATUS.OPEN, deadline: { $gt: new Date() } },
      { $set: { status: HELP_STATUS.TAKEN, takenBy: user._id, takenAt: new Date() } },
      { new: true }
    );
    if (!claimed) throw conflict("Someone else already took this one - thanks for offering!");

    // Becomes a normal exchange: provider = helper, receiver = the person who asked
    let txn;
    try {
      txn = await Transaction.create({
        helpRequest: post._id, title: post.title, group: post.group,
        provider: user._id, receiver: post.owner, category: post.category,
        hours: post.hours, credits, status: S.REQUESTED, scheduledFor: post.deadline,
        requireProof: !sameCircle,
      });
      const accepted = await acceptRequest({ user, txnId: txn._id }); // reserves the asker's credits (escrow)
      claimed.transaction = accepted._id;
      await claimed.save();
      return { request: claimed, transaction: accepted };
    } catch (err) {
      // Nothing half-done: undo the claim and the draft exchange, reopen the post
      if (txn) await Transaction.deleteOne({ _id: txn._id, status: S.REQUESTED }).catch(() => {});
      await HelpRequest.updateOne({ _id: post._id, takenBy: user._id }, { $set: { status: HELP_STATUS.OPEN }, $unset: { takenBy: 1, takenAt: 1, transaction: 1 } }).catch(() => {});
      if (err.statusCode === 409 && /enough credits/i.test(err.message))
        throw conflict("The person asking doesn't have enough credits free right now - the request stays open");
      throw err;
    }
  });

export const cancelHelpRequest = async ({ user, id, reason }) => {
  const post = await HelpRequest.findById(id);
  if (!post) throw notFound("Request not found");
  if (String(post.owner) !== String(user._id)) throw forbidden("Only the person who asked can close this request");
  if (post.status !== HELP_STATUS.OPEN) throw badRequest("Only an open request can be closed here - an exchange in progress is cancelled from My exchanges");
  post.status = HELP_STATUS.CANCELLED;
  post.cancelReason = clean(reason, 300) || undefined;
  await post.save();
  return post;
};

/**
 * After the exchange behind a help post is cancelled: if the HELPER dropped
 * out and the deadline is still ahead, the post goes back on the board;
 * otherwise (the asker cancelled, or the deadline passed) it is closed, so a
 * post can never stay stuck as "taken".
 */
export const afterHelpExchangeCancelled = async (txn, { byHelper }) => {
  if (!txn.helpRequest) return;
  if (byHelper) await reopenAfterDropout(txn);
  await HelpRequest.updateOne(
    { _id: txn.helpRequest, status: HELP_STATUS.TAKEN },
    { $set: { status: byHelper ? HELP_STATUS.EXPIRED : HELP_STATUS.CANCELLED, cancelReason: byHelper ? "The helper dropped out after the deadline" : "Cancelled from My exchanges" } }
  );
};

/** Called when a helper drops out before starting: the post goes back on the board. */
export const reopenAfterDropout = async (txn) => {
  if (!txn.helpRequest) return;
  await HelpRequest.updateOne(
    { _id: txn.helpRequest, status: HELP_STATUS.TAKEN, deadline: { $gt: new Date() } },
    { $set: { status: HELP_STATUS.OPEN }, $unset: { takenBy: 1, takenAt: 1, transaction: 1 }, $inc: { reopenedCount: 1 } }
  );
};
