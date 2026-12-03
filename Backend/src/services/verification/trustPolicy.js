/**
 * TRUST POLICY - the rules that make cheating pointless.
 *
 * Design principle: we do not try to stop friends from agreeing to swap
 * credits (credits are zero-sum: every credit earned is a credit someone else
 * spent). Instead, everything that has VALUE beyond the friendship -
 * leaderboard rank, badges, "verified" carbon savings - requires evidence
 * that the service really happened. A fake exchange earns nothing worth having.
 *
 * Evidence ladder (weakest -> strongest):
 *   none          both pressed "confirm"                       (self-reported)
 *   qr            start + end QR scanned, duration measured     (remote services)
 *   qr_colocated  QR scans + both phones within ~150 m          (in-person services)
 *   qr_gps        QR scans + co-located + GPS trip trace         (ride shares / errands)
 */

export const IN_PERSON = new Set([
  "tutoring_in_person",
  "home_repair",
  "ride_share",
  "shared_errand",
  "general_assistance",
]);
export const REMOTE = new Set(["tutoring_remote", "digital_help"]);
export const TRIP = new Set(["ride_share", "shared_errand"]);

export const SELF_REPORT_MIN_ACCOUNT_DAYS = 14;
export const GRACE_MINUTES = 10; // setup/handover time not captured between scans
export const UNVERIFIED_SAVINGS_POINTS_PER_DAY = 20;

const QUARTER = 0.25;
const roundUpToQuarter = (h) => Math.ceil(h / QUARTER) * QUARTER;

/** The strongest evidence level this transaction has reached. */
export const proofLevel = (txn) => {
  const p = txn?.proof || {};
  if (!p.checkIn?.at || !p.checkOut?.at) return "none";
  const together = p.checkIn?.colocated === true && p.checkOut?.colocated !== false;
  if (TRIP.has(txn.category) && together && p.trace?.verdict === "verified") return "qr_gps";
  if (together) return "qr_colocated";
  return "qr";
};

/** What level a category needs before its exchange is called "verified". */
export const requiredLevel = (category) => {
  if (TRIP.has(category)) return "qr_colocated"; // GPS trace upgrades the carbon figure, not the credits
  if (IN_PERSON.has(category)) return "qr_colocated";
  return "qr";
};

const RANK = { none: 0, qr: 1, qr_colocated: 2, qr_gps: 3 };
export const meetsRequirement = (txn) => RANK[proofLevel(txn)] >= RANK[requiredLevel(txn.category)];

/**
 * Credits are paid for the LOWER of the agreed hours and the measured time
 * between the two scans (+ a small grace), rounded up to 15 minutes.
 * Without scans we fall back to the agreed hours.
 */
export const billableHours = (txn) => {
  const agreed = Number(txn.hours);
  const measured = txn?.proof?.measuredMinutes;
  if (!measured && measured !== 0) return agreed;
  const measuredHours = roundUpToQuarter(Math.max(15, measured + GRACE_MINUTES) / 60);
  return Math.max(QUARTER, Math.min(agreed, measuredHours));
};

/**
 * Sybil / farming guard: a brand-new account (that could be a throwaway
 * created only to donate its welcome credits) may NOT complete exchanges on
 * self-report alone. It has to prove one exchange with a QR scan first.
 */
export const canSelfReport = (user, now = Date.now()) => {
  if (!user) return false;
  if ((user.verifiedExchanges || 0) >= 1) return true;
  const created = user.createdAt ? new Date(user.createdAt).getTime() : now;
  return now - created >= SELF_REPORT_MIN_ACCOUNT_DAYS * 86400000;
};

/** Points weight for carbon savings by evidence quality. */
export const savingsWeight = (verificationStatus) => {
  if (verificationStatus === "verified") return 1;
  if (verificationStatus === "flagged") return 0;
  return 0.5;
};

/**
 * "Swap" detection: A provides X hours to B, then B provides ~X hours back to
 * A within 72 h. Legitimate reciprocity exists, but a mirror-image swap is the
 * classic way to farm points with zero real service - it earns no points.
 */
export const isMirrorSwap = (txn, priorTxns) =>
  priorTxns.some(
    (p) =>
      String(p.provider) === String(txn.receiver) &&
      String(p.receiver) === String(txn.provider) &&
      Math.abs(Number(p.hours) - Number(txn.hours)) <= 0.25 &&
      Math.abs(new Date(p.completedAt || p.updatedAt) - new Date()) <= 72 * 3600000
  );

export const LEVEL_LABEL = {
  none: "Self-reported",
  qr: "QR verified",
  qr_colocated: "QR + location verified",
  qr_gps: "QR + GPS trip verified",
};
