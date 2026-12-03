import User from "../../models/User.js";

const MAX_DEVICES = 10;

/** Remembers that this account was used on this device (hash only, max 10). */
export const rememberDevice = async (userId, hash) => {
  if (!hash) return;
  const now = new Date();
  const r = await User.updateOne({ _id: userId, "devices.hash": hash }, { $set: { "devices.$.lastSeen": now } });
  if (!r.matchedCount) {
    await User.updateOne(
      { _id: userId },
      { $push: { devices: { $each: [{ hash, firstSeen: now, lastSeen: now }], $slice: -MAX_DEVICES } } }
    );
  }
};

/** True when two accounts have ever been used on the same phone/browser. */
export const shareADevice = async (a, b) => {
  const [ua, ub] = await Promise.all([
    User.findById(a).select("+devices").lean(),
    User.findById(b).select("+devices").lean(),
  ]);
  const set = new Set((ua?.devices || []).map((d) => d.hash));
  return (ub?.devices || []).some((d) => set.has(d.hash));
};

/**
 * Two different phones never report the very same coordinates to 6 decimal
 * places (~10 cm). Identical fixes mean one location was copied to the other
 * phone (or a mock-location app is feeding both).
 */
export const copiedLocation = (a, b) =>
  Boolean(a && b) &&
  Number(a.lat).toFixed(6) === Number(b.lat).toFixed(6) &&
  Number(a.lng).toFixed(6) === Number(b.lng).toFixed(6);

/** Shortest session that can earn points: anything under this is not a real service. */
export const MIN_POINTS_MINUTES = 10;
