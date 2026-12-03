import mongoose from "mongoose";

/**
 * Append-only CREDIT STATEMENT. Every movement of time credits writes one
 * row, like a bank passbook, so any user can see exactly where every credit
 * came from and went, and the balance can always be reconciled.
 *
 * kind:
 *   welcome  - starting credits on sign-up
 *   hold     - credits reserved (escrow) when a provider accepts your request
 *   release  - a hold returned to you (cancelled / refunded / unused time)
 *   pay      - held credits paid out to the provider at completion
 *   earn     - credits received for a service you provided
 */
const creditEntrySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["welcome", "hold", "release", "pay", "earn", "adjust"], required: true },
    delta: { type: Number, required: true }, // change to spendable credits
    heldDelta: { type: Number, default: 0 }, // change to credits held in escrow
    balanceAfter: { type: Number },
    heldAfter: { type: Number },
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" },
    counterparty: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    note: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

creditEntrySchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("CreditEntry", creditEntrySchema);
