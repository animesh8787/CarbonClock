import { allBoards } from "../services/gamification/leaderboardService.js";
import { BADGE_TIERS, badgeForPoints } from "../services/gamification/pointsService.js";
import PointsLedger from "../models/PointsLedger.js";
import FriendGroup from "../models/FriendGroup.js";
import { asyncHandler, ok, created, badRequest, notFound, forbidden } from "../utils/ApiError.js";
import { generateInviteCode } from "../utils/inviteCode.js";
import { activeGroupId, isMember } from "../utils/activeGroup.js";
import { withKeyLock } from "../utils/keyedLock.js";
import User from "../models/User.js";

/**
 * Circle membership on the user is written with targeted updates, not
 * req.user.save(): a points award can change the same user document (badges)
 * a few ms earlier, and a whole-document save from the stale copy then fails
 * its version check (VersionError on MongoDB, a silent no-op on some
 * compatible servers - the new circle wasn't made active). The in-memory
 * req.user is updated to match for the rest of the request.
 */
const joinUserToCircle = async (user, groupId) => {
  await User.updateOne({ _id: user._id }, { $addToSet: { groups: groupId }, $set: { primaryGroup: groupId } });
  if (!user.groups.some((g) => String(g) === String(groupId))) user.groups.push(groupId);
  user.primaryGroup = groupId;
};

export const leaderboards = asyncHandler(async (req, res) => {
  const groupId = req.query.groupId && isMember(req.user, req.query.groupId) ? req.query.groupId : activeGroupId(req.user);
  if (!groupId) throw badRequest("You are not a member of any group yet");
  ok(res, await allBoards(groupId));
});

export const myPoints = asyncHandler(async (req, res) => {
  const ledger = await PointsLedger.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .limit(50);

  ok(res, {
    points: req.user.points,
    badge: badgeForPoints(req.user.points),
    tiers: BADGE_TIERS,
    earned: req.user.badges,
    ledger,
  });
});

export const myGroup = asyncHandler(async (req, res) => {
  const groupId = activeGroupId(req.user);
  if (!groupId) throw badRequest("You are not a member of any group yet");

  const group = await FriendGroup.findById(groupId).populate(
    "members",
    "firstName lastName points badges" // credit balances are private, even inside a circle
  );
  if (!group) throw notFound("Group not found");

  ok(res, group);
});

export const joinGroup = asyncHandler(async (req, res) => {
  const code = String(req.body.inviteCode || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) throw badRequest("Invite codes are 6 letters/numbers, e.g. K7QM2P");
  const group = await FriendGroup.findOne({ inviteCode: code });
  if (!group) throw notFound("No circle with that invite code - check it with your friend");

  if (group.members.some((m) => String(m) === String(req.user._id))) {
    return ok(res, group, `You're already in "${group.name}"`);
  }

  // Atomic: the 50-member cap holds even if many people join at the same moment
  const r = await FriendGroup.updateOne(
    { _id: group._id, members: { $ne: req.user._id }, "members.49": { $exists: false } },
    { $push: { members: req.user._id } }
  );
  if (!r.modifiedCount) throw badRequest("This circle has reached the 50-member limit");
  const { memberCount } = await FriendGroup.syncStatus(group._id);

  await joinUserToCircle(req.user, group._id); // act in the circle you just joined

  ok(res, { id: group._id, name: group.name, inviteCode: group.inviteCode, memberCount },
    `Joined "${group.name}" - it's now your active circle (${memberCount} members)`);
});

/** Switch which circle you're acting in (posting, leaderboard, challenges). */
export const setPrimaryGroup = asyncHandler(async (req, res) => {
  if (!isMember(req.user, req.params.id)) throw forbidden("You're not in that circle");
  await User.updateOne({ _id: req.user._id }, { $set: { primaryGroup: req.params.id } });
  req.user.primaryGroup = req.params.id;
  ok(res, { primaryGroup: req.params.id }, "Active circle changed");
});

/** Lists every group the user belongs to, so they can switch between circles. */
export const myGroups = asyncHandler(async (req, res) => {
  const groups = await FriendGroup.find({ members: req.user._id })
    .populate("members", "firstName lastName avatarUrl points")
    .sort({ createdAt: 1 });

  ok(res, groups.map((g) => ({
    id: g._id,
    name: g.name,
    description: g.description,
    inviteCode: g.inviteCode,
    status: g.status,
    memberCount: g.members.length,
    isOwner: String(g.owner) === String(req.user._id),
    isActive: String(activeGroupId(req.user)) === String(g._id),
    members: g.members.map((m) => ({
      id: m._id,
      name: `${m.firstName} ${m.lastName}`,
      avatarUrl: m.avatarUrl,
      points: m.points,
    })),
  })));
});

/** Creates a brand-new circle owned by this user, with a unique invite code. */
export const createGroup = asyncHandler(async (req, res) => {
  // one at a time per person, so two quick taps can't slip past the 5-circle cap
  await withKeyLock(`circle-create:${req.user._id}`, () => createGroupLocked(req, res));
});

const createGroupLocked = async (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.replace(/[<>{}$]/g, "").trim() : "";
  const description = typeof req.body.description === "string" ? req.body.description.replace(/[<>{}$]/g, "").trim() : "";
  if (!name) throw badRequest("Give your circle a name");
  if (name.length > 60) throw badRequest("Circle name is too long");
  if (description.length > 300) throw badRequest("Keep the description under 300 characters");

  const existing = await FriendGroup.countDocuments({ owner: req.user._id });
  if (existing >= 5) throw badRequest("You can own at most 5 circles");

  let inviteCode, clash;
  do {
    inviteCode = generateInviteCode();
    clash = await FriendGroup.findOne({ inviteCode });
  } while (clash);

  const group = await FriendGroup.create({
    name,
    description,
    inviteCode,
    owner: req.user._id,
    members: [req.user._id],
  });
  group.refreshStatus();
  await group.save();

  await joinUserToCircle(req.user, group._id); // a new circle becomes the active one

  created(res, {
    id: group._id, name: group.name, inviteCode: group.inviteCode,
    status: group.status, memberCount: 1, isOwner: true,
  }, `"${group.name}" created - share code ${group.inviteCode} to invite friends`);
};

/** Leaves a circle. Owners can't leave their own (they'd orphan it). */
export const leaveGroup = asyncHandler(async (req, res) => {
  const group = await FriendGroup.findById(req.params.id);
  if (!group) throw notFound("Circle not found");
  if (String(group.owner) === String(req.user._id))
    throw forbidden("You own this circle - you can't leave it");
  if (!group.members.some((m) => String(m) === String(req.user._id)))
    throw badRequest("You're not a member of this circle");

  await FriendGroup.updateOne({ _id: group._id }, { $pull: { members: req.user._id } });
  await FriendGroup.syncStatus(group._id);

  const wasActive = String(req.user.primaryGroup) === String(group._id);
  await User.updateOne({ _id: req.user._id }, { $pull: { groups: group._id }, ...(wasActive ? { $unset: { primaryGroup: 1 } } : {}) });
  req.user.groups = req.user.groups.filter((g) => String(g) !== String(group._id));
  if (wasActive) req.user.primaryGroup = undefined;

  ok(res, null, `You have left "${group.name}"`);
});
