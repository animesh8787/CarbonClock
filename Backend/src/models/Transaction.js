import mongoose from "mongoose";
import { SERVICE_CATEGORY_KEYS, TRANSACTION_STATUS } from "../config/constants.js";

const transactionSchema = new mongoose.Schema(
  {
    // Started from an offered service (listing) OR from an "Ask for help" post
    listing: { type: mongoose.Schema.Types.ObjectId, ref: "ServiceListing", required: function () { return !this.helpRequest; } },
    helpRequest: { type: mongoose.Schema.Types.ObjectId, ref: "HelpRequest" },
    title: { type: String, trim: true, maxlength: 80 }, // shown when there is no listing
    // Taken from outside the circle (friends of friends): may only complete
    // through the QR check-in, never by quick self-report
    requireProof: { type: Boolean, default: false },
    group: { type: mongoose.Schema.Types.ObjectId, ref: "FriendGroup", required: true, index: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    receiver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    category: { type: String, enum: SERVICE_CATEGORY_KEYS, required: true },

    hours: { type: Number, required: true, min: 0.25 },
    credits: { type: Number, required: true, min: 1 },

    status: {
      type: String,
      enum: Object.values(TRANSACTION_STATUS),
      default: TRANSACTION_STATUS.REQUESTED,
      index: true,
    },

    scheduledFor: { type: Date }, // the deadline ("Service execution before deadline")
    extensions: { type: Number, default: 0 }, // deadline extensions by the receiver (max 3)
    // Online categories: a private meeting room for the session (no API needed)
    meetingUrl: { type: String },

    // Mutual confirmation - credits only move when both are true
    providerConfirmed: { type: Boolean, default: false },
    receiverConfirmed: { type: Boolean, default: false },
    confirmationDeadline: { type: Date },

    // Optional trip data for transport-linked categories
    tripData: {
      distanceMetres: { type: Number },
      mode: { type: String },
      participants: { type: Number, default: 2 },
    },

    // PROOF OF SERVICE (see services/verification/trustPolicy.js)
    // Provider shows a rotating QR at the start and at the end; the receiver
    // scans it. Each scan records both phones' locations and the time.
    proof: {
      pendingIssue: {
        phase: { type: String, enum: ["start", "end"] },
        loc: { lat: Number, lng: Number, acc: Number, at: Date },
        at: Date,
        device: { type: String, select: false }, // hashed id of the phone that showed the QR
      },
      checkIn: {
        at: Date,
        providerLoc: { lat: Number, lng: Number, acc: Number, at: Date },
        receiverLoc: { lat: Number, lng: Number, acc: Number, at: Date },
        separationMetres: Number,
        colocated: Boolean,
        sameDevice: Boolean,
        locationSuspect: Boolean,
        deviceUnknown: Boolean, // the scanning phone sent no install id
      },
      checkOut: {
        at: Date,
        providerLoc: { lat: Number, lng: Number, acc: Number, at: Date },
        receiverLoc: { lat: Number, lng: Number, acc: Number, at: Date },
        separationMetres: Number,
        colocated: Boolean,
        sameDevice: Boolean,
        locationSuspect: Boolean,
        deviceUnknown: Boolean, // the scanning phone sent no install id
      },
      measuredMinutes: Number,
      trace: {
        submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        verdict: { type: String, enum: ["verified", "flagged", "insufficient"] },
        reasons: [String],
        distanceMetres: Number,
        durationSec: Number,
        avgKmh: Number,
        pointCount: Number,
      },
      level: { type: String, enum: ["none", "qr", "qr_colocated", "qr_gps"], default: "none" },
    },
    // Risk signals raised while the exchange ran; shown to admins, never block on their own
    riskFlags: [{ type: String }],
    // Set atomically by the one request allowed to settle this exchange
    settlingAt: Date,
    // ESCROW: the receiver's credits are reserved when the provider accepts, so
    // the provider is guaranteed payment and the receiver can't over-commit.
    // set when the receiver confirmed FEWER hours than agreed with no QR-measured
    // time: the provider must agree (confirm) before it completes
    hoursReducedBy: { type: String, enum: ["receiver", null], default: null },
    escrow: {
      state: { type: String, enum: ["none", "held", "settled", "released"], default: "none" },
      amount: { type: Number, default: 0 },
    },
    resolution: { by: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, outcome: String, note: String, at: Date },
    pointsEligible: { type: Boolean, default: true },
    pointsNote: { type: String },

    linkedCarbonActivity: { type: mongoose.Schema.Types.ObjectId, ref: "CarbonActivity" },

    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, trim: true, maxlength: [500, "Keep the comment under 500 characters"] },
    },

    disputeReason: { type: String, maxlength: [500, "Keep the reason under 500 characters"] },
    cancelReason: { type: String, maxlength: [300, "Keep the reason under 300 characters"] },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

transactionSchema.index({ provider: 1, receiver: 1, createdAt: -1 });

export default mongoose.model("Transaction", transactionSchema);
