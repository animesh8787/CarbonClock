import Transaction from "../../models/Transaction.js";
import CarbonActivity from "../../models/CarbonActivity.js";
import ServiceListing from "../../models/ServiceListing.js";
import User from "../../models/User.js";
import AdminAction from "../../models/AdminAction.js";
import { withTransaction } from "../../config/db.js";
import { transfer, hold, release, settle } from "./creditLedgerService.js";
import { getLinkage } from "../integration/carbonLinkageRegistry.js";
import { createActivity } from "../carbonTracking/carbonCalculationEngine.js";
import { checkPairVelocity, checkDailyHours } from "./collusionGuard.js";
import { eventBus, EVENTS } from "../../events/eventBus.js";
import {
  CREDITS_PER_HOUR,
  CONFIRMATION_TIMEOUT_HOURS,
  MAX_CREDIT_BALANCE,
  TRANSACTION_STATUS as S,
} from "../../config/constants.js";
import { badRequest, notFound, forbidden, conflict } from "../../utils/ApiError.js";
import { withKeyLock } from "../../utils/keyedLock.js";
import { ONLINE_CATEGORIES, meetingUrlFor } from "../../integrations/meeting.js";
import { strictNumber, hoursToCredits } from "../../utils/units.js";
import { currentCode, verifyCode, qrPayload } from "../verification/proofCodes.js";
import { analyseTrace, colocated, sanitiseLocation } from "../verification/geoVerify.js";
import { rememberDevice, shareADevice, copiedLocation, MIN_POINTS_MINUTES } from "../verification/deviceTrust.js";
import {
  proofLevel,
  meetsRequirement,
  billableHours,
  canSelfReport,
  isMirrorSwap,
  TRIP,
  LEVEL_LABEL,
  SELF_REPORT_MIN_ACCOUNT_DAYS,
} from "../verification/trustPolicy.js";

const ISSUE_MAX_AGE_MS = 5 * 60 * 1000;
const MAX_OPEN_REQUESTS = 5;
// A real settlement takes seconds: an older claim was left behind by a server that died.
const SETTLE_CLAIM_TTL_MS = 5 * 60 * 1000;
export const noLiveClaim = () => ({ $or: [{ settlingAt: null }, { settlingAt: { $lt: new Date(Date.now() - SETTLE_CLAIM_TTL_MS) } }] });

/** Atomically takes the exchange for one money-moving action; false if someone else holds it. */
const claimExchange = async (id, filter) => {
  const r = await Transaction.updateOne({ _id: id, ...filter, ...noLiveClaim() }, { $set: { settlingAt: new Date() } });
  return Boolean(r.modifiedCount);
};
const unclaim = (id) => Transaction.updateOne({ _id: id, status: { $ne: S.COMPLETED } }, { $unset: { settlingAt: 1 } }).catch(() => {});

/**
 * Sybil guard: exchanges with no QR proof are only allowed between accounts
 * that have already proven one exchange (or are old enough). Checked as soon
 * as someone tries the no-QR path, so the user learns it immediately.
 */
const assertSelfReportAllowed = async (txn) => {
  if (proofLevel(txn) !== "none") return;
  if (txn.requireProof)
    throw badRequest("This help was taken from outside your circle, so it can only be completed with the QR check-in: the helper shows the QR at the start and end, you scan it.");
  const [p, r] = await Promise.all([
    User.findById(txn.provider).select("createdAt verifiedExchanges"),
    User.findById(txn.receiver).select("createdAt verifiedExchanges"),
  ]);
  if (canSelfReport(p) && canSelfReport(r)) return;
  throw badRequest(
    "New accounts must verify their first exchange with the QR check-in: the provider shows a QR at the start and end, the receiver scans it. " +
      `After one verified exchange (or once both accounts are ${SELF_REPORT_MIN_ACCOUNT_DAYS} days old) quick confirmation unlocks.`
  );
};
const isParty = (txn, user) =>
  [String(txn.provider), String(txn.receiver)].includes(String(user._id));

/** Step 1: a receiver requests a service from a listing. */
export const requestService = async ({ user, listingId, hours, scheduledFor, tripData }) => {
  const listing = await ServiceListing.findById(listingId).populate("provider", "_id");
  if (!listing || !listing.isActive) throw notFound("Service listing not found");
  if (String(listing.provider._id) === String(user._id))
    throw badRequest("You cannot request your own service");
  // Time banking is circle-only: you can't request from a circle you aren't in
  // (a listing id alone must not be enough to reach a stranger's circle).
  const me = await User.findById(user._id).select("groups");
  if (!(me?.groups || []).some((g) => String(g) === String(listing.group)))
    throw forbidden("This service is offered in a circle you're not part of - join it with an invite code first");

  // Hours are optional (the listing's own estimate is used), but if they are
  // sent they must be a real number - "abc" or 0 is a mistake, not a default.
  const h = hours === undefined || hours === null || hours === "" ? listing.estimatedHours : strictNumber(hours);
  if (!Number.isFinite(h)) throw badRequest("Hours must be a number, e.g. 1 or 1.5");
  if (!(h <= 8)) throw badRequest("Maximum service duration is 8 hours per exchange");
  if (h < 0.25) throw badRequest("Minimum service duration is 15 minutes");

  const credits = hoursToCredits(h, CREDITS_PER_HOUR);

  // Balance is checked here for a fast, friendly error. The authoritative
  // check is the atomic debit at completion time.
  const receiver = await User.findById(user._id).select("credits");
  if (receiver.credits < credits)
    throw conflict(
      `You need ${credits} credits for this service but only have ${receiver.credits}.`
    );

  // Anti-spam: at most 5 open requests at a time (each one can reserve credits)
  const open = await Transaction.countDocuments({
    receiver: user._id,
    status: { $in: [S.REQUESTED, S.ACCEPTED, S.IN_PROGRESS, S.EXECUTED] },
  });
  if (open >= MAX_OPEN_REQUESTS)
    throw conflict(`You already have ${open} open exchanges - finish or cancel one before requesting another`);
  const dupe = await Transaction.findOne({
    receiver: user._id, listing: listing._id, status: { $in: [S.REQUESTED, S.ACCEPTED, S.IN_PROGRESS] },
  });
  if (dupe) throw conflict("You already have an open request for this service");

  await checkPairVelocity(user._id, listing.provider._id);
  await checkDailyHours(listing.provider._id, h);

  const txn = await Transaction.create({
    listing: listing._id,
    group: listing.group,
    provider: listing.provider._id,
    receiver: user._id,
    category: listing.category,
    hours: h,
    credits,
    status: S.REQUESTED,
    scheduledFor: scheduledFor || null,
    // a trip distance only means something for a trip; remote help uses the
    // standard avoided-commute estimate, so a typed km is ignored there
    tripData: TRIP.has(listing.category) && tripData ? { distanceMetres: tripData.distanceMetres, participants: 2 } : undefined,
  });

  return txn;
};

/**
 * Everything the provider already has, has reserved elsewhere, or is due to earn
 * must leave room under the cap - otherwise this exchange could never be paid.
 */
const assertRoomToEarn = async (providerId, amount) => {
  const [p, due] = await Promise.all([
    User.findById(providerId).select("credits heldCredits"),
    Transaction.find({ provider: providerId, "escrow.state": "held" }).select("escrow.amount").lean(),
  ]);
  const total = (p?.credits || 0) + (p?.heldCredits || 0) + due.reduce((s, t) => s + (t.escrow?.amount || 0), 0);
  if (total + amount > MAX_CREDIT_BALANCE)
    throw conflict(`Accepting this could take you past the maximum balance of ${MAX_CREDIT_BALANCE} credits (counting what you already hold and are due to earn) - spend some first`);
};

/** Step 2: provider accepts. One accept at a time per provider, so two can't both fit the same room. */
export const acceptRequest = (args) => withKeyLock(`earn:${args.user._id}`, () => acceptUnlocked(args));

const acceptUnlocked = async ({ user, txnId }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (String(txn.provider) !== String(user._id))
    throw forbidden("Only the provider can accept this request");
  if (txn.status !== S.REQUESTED)
    throw badRequest(`Cannot accept a transaction in status ${txn.status}`);
  await assertRoomToEarn(txn.provider, txn.credits);

  // ESCROW: reserve the receiver's credits now. If they've spent them
  // elsewhere since requesting, the accept fails cleanly - nobody works for free.
  try {
    await withTransaction(async (session) => {
      await hold({ userId: txn.receiver, amount: txn.credits, txn: txn._id, counterparty: txn.provider, session });
      txn.status = S.ACCEPTED;
      txn.escrow = { state: "held", amount: txn.credits };
      if (ONLINE_CATEGORIES.has(txn.category) && !txn.meetingUrl) txn.meetingUrl = meetingUrlFor(txn._id);
      await txn.save(session ? { session } : {});
    });
  } catch (err) {
    if (err.statusCode === 409 && /Not enough credits/.test(err.message))
      throw conflict("The requester no longer has enough credits for this exchange - ask them to free some up first");
    throw err;
  }
  return txn;
};

/** Step 3: provider marks the service as delivered, starting the confirmation clock. */
export const markExecuted = async ({ user, txnId }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (String(txn.provider) !== String(user._id))
    throw forbidden("Only the provider can mark this as delivered");
  if (![S.ACCEPTED, S.IN_PROGRESS].includes(txn.status))
    throw badRequest(`Cannot mark executed from status ${txn.status}`);

  await assertSelfReportAllowed(txn);

  txn.status = S.EXECUTED;
  txn.providerConfirmed = true;
  txn.confirmationDeadline = new Date(Date.now() + CONFIRMATION_TIMEOUT_HOURS * 3600000);
  await txn.save();
  return txn;
};

/**
 * Step 4: MUTUAL CONFIRMATION -> credits move and, if the category is linked,
 * a carbon activity is created in the SAME atomic unit.
 *
 * The completion event is emitted only AFTER a successful commit, so
 * gamification can never award points for a transaction that rolled back.
 */
export const confirmTransaction = async ({ user, txnId, actualHours, rating, comment }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");

  const isProvider = String(txn.provider) === String(user._id);
  const isReceiver = String(txn.receiver) === String(user._id);
  if (!isProvider && !isReceiver) throw forbidden("You are not part of this transaction");

  if (![S.EXECUTED, S.ACCEPTED, S.IN_PROGRESS].includes(txn.status))
    throw badRequest(`Cannot confirm a transaction in status ${txn.status}`);
  if (txn.status === S.IN_PROGRESS)
    throw badRequest("The session is still running - the provider shows the END QR and you scan it first");

  // Validate everything the user typed BEFORE anything can move (a bad
  // rating must never fail the save after credits were already settled).
  let claimed = null;
  if (actualHours !== undefined && actualHours !== null && actualHours !== "") {
    claimed = strictNumber(actualHours);
    if (!(claimed >= 0.25) || claimed > txn.hours) throw badRequest(`Hours delivered must be at least 0.25 (15 minutes) and at most the ${txn.hours} h agreed`);
    claimed = Math.max(0.25, Math.round(claimed * 4) / 4); // billing is in quarter hours
  }
  let stars = null;
  if (rating !== undefined && rating !== null && rating !== "") {
    stars = strictNumber(rating);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw badRequest("Rating must be a whole number from 1 to 5");
  }

  await assertSelfReportAllowed(txn);

  // Partial delivery: take the LOWER of the two claimed values, which removes
  // any incentive for the provider to inflate hours. But when the start and
  // end QR scans measured the session, nobody can claim less than that
  // measured time (rounded to the quarter hour) - evidence beats a claim.
  if (claimed !== null && claimed < txn.hours) {
    const measuredMin = txn.proof?.checkIn?.at && txn.proof?.checkOut?.at ? txn.proof?.measuredMinutes : null;
    const floor = Number.isFinite(measuredMin) ? Math.min(txn.hours, Math.round((measuredMin / 60) * 4) / 4) : 0;
    const hours = Math.max(claimed, floor);
    if (hours < txn.hours) {
      txn.hours = hours;
      txn.credits = hoursToCredits(hours, CREDITS_PER_HOUR);
      // The receiver cutting the hours on their own, with no scan-measured
      // time to back it, needs the provider's agreement: the provider confirms
      // the new figure (or raises a dispute) - it never completes one-sidedly.
      if (isReceiver && !Number.isFinite(measuredMin)) {
        txn.hoursReducedBy = "receiver";
        txn.providerConfirmed = false;
      }
    }
  }

  if (isProvider) { txn.providerConfirmed = true; txn.hoursReducedBy = null; }
  if (isReceiver) {
    txn.receiverConfirmed = true;
    if (stars) txn.feedback = { rating: stars, comment: String(comment || "").slice(0, 500) };
  }

  // Not both sides yet - save and wait
  if (!(txn.providerConfirmed && txn.receiverConfirmed)) {
    if ([S.ACCEPTED, S.IN_PROGRESS].includes(txn.status)) {
      txn.status = S.EXECUTED;
      txn.confirmationDeadline = new Date(Date.now() + CONFIRMATION_TIMEOUT_HOURS * 3600000);
    }
    await txn.save();
    return { transaction: txn, completed: false };
  }

  const receiverDoc = await User.findById(txn.receiver);

  // ---- TRUST GATES (services/verification/trustPolicy.js) ----
  const level = proofLevel(txn);
  txn.proof = txn.proof || {};
  txn.proof.level = level;

  // Credits follow the MEASURED time between the two scans (capped at what was agreed)
  const billed = billableHours(txn);
  if (billed < txn.hours) {
    txn.hours = billed;
    txn.credits = hoursToCredits(billed, CREDITS_PER_HOUR);
  }

  // Points only for exchanges with the evidence their category needs, and never for mirror swaps
  const recent = await Transaction.find({
    _id: { $ne: txn._id },
    status: S.COMPLETED,
    completedAt: { $gte: new Date(Date.now() - 72 * 3600000) },
    $or: [
      { provider: txn.provider, receiver: txn.receiver },
      { provider: txn.receiver, receiver: txn.provider },
    ],
  }).select("provider receiver hours completedAt updatedAt");
  const swap = isMirrorSwap(txn, recent) || (await isRing(txn));
  // Extra integrity signals (each one removes points, none blocks the credit transfer)
  const flags = new Set(txn.riskFlags || []);
  if (swap) flags.add("circular_swap");
  if (await shareADevice(txn.provider, txn.receiver)) flags.add("shared_device");
  if (txn.proof?.checkIn?.locationSuspect || txn.proof?.checkOut?.locationSuspect) flags.add("copied_location");
  if (txn.proof?.checkIn?.deviceUnknown || txn.proof?.checkOut?.deviceUnknown) flags.add("device_unknown");
  const measured = txn.proof?.measuredMinutes;
  if (level !== "none" && Number.isFinite(measured) && measured < MIN_POINTS_MINUTES) flags.add("too_short");
  txn.riskFlags = [...flags];
  const blockedBy = ["shared_device", "copied_location", "too_short", "device_unknown"].find((f) => flags.has(f));

  txn.pointsEligible = meetsRequirement(txn) && !swap && !blockedBy;
  txn.pointsNote = swap
    ? "Looks like credits going round in a circle (swap or A→B→C→A within 72 h) - credits moved, no points"
    : blockedBy === "shared_device"
    ? "These two accounts have been used on the same phone - credits moved, no points"
    : blockedBy === "copied_location"
    ? "Both phones reported an identical position (copied or simulated location) - credits moved, no points"
    : blockedBy === "device_unknown"
    ? "One phone didn't identify itself, so we couldn't confirm two different phones were used - credits moved, no points"
    : blockedBy === "too_short"
    ? `Session lasted under ${MIN_POINTS_MINUTES} minutes - credits moved, no points`
    : txn.pointsEligible
    ? `${LEVEL_LABEL[level]} - full points`
    : `${LEVEL_LABEL[level]} - credits moved; scan the QR at start and end to earn points`;

  const linkage = getLinkage(txn.category);

  let linkedActivityId = null;
  let linkedCarbonEvent = null;

  // Every field must be valid BEFORE money moves: a save that fails after
  // credits were settled can't be undone without database transactions.
  await txn.validate();

  // Exactly-once settlement: claim the exchange atomically before any credit
  // moves. Five simultaneous "confirm" taps (or two API servers) used to be
  // able to pay the provider twice. Only the request that wins this update
  // continues; the rest get 409.
  if (!(await claimExchange(txn._id, { status: { $in: [S.ACCEPTED, S.EXECUTED] } })))
    throw conflict("This exchange is already being completed");

  try {
  await withTransaction(async (session) => {
    // 1. Move credits: pay the measured amount out of escrow and return the
    //    rest (legacy exchanges accepted before escrow existed use a direct transfer)
    if (txn.escrow?.state === "held") {
      await settle({ from: txn.receiver, to: txn.provider, held: txn.escrow.amount, charged: txn.credits, txn: txn._id, session });
      txn.escrow.state = "settled";
      // Without database transactions, record the payment at once: if a later
      // step fails, a retry must never pay (or take from the escrow) twice.
      if (!session) await Transaction.updateOne({ _id: txn._id }, { $set: { "escrow.state": "settled" } });
    } else if (txn.escrow?.state === "settled") {
      // already paid by an earlier attempt whose last step failed - don't pay again
    } else {
      await transfer({ from: txn.receiver, to: txn.provider, amount: txn.credits, session });
      txn.set("escrow.state", "settled");
      if (!session) await Transaction.updateOne({ _id: txn._id }, { $set: { "escrow.state": "settled" } });
    }

    // 2. THE INTEGRATION: linked categories auto-create a carbon activity
    if (linkage) {
      // Carbon figures follow EVIDENCE, not what the receiver typed (QA 29 Nov):
      //  - ride share / errand: the GPS-measured distance when there is one;
      //    otherwise the typed distance, capped by the time measured between
      //    the QR scans at 40 km/h (a 25-minute session can't be a 300 km trip);
      //  - always 2 people: the two who confirmed the exchange;
      //  - remote help: the standard avoided-commute estimate, never a typed km.
      let tripData;
      if (TRIP.has(txn.category)) {
        const gps = txn.proof?.trace?.verdict === "verified" ? txn.proof.trace.distanceMetres : 0;
        const minutes = Number.isFinite(txn.proof?.measuredMinutes) ? txn.proof.measuredMinutes : txn.hours * 60;
        const cap = Math.max(1000, Math.round((minutes / 60) * 40000));
        const typed = txn.tripData?.distanceMetres || 0;
        tripData = { distanceMetres: gps || (typed ? Math.min(typed, cap) : 0), participants: 2 };
      }
      const result = linkage.calculate({ category: txn.category, hours: txn.hours, tripData });
      // Evidence decides whether the linked saving is "verified"
      const verifiedLevel = level !== "none" && (level !== "qr" || !TRIP.has(txn.category));
      result.verificationMethod = level === "none" ? "self_reported" : level;
      if (!verifiedLevel) {
        result.verificationStatus = "unverified";
        result.verificationNote = `${result.verificationNote} (self-reported - no QR proof, counts at half weight)`;
      } else {
        result.verificationNote = `${result.verificationNote} · ${LEVEL_LABEL[level]}`;
      }
      // a retry after a failed last step reuses the record the first attempt wrote
      const earlier = await CarbonActivity.findOne({ sourceTransaction: txn._id, isReversal: false }).session(session || null);
      const activity = earlier || await createActivity({
        user: receiverDoc,
        domain: linkage.domain,
        subtype: result.subtype,
        payload: result.payload,
        occurredAt: new Date(),
        source: "time_bank_linked",
        sourceTransaction: txn._id,
        session,
        deferEvent: true,
        precomputed: {
          emissionsGrams: result.emissionsGrams,
          savedGrams: result.savedGrams,
          verificationStatus: result.verificationStatus,
          verificationNote: result.verificationNote,
          verificationMethod: result.verificationMethod,
        },
      });
      linkedActivityId = activity._id;
      linkedCarbonEvent = earlier ? null : activity.$locals.carbonEvent;
    }

    // 3. Close the transaction
    txn.status = S.COMPLETED;
    txn.completedAt = new Date();
    txn.linkedCarbonActivity = linkedActivityId;
    await txn.save(session ? { session } : {});

    // 4. Reputation counters
    await User.updateOne(
      { _id: txn.provider },
      {
        $inc: {
          servicesProvided: 1,
          ...(txn.feedback?.rating
            ? { ratingSum: txn.feedback.rating, ratingCount: 1 }
            : {}),
        },
      },
      session ? { session } : {}
    );
    await User.updateOne(
      { _id: txn.receiver },
      { $inc: { servicesReceived: 1 } },
      session ? { session } : {}
    );

    if (level !== "none") {
      await User.updateMany(
        { _id: { $in: [txn.provider, txn.receiver] } },
        { $inc: { verifiedExchanges: 1 } },
        session ? { session } : {}
      );
    }
  });
  } catch (err) {
    // nothing was committed - release the claim so a retry can settle
    await unclaim(txn._id);
    throw err;
  }

  // Emitted AFTER commit - never inside the transaction
  // A flagged exchange (shared phone, copied location, too short, circular
  // swap) still records the carbon, but earns no carbon points either.
  if (linkedCarbonEvent) eventBus.emit(EVENTS.CARBON_LOGGED, { ...linkedCarbonEvent, noPoints: !txn.pointsEligible });
  eventBus.emit(EVENTS.TRANSACTION_COMPLETED, {
    transactionId: txn._id,
    providerId: txn.provider,
    receiverId: txn.receiver,
    groupId: txn.group,
    category: txn.category,
    credits: txn.credits,
    linkedActivityId,
    pointsEligible: txn.pointsEligible,
    proofLevel: level,
  });

  return { transaction: txn, completed: true, linkedActivityId, proofLevel: level };
};

/** Runs `fn` only if no settlement is in progress and nothing has been paid yet. */
const withClaim = async (txn, fn) => {
  if (!(await claimExchange(txn._id, { status: txn.status, "escrow.state": { $ne: "settled" } })))
    throw conflict("This exchange is being paid or has already been paid - confirm it again in a few minutes to finish it");
  try {
    return await fn();
  } finally {
    await unclaim(txn._id);
  }
};

/** Either party can raise a dispute - no credits move. */
export const disputeTransaction = async ({ user, txnId, reason }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (![String(txn.provider), String(txn.receiver)].includes(String(user._id)))
    throw forbidden("You are not part of this transaction");
  if (txn.status === S.COMPLETED) throw badRequest("Completed transactions cannot be disputed");
  if (![S.ACCEPTED, S.IN_PROGRESS, S.EXECUTED].includes(txn.status))
    throw badRequest(`A ${txn.status.toLowerCase()} exchange can't be disputed - only one that is under way or awaiting confirmation`);
  // Before the session starts, the PROVIDER can't dispute: it would only freeze
  // the other person's credits for two weeks (QA 29 Nov). Cancelling is the
  // way out. The receiver may still dispute a no-show - it's their own credits.
  if (txn.status === S.ACCEPTED && !txn.proof?.checkIn?.at && String(txn.provider) === String(user._id))
    throw badRequest("The session hasn't started yet - cancel the exchange instead (their reserved credits go back straight away)");
  // The end-of-session QR proves the service was delivered: such a dispute
  // goes to an admin and is never auto-refunded.
  if (txn.proof?.checkOut?.at) txn.riskFlags = [...new Set([...(txn.riskFlags || []), "disputed_after_proof"])];

  // held credits stay frozen until an admin resolves it (or 14 days pass -> refund)
  txn.disputeReason = String(reason || "No reason given").slice(0, 500);
  await withClaim(txn, () => {
    txn.status = S.DISPUTED;
    return txn.save();
  });

  eventBus.emit(EVENTS.TRANSACTION_DISPUTED, { transactionId: txn._id });
  return txn;
};

export const cancelTransaction = async ({ user, txnId, reason }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (![String(txn.provider), String(txn.receiver)].includes(String(user._id)))
    throw forbidden("You are not part of this transaction");
  if ([S.COMPLETED, S.CANCELLED, S.DISPUTED].includes(txn.status))
    throw badRequest(`Cannot cancel a transaction in status ${txn.status}`);
  if (txn.proof?.checkOut?.at)
    throw badRequest("The service was proven delivered (end QR scanned) - confirm it, or raise a dispute");
  // Once the session has started (start QR scanned) or the provider has marked
  // it delivered, the receiver can't take the credits back alone: work may
  // already be done. A dispute keeps them reserved until it's settled.
  const isReceiverCancelling = String(txn.receiver) === String(user._id);
  if (isReceiverCancelling && (txn.proof?.checkIn?.at || (txn.status === S.EXECUTED && txn.providerConfirmed)))
    throw badRequest("The session has already started - if something went wrong, raise a dispute instead (the credits stay reserved until it's settled)");

  // The app always asks why (shown to the other person); the API keeps it
  // optional so nothing that already works breaks.
  const why = typeof reason === "string" ? reason.replace(/[<>{}$]/g, "").trim().slice(0, 300) : "";
  const committed = [S.ACCEPTED, S.IN_PROGRESS, S.EXECUTED].includes(txn.status);
  const providerDropout = committed && String(txn.provider) === String(user._id);

  await withClaim(txn, () => withTransaction(async (session) => {
    if (txn.escrow?.state === "held") {
      await release({ userId: txn.receiver, amount: txn.escrow.amount, txn: txn._id, counterparty: txn.provider, note: "Exchange cancelled - reservation returned", session });
      txn.escrow.state = "released";
    }
    txn.status = S.CANCELLED;
    txn.cancelReason = why || (committed ? "No reason given" : undefined);
    txn.cancelledBy = user._id;
    await txn.save(session ? { session } : {});
  }));
  // Reliability counts drop-outs (information for the circle, never a credit penalty),
  // and a help request goes back on the board for someone else.
  if (providerDropout) await User.updateOne({ _id: txn.provider }, { $inc: { dropouts: 1 } }).catch(() => {});
  // A linked help post never stays stuck as "taken": back on the board when
  // the helper drops out (if its deadline hasn't passed), closed otherwise.
  if (txn.helpRequest) {
    const { afterHelpExchangeCancelled } = await import("./helpRequestService.js");
    await afterHelpExchangeCancelled(txn, { byHelper: String(txn.provider) === String(user._id) }).catch(() => {});
  }
  return txn;
};

export const listTransactions = async ({ user, status }) => {
  const query = { $or: [{ provider: user._id }, { receiver: user._id }] };
  if (status) query.status = status;

  return Transaction.find(query)
    // names only: an exchange partner never sees your email address
    .populate("provider", "firstName lastName")
    .populate("receiver", "firstName lastName")
    .populate("listing", "title category")
    .sort({ createdAt: -1 })
    .limit(100);
};

/* =====================================================================
 * PROOF OF SERVICE - QR check-in / check-out and GPS trip evidence
 * ===================================================================== */

/**
 * Provider asks for the QR to show. Called again every ~30 s by the screen
 * that displays it (the code rotates). Also stamps where the provider is.
 */
export const issueProof = async ({ user, txnId, phase, location, deviceHash = null }) => {
  if (!["start", "end"].includes(phase)) throw badRequest("phase must be start or end");
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (String(txn.provider) !== String(user._id))
    throw forbidden("Only the provider shows the QR - the receiver scans it");

  // A provider who tapped "done" before the session (EXECUTED, nothing scanned,
  // receiver hasn't confirmed) can still run the verified QR session: showing
  // the start QR withdraws that early "done" instead of locking them out.
  if (phase === "start" && txn.status === S.EXECUTED && !txn.receiverConfirmed && !txn.proof?.checkIn?.at) {
    txn.status = S.ACCEPTED;
    txn.providerConfirmed = false;
    txn.confirmationDeadline = undefined;
  }
  if (phase === "start" && txn.status !== S.ACCEPTED)
    throw badRequest(txn.status === S.REQUESTED ? "Accept the request first" : `Session already ${txn.status.toLowerCase()}`);
  if (phase === "end" && txn.status !== S.IN_PROGRESS)
    throw badRequest("Start the session (scan the start QR) before ending it");

  const loc = sanitiseLocation(location);
  txn.proof = txn.proof || {};
  txn.proof.pendingIssue = { phase, ...(loc ? { loc } : {}), at: new Date(), device: deviceHash || undefined };
  await txn.save();
  rememberDevice(user._id, deviceHash).catch(() => {});

  const { code, refreshAt, stepMs } = currentCode(txn._id, phase);
  return {
    phase,
    code,
    refreshAt,
    stepMs,
    qr: qrPayload({ kind: "txn", id: String(txn._id), phase, code }),
    locationStamped: Boolean(loc),
  };
};

/** Receiver scans (or types) the provider's code. */
export const scanProof = async ({ user, txnId, phase, code, location, deviceHash = null }) => {
  if (!["start", "end"].includes(phase)) throw badRequest("phase must be start or end");
  const txn = await Transaction.findById(txnId).select("+proof.pendingIssue.device");
  if (!txn) throw notFound("Transaction not found");
  if (String(txn.receiver) !== String(user._id))
    throw forbidden("Only the person receiving the service scans the QR");

  if (phase === "start" && txn.status !== S.ACCEPTED)
    throw badRequest(`This session cannot be started from status ${txn.status}`);
  if (phase === "end" && txn.status !== S.IN_PROGRESS)
    throw badRequest("This session has not been started yet");

  if (!verifyCode(txn._id, phase, code))
    throw badRequest("That code has expired or does not match - ask them to show the QR again");

  const issue = txn.proof?.pendingIssue;
  // One phone cannot show the QR and scan it: the whole point is two people, two phones.
  if (deviceHash && issue?.device && issue.phase === phase && issue.device === deviceHash) {
    throw badRequest("This QR was shown on this same phone. The person receiving the service must scan it with their own phone.");
  }
  rememberDevice(user._id, deviceHash).catch(() => {});
  // Mongoose nested paths are always objects, so test for a real latitude
  const providerLoc =
    issue?.phase === phase &&
    Number.isFinite(issue?.loc?.lat) &&
    Date.now() - new Date(issue.at).getTime() <= ISSUE_MAX_AGE_MS
      ? { lat: issue.loc.lat, lng: issue.loc.lng, acc: issue.loc.acc, at: issue.loc.at }
      : null;
  const receiverLoc = sanitiseLocation(location);
  const where = colocated(providerLoc, receiverLoc);
  const locationSuspect = copiedLocation(providerLoc, receiverLoc);
  if (locationSuspect) where.ok = false; // identical fixes from two phones = copied / mocked location

  const stamp = {
    locationSuspect: locationSuspect || undefined,
    // Without an install id on BOTH phones the "two different phones" check
    // can't run - that's allowed, but the exchange then earns no points.
    deviceUnknown: !deviceHash || !(issue?.phase === phase && issue?.device) || undefined,
    at: new Date(),
    providerLoc: providerLoc || undefined,
    receiverLoc: receiverLoc || undefined,
    separationMetres: where.separationMetres ?? undefined,
    colocated: where.known ? where.ok : undefined,
  };

  txn.proof = txn.proof || {};
  if (phase === "start") {
    txn.proof.checkIn = stamp;
    txn.status = S.IN_PROGRESS;
  } else {
    txn.proof.checkOut = stamp;
    txn.proof.measuredMinutes = Math.round(
      (stamp.at - new Date(txn.proof.checkIn.at)) / 60000
    );
    // Showing the end QR is the provider's delivery claim; scanning it is the
    // receiver's presence proof. The receiver still taps "Confirm & rate".
    txn.status = S.EXECUTED;
    txn.providerConfirmed = true;
    txn.confirmationDeadline = new Date(Date.now() + CONFIRMATION_TIMEOUT_HOURS * 3600000);
  }
  txn.proof.pendingIssue = { phase: undefined, at: undefined };
  txn.proof.level = proofLevel(txn);
  await txn.save();

  let note;
  if (locationSuspect) note = "Scanned, but both phones reported exactly the same position - that only happens with a copied or simulated location, so presence is not verified.";
  else if (!where.known) note = "Scanned. Location was not shared, so this counts as QR-only proof.";
  else if (where.ok) note = `Scanned - you are ${where.separationMetres} m apart. Presence verified.`;
  else note = `Scanned, but your phones are ${where.separationMetres} m apart - presence not verified.`;

  return { transaction: txn, phase, colocated: where, note };
};

/** Either party uploads the GPS trace recorded during a ride share / errand. */
export const submitTrace = async ({ user, txnId, points }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (!isParty(txn, user)) throw forbidden("You are not part of this transaction");
  if (!TRIP.has(txn.category)) throw badRequest("GPS trips only apply to ride shares and shared errands");
  if (![S.IN_PROGRESS, S.EXECUTED].includes(txn.status))
    throw badRequest("A trip can only be attached while the session is running or awaiting confirmation");

  const analysis = analyseTrace(points, "shared_ride");

  // The trace must belong to THIS session, not an old trip
  const checkInAt = txn.proof?.checkIn?.at ? new Date(txn.proof.checkIn.at).getTime() : null;
  if (analysis.verdict === "verified" && checkInAt && analysis.start.t < checkInAt - 10 * 60000) {
    analysis.verdict = "flagged";
    analysis.reasons.push("Trace starts more than 10 minutes before the session began");
  }

  const existing = txn.proof?.trace;
  const better =
    !existing?.verdict ||
    (analysis.verdict === "verified" && existing.verdict !== "verified") ||
    (analysis.verdict === existing.verdict && analysis.pointCount > (existing.pointCount || 0));

  if (better) {
    txn.proof = txn.proof || {};
    txn.proof.trace = {
      submittedBy: user._id,
      verdict: analysis.verdict,
      reasons: analysis.reasons,
      distanceMetres: analysis.distanceMetres,
      durationSec: analysis.durationSec,
      avgKmh: analysis.avgKmh,
      pointCount: analysis.pointCount,
    };
    if (analysis.verdict === "verified") {
      txn.tripData = {
        ...(txn.tripData?.toObject?.() || txn.tripData || {}),
        distanceMetres: analysis.distanceMetres,
        mode: "gps",
      };
    }
    txn.proof.level = proofLevel(txn);
    await txn.save();
  }

  return { transaction: txn, analysis, kept: better };
};

/** A -> B -> C -> A within 72 h: credits circulating with no real service. */
export const isRing = async (txn) => {
  const since = new Date(Date.now() - 72 * 3600000);
  const fromReceiver = await Transaction.find({
    status: S.COMPLETED, completedAt: { $gte: since }, provider: txn.receiver, receiver: { $ne: txn.provider },
  }).select("receiver");
  if (!fromReceiver.length) return false;
  const closing = await Transaction.countDocuments({
    status: S.COMPLETED, completedAt: { $gte: since },
    provider: { $in: fromReceiver.map((t) => t.receiver) }, receiver: txn.provider,
  });
  return closing > 0;
};

/**
 * Admin resolution of a dispute: "refund" returns the held credits to the
 * receiver; "pay" pays the provider. Never awards points.
 */
export const resolveDispute = async ({ admin, txnId, outcome, note }) => {
  if (!["refund", "pay"].includes(outcome)) throw badRequest("outcome must be refund or pay");
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (txn.status !== S.DISPUTED) throw badRequest("Only disputed exchanges can be resolved");
  if (admin && [String(txn.provider), String(txn.receiver)].includes(String(admin._id)))
    throw forbidden("You are part of this exchange - another admin has to resolve it");

  await withTransaction(async (session) => {
    if (outcome === "refund") {
      if (txn.escrow?.state === "held") {
        await release({ userId: txn.receiver, amount: txn.escrow.amount, txn: txn._id, counterparty: txn.provider, note: "Dispute resolved - refunded", session });
        txn.escrow.state = "released";
      }
      txn.status = S.CANCELLED;
    } else {
      const charged = Math.min(txn.credits, txn.escrow?.amount || txn.credits);
      if (txn.escrow?.state === "held") {
        await settle({ from: txn.receiver, to: txn.provider, held: txn.escrow.amount, charged, txn: txn._id, session });
        txn.escrow.state = "settled";
      } else {
        await transfer({ from: txn.receiver, to: txn.provider, amount: charged, session });
      }
      txn.status = S.COMPLETED;
      txn.completedAt = new Date();
      txn.pointsEligible = false;
      txn.pointsNote = "Completed by dispute resolution - no points";
    }
    txn.resolution = { by: admin?._id, outcome, note: String(note || "").slice(0, 300), at: new Date() };
    await txn.save(session ? { session } : {});
  });
  await AdminAction.create({
    admin: admin?._id || null, action: "resolve_dispute", targetTransaction: txn._id,
    detail: `${outcome}${note ? `: ${String(note).slice(0, 300)}` : ""}`,
  }).catch(() => {});
  return txn;
};

/** Disputes nobody resolved within 14 days are refunded so credits never stay frozen. */
export const autoRefundStaleDisputes = async (days = 14) => {
  const stale = await Transaction.find({
    status: S.DISPUTED, "escrow.state": "held", updatedAt: { $lte: new Date(Date.now() - days * 86400000) },
    riskFlags: { $ne: "disputed_after_proof" }, // delivery was proven: an admin decides
  }).limit(50);
  for (const t of stale) {
    await resolveDispute({ admin: null, txnId: t._id, outcome: "refund", note: `Auto-refund after ${days} days unresolved` }).catch(() => {});
  }
  return stale.length;
};


/**
 * Deadline passed and the work isn't finished: the person who asked can give
 * more time (board: "user can extend the task"). At most 3 extensions, never
 * more than 14 days ahead. Escrow simply stays reserved.
 */
export const extendDeadline = async ({ user, txnId, hours }) => {
  const txn = await Transaction.findById(txnId);
  if (!txn) throw notFound("Transaction not found");
  if (String(txn.receiver) !== String(user._id)) throw forbidden("Only the person receiving the service can extend its deadline");
  if (![S.ACCEPTED, S.IN_PROGRESS].includes(txn.status)) throw badRequest("Only an exchange that hasn't finished can be extended");
  if ((txn.extensions || 0) >= 3) throw badRequest("This exchange has been extended 3 times already - finish it, cancel it or raise a dispute");
  const h = strictNumber(hours);
  if (!(h >= 1 && h <= 336)) throw badRequest("Extend by 1 hour to 14 days");
  const from = Math.max(Date.now(), txn.scheduledFor ? new Date(txn.scheduledFor).getTime() : 0);
  txn.scheduledFor = new Date(Math.min(from + h * 3600000, Date.now() + 14 * 86400000));
  txn.extensions = (txn.extensions || 0) + 1;
  await txn.save();
  return txn;
};
