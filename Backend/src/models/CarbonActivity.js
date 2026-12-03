import mongoose from "mongoose";
import { CARBON_DOMAINS } from "../config/constants.js";

const carbonActivitySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    domain: { type: String, enum: CARBON_DOMAINS, required: true, index: true },
    subtype: { type: String, required: true }, // e.g. private_car, grid_electricity, red_meat

    // Canonical units
    emissionsGrams: { type: Number, required: true }, // positive = emitted
    savedGrams: { type: Number, default: 0 }, // positive = avoided vs baseline

    // Raw inputs kept for auditability
    inputs: { type: mongoose.Schema.Types.Mixed, default: {} },

    emissionFactorVersion: { type: String, default: "ghgp-2015-v1" },
    distanceSource: { type: String, enum: ["api", "haversine", "manual", "gps", "n/a"], default: "n/a" },

    // Provenance - proves the time-bank <-> carbon integration
    source: { type: String, enum: ["manual", "time_bank_linked"], default: "manual", index: true },
    sourceTransaction: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" },

    verificationStatus: {
      type: String,
      enum: ["unverified", "verified", "flagged"],
      default: "unverified",
    },
    verificationNote: { type: String },
    // HOW it was verified - shown to the user and used to weight points
    verificationMethod: {
      type: String,
      enum: ["self_reported", "timestamps", "gps_trace", "qr", "qr_colocated", "qr_gps", "bill_ocr", "ticket_ocr"],
      default: "self_reported",
    },
    // A scanned document backing this record (electricity bill / transit ticket).
    // The fingerprint (consumer no. + bill date, or operator + ticket no. + date,
    // or the photo's SHA-256) is globally unique: a bill or ticket can be used ONCE.
    evidence: {
      kind: { type: String, enum: ["bill", "ticket"] },
      fingerprint: { type: String },
      fields: { type: mongoose.Schema.Types.Mixed },
    },
    // Shared rides outside the time bank (driver QR -> rider scan)
    sourceRide: { type: mongoose.Schema.Types.ObjectId, ref: "RideSession" },

    // Append-only: edits write a reversal instead of mutating
    isReversal: { type: Boolean, default: false },
    reverses: { type: mongoose.Schema.Types.ObjectId, ref: "CarbonActivity" },
    reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: "CarbonActivity" },

    occurredAt: { type: Date, required: true },
    // One-time id the app sends with each "Log" tap, so a retry after a
    // dropped connection returns the saved entry instead of a duplicate.
    clientRef: { type: String, select: false },
  },
  { timestamps: true }
);

carbonActivitySchema.index(
  { user: 1, clientRef: 1 },
  { unique: true, partialFilterExpression: { clientRef: { $type: "string" } } }
);

// A user can only claim one carbon record per source transaction.
// This is what blocks shared-ride double-counting at the database level.
//
// CRITICAL: the filter uses $type, NOT $exists. In MongoDB a field explicitly
// set to null still satisfies {$exists: true}, so with $exists every MANUAL
// activity (which has sourceTransaction: null) would enter this index keyed on
// (null, userId) - making the second manual activity a user logs collide with
// the first and fail with "already logged a carbon activity". $type: "objectId"
// admits only documents where sourceTransaction is a real ObjectId, which is
// exactly the shared-ride case this index is meant to protect.
carbonActivitySchema.index(
  { sourceTransaction: 1, user: 1 },
  { unique: true, partialFilterExpression: { sourceTransaction: { $type: "objectId" } } }
);

carbonActivitySchema.index(
  { "evidence.fingerprint": 1 },
  { unique: true, partialFilterExpression: { "evidence.fingerprint": { $type: "string" }, isReversal: false } }
);

// One record per person per shared ride - blocks scanning the same QR twice.
carbonActivitySchema.index(
  { sourceRide: 1, user: 1 },
  { unique: true, partialFilterExpression: { sourceRide: { $type: "objectId" } } }
);

carbonActivitySchema.index({ user: 1, occurredAt: -1 });

export default mongoose.model("CarbonActivity", carbonActivitySchema);
