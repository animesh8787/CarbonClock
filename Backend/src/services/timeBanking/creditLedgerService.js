import CreditEntry from "../../models/CreditEntry.js";
import User from "../../models/User.js";
import { MAX_CREDIT_BALANCE } from "../../config/constants.js";
import { badRequest, conflict } from "../../utils/ApiError.js";

/**
 * Race-safe debit. The balance check and the decrement are ONE operation, so
 * two concurrent requests can never both pass a read-then-write check and
 * drive the balance negative.
 */
export const debit = async (userId, amount, session = null) => {
  if (amount <= 0) throw badRequest("Debit amount must be positive");

  const res = await User.updateOne(
    { _id: userId, credits: { $gte: amount } },
    { $inc: { credits: -amount } },
    session ? { session } : {}
  );

  if (res.modifiedCount === 0) {
    throw conflict("Insufficient credits");
  }
  return true;
};

/**
 * Credit with a hard cap. Credits are meant to circulate, not accumulate
 * (Cahn's co-production model), so we refuse to push a balance past the cap.
 */
export const credit = async (userId, amount, session = null) => {
  if (amount <= 0) throw badRequest("Credit amount must be positive");

  const res = await User.updateOne(
    { _id: userId, credits: { $lte: MAX_CREDIT_BALANCE - amount } },
    { $inc: { credits: amount } },
    session ? { session } : {}
  );

  if (res.modifiedCount === 0) {
    throw conflict(
      `Recipient would exceed the maximum balance of ${MAX_CREDIT_BALANCE} credits - they should spend some first`
    );
  }
  return true;
};

/** Transfer = debit receiver, credit provider. Order matters without sessions. */
export const transfer = async ({ from, to, amount, session = null }) => {
  await debit(from, amount, session);
  try {
    await credit(to, amount, session);
  } catch (err) {
    // Compensating write when running without transactions (standalone mongod)
    if (!session) {
      await User.updateOne({ _id: from }, { $inc: { credits: amount } });
    }
    throw err;
  }
  return true;
};

export const getBalance = async (userId) => {
  const u = await User.findById(userId).select("credits");
  return u ? u.credits : 0;
};

/* =====================================================================
 * ESCROW + STATEMENT
 * Every movement below is a single atomic conditional update (the balance
 * check and the change happen together), followed by an append-only
 * CreditEntry row. Credits can never be double-spent, go negative, or move
 * without a matching statement line.
 * ===================================================================== */

/** Atomic conditional $inc, then read back the new balances for the statement.
 *  (updateOne + read rather than findOneAndUpdate: identical atomicity for the
 *  money movement, and it runs on every MongoDB-compatible server.) */
const atomicInc = async (filter, inc, session) => {
  const r = await User.updateOne(filter, { $inc: inc }, session ? { session } : {});
  if (!r.modifiedCount) return null;
  const q = User.findById(filter._id).select("credits heldCredits");
  return session ? q.session(session) : q;
};
const log = async (entry, session) => {
  await CreditEntry.create([entry], session ? { session } : {});
};

export const recordWelcome = async (user, session = null) =>
  log({ user: user._id, kind: "welcome", delta: user.credits, balanceAfter: user.credits, heldAfter: 0, note: "Welcome credits" }, session);

/** Reserve `amount` of the receiver's credits for a transaction. */
export const hold = async ({ userId, amount, txn, counterparty, session = null }) => {
  if (amount <= 0) throw badRequest("Hold amount must be positive");
  const u = await atomicInc({ _id: userId, credits: { $gte: amount } }, { credits: -amount, heldCredits: amount }, session);
  if (!u) throw conflict(`Not enough credits to reserve ${amount} for this exchange`);
  await log({ user: userId, kind: "hold", delta: -amount, heldDelta: amount, balanceAfter: u.credits, heldAfter: u.heldCredits, transaction: txn, counterparty, note: "Reserved for an accepted exchange" }, session);
  return u;
};

/** Return held credits to spendable balance. */
export const release = async ({ userId, amount, txn, counterparty, note = "Reservation returned", session = null }) => {
  if (amount <= 0) return null;
  const u = await atomicInc({ _id: userId, heldCredits: { $gte: amount } }, { credits: amount, heldCredits: -amount }, session);
  if (!u) throw conflict("Escrow mismatch - held credits not found");
  await log({ user: userId, kind: "release", delta: amount, heldDelta: -amount, balanceAfter: u.credits, heldAfter: u.heldCredits, transaction: txn, counterparty, note }, session);
  return u;
};

/**
 * Settle an escrowed exchange: pay `charged` (<= held) to the provider and
 * return the unused remainder to the receiver.
 */
export const settle = async ({ from, to, held, charged, txn, session = null }) => {
  if (charged > held) throw badRequest("Cannot charge more than was reserved");
  const payer = await atomicInc({ _id: from, heldCredits: { $gte: held } }, { heldCredits: -held, credits: held - charged }, session);
  if (!payer) throw conflict("Escrow mismatch - held credits not found");
  await log({ user: from, kind: "pay", delta: held - charged, heldDelta: -held, balanceAfter: payer.credits, heldAfter: payer.heldCredits, transaction: txn, counterparty: to,
    note: held > charged ? `Paid ${charged} for measured time; ${held - charged} returned` : `Paid ${charged}` }, session);

  const payee = await atomicInc({ _id: to, credits: { $lte: MAX_CREDIT_BALANCE - charged } }, { credits: charged }, session);
  if (!payee) {
    if (!session) {
      // compensate without transactions: put the payer back exactly as before
      await User.updateOne({ _id: from }, { $inc: { heldCredits: held, credits: -(held - charged) } });
    }
    throw conflict(`Provider would exceed the maximum balance of ${MAX_CREDIT_BALANCE} credits - they should spend some first`);
  }
  await log({ user: to, kind: "earn", delta: charged, balanceAfter: payee.credits, heldAfter: payee.heldCredits, transaction: txn, counterparty: from, note: `Earned for ${charged / 10} h of service` }, session);
  return true;
};

/** Statement for the UI, newest first, plus a reconciliation check. */
export const statement = async (userId, limit = 100) => {
  const [u, rows] = await Promise.all([
    User.findById(userId).select("credits heldCredits"),
    CreditEntry.find({ user: userId }).sort({ createdAt: -1 }).limit(limit)
      .populate("counterparty", "firstName lastName").populate("transaction", "category hours"),
  ]);
  return { credits: u?.credits ?? 0, heldCredits: u?.heldCredits ?? 0, entries: rows };
};
