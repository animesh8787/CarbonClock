import Transaction from "../../models/Transaction.js";
import { TRANSACTION_STATUS as S } from "../../config/constants.js";
import { confirmTransaction, autoRefundStaleDisputes, noLiveClaim } from "./transactionService.js";

/** Parks a still-waiting, unpaid exchange as disputed; does nothing if it moved on meanwhile. */
const park = async (txn, disputeReason) => {
  const r = await Transaction.updateOne({ _id: txn._id, status: S.EXECUTED, "escrow.state": { $ne: "settled" }, ...noLiveClaim() }, { $set: { status: S.DISPUTED, disputeReason } });
  return Boolean(r.modifiedCount);
};

/**
 * Resolves confirmation deadlock (one party confirms, the other never does).
 *
 * Rule:
 *  - Receiver confirmed, provider did not  -> auto-complete.
 *    The beneficiary confirmed the benefit, so this is safe.
 *  - Provider confirmed, receiver did not  -> DISPUTED, no credits move,
 *    UNLESS the receiver scanned the provider's end-of-session QR (then the
 *    receiver's presence and handover are proven, so it auto-completes).
 *    This is the direction fraud flows, so it must never auto-credit.
 */
export const resolveExpiredConfirmations = async () => {
  const expired = await Transaction.find({
    status: S.EXECUTED,
    confirmationDeadline: { $lte: new Date() },
  }).limit(100);

  for (const txn of expired) {
    try {
      // Auto-complete when the missing side's agreement is already evidenced:
      //  - the receiver (the beneficiary) confirmed, or
      //  - the receiver scanned the provider's END QR (presence + handover proof).
      // Both reuse confirmTransaction so every trust rule and the atomic
      // credit + carbon write are applied exactly as in a manual confirm.
      if (txn.receiverConfirmed && !txn.providerConfirmed && txn.hoursReducedBy === "receiver") {
        // the receiver cut the hours and the provider never agreed: an admin decides
        if (await park(txn, "Hours disagreement: the receiver confirmed fewer hours than agreed and the provider didn't respond"))
          console.log(`[timeout] disputed transaction ${txn._id} (hours disagreement)`);
      } else if (txn.receiverConfirmed && !txn.providerConfirmed) {
        await confirmTransaction({ user: { _id: txn.provider }, txnId: txn._id });
        console.log(`[timeout] auto-completed transaction ${txn._id} (receiver had confirmed)`);
      } else if (txn.providerConfirmed && !txn.receiverConfirmed && txn.proof?.checkOut?.at) {
        await confirmTransaction({ user: { _id: txn.receiver }, txnId: txn._id });
        console.log(`[timeout] auto-completed transaction ${txn._id} (end QR was scanned)`);
      } else {
        if (await park(txn, "Confirmation window expired without receiver confirmation"))
          console.log(`[timeout] disputed transaction ${txn._id}`);
      }
    } catch (err) {
      // A trust rule refused auto-completion - park it as disputed rather than retrying forever
      console.error(`[timeout] could not auto-complete ${txn._id}:`, err.message);
      await park(txn, `Auto-completion refused: ${err.message}`).catch(() => {});
    }
  }
};

let timer = null;

export const startScheduler = () => {
  if (timer) return;
  // Every 15 minutes. Runs once shortly after boot too.
  const tick = () => {
    resolveExpiredConfirmations().catch((e) => console.error("[timeout]", e.message));
    autoRefundStaleDisputes().catch((e) => console.error("[disputes]", e.message));
  };
  timer = setInterval(tick, 15 * 60 * 1000);
  setTimeout(tick, 10000);
  console.log("Confirmation timeout scheduler started");
};

export const stopScheduler = () => {
  if (timer) clearInterval(timer);
  timer = null;
};
