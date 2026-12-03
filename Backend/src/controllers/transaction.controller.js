import * as txnService from "../services/timeBanking/transactionService.js";
import { withKeyLock } from "../utils/keyedLock.js";
import { asyncHandler, ok, created } from "../utils/ApiError.js";
import { kmToMetres, strictNumber } from "../utils/units.js";
import { badRequest } from "../utils/ApiError.js";
import { parseQrPayload } from "../services/verification/proofCodes.js";
import { statement } from "../services/timeBanking/creditLedgerService.js";
import Transaction from "../models/Transaction.js";

// One request at a time per person: "max 5 open requests" and "one open
// request per listing" are read-then-write checks, so parallel taps must not
// slip past them together (QA 29 Nov: 12 parallel taps made 7 requests).
export const request = asyncHandler(async (req, res) => withKeyLock(`request:${req.user._id}`, () => requestLocked(req, res)));

const requestLocked = async (req, res) => {
  const { listingId, hours, scheduledFor, distanceKm, participants } = req.body;

  // A ride share offered through the Time Bank: same limits as any shared ride
  let tripData;
  if (distanceKm !== undefined && distanceKm !== null && distanceKm !== "") {
    const km = strictNumber(distanceKm);
    if (!(km > 0) || km > 300) throw badRequest("Ride distance must be between 0 and 300 km");
    const seats = strictNumber(participants ?? 2);
    if (!Number.isInteger(seats) || seats < 2 || seats > 6) throw badRequest("A shared ride has 2 to 6 people");
    tripData = { distanceMetres: kmToMetres(km), participants: seats };
  }

  const txn = await txnService.requestService({
    user: req.user,
    listingId,
    hours,
    scheduledFor,
    tripData,
  });

  created(res, txn, "Service requested");
};

export const accept = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const txn = await txnService.acceptRequest({ user: req.user, txnId: req.params.id });
  ok(res, txn, "Request accepted");
}));

export const execute = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const txn = await txnService.markExecuted({ user: req.user, txnId: req.params.id });
  ok(res, txn, "Marked as delivered - waiting for the other side to confirm");
}));

export const confirm = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const { actualHours, rating, comment } = req.body;
  const result = await txnService.confirmTransaction({
    user: req.user,
    txnId: req.params.id,
    actualHours,
    rating,
    comment,
  });

  ok(
    res,
    result,
    result.completed
      ? result.linkedActivityId
        ? "Confirmed. Credits transferred and a carbon activity was created automatically."
        : "Confirmed. Credits transferred."
      : "Your confirmation is recorded - waiting for the other side."
  );
}));

export const dispute = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const txn = await txnService.disputeTransaction({
    user: req.user,
    txnId: req.params.id,
    reason: req.body.reason,
  });
  ok(res, txn, "Transaction disputed");
}));

export const cancel = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const txn = await txnService.cancelTransaction({ user: req.user, txnId: req.params.id, reason: req.body?.reason });
  ok(res, txn, "Transaction cancelled");
}));

export const list = asyncHandler(async (req, res) => {
  const txns = await txnService.listTransactions({ user: req.user, status: req.query.status });
  ok(res, txns);
});

/* ---- Proof of service ---- */
export const issueProof = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  ok(res, await txnService.issueProof({
    user: req.user, txnId: req.params.id, phase: req.body.phase, location: req.body.location,
    deviceHash: req.deviceHash,
  }));
}));

export const scanProof = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const r = await txnService.scanProof({
    user: req.user, txnId: req.params.id, phase: req.body.phase,
    code: req.body.code, location: req.body.location, deviceHash: req.deviceHash,
  });
  ok(res, r, r.note);
}));

/** Scan from anywhere: the QR text itself says which transaction and phase it is. */
export const scanAny = asyncHandler(async (req, res) => {
  const parsed = parseQrPayload(req.body.qr);
  if (!parsed || parsed.kind !== "txn") throw badRequest("That is not a CarbonClock session QR");
  // one scan at a time per exchange, like every other proof route
  const r = await withKeyLock(`txn:${parsed.id}`, () => txnService.scanProof({
    user: req.user, txnId: parsed.id, phase: parsed.phase,
    code: parsed.code, location: req.body.location, deviceHash: req.deviceHash,
  }));
  ok(res, r, r.note);
});

export const submitTrace = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const r = await txnService.submitTrace({ user: req.user, txnId: req.params.id, points: req.body.points });
  ok(res, r, r.analysis.verdict === "verified" ? "Trip verified from GPS" : `Trip recorded: ${r.analysis.reasons.join("; ")}`);
}));

/* ---- Credit statement (passbook) ---- */
export const creditStatement = asyncHandler(async (req, res) => {
  ok(res, await statement(req.user._id, Math.min(200, Number(req.query.limit) || 100)));
});

/* ---- Admin: disputes ---- */
export const listDisputes = asyncHandler(async (req, res) => {
  ok(res, await Transaction.find({ status: "DISPUTED" })
    .populate("provider", "firstName lastName email").populate("receiver", "firstName lastName email")
    .populate("listing", "title").sort({ updatedAt: -1 }).limit(100));
});

export const resolveDispute = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const txn = await txnService.resolveDispute({ admin: req.user, txnId: req.params.id, outcome: req.body.outcome, note: req.body.note });
  ok(res, txn, req.body.outcome === "refund" ? "Refunded to the requester" : "Paid to the provider");
}));

export const extend = asyncHandler(async (req, res) => withKeyLock(`txn:${req.params.id}`, async () => {
  const txn = await txnService.extendDeadline({ user: req.user, txnId: req.params.id, hours: req.body?.hours });
  ok(res, txn, `Deadline extended to ${new Date(txn.scheduledFor).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST`);
}));
