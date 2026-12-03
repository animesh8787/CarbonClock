import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { STARTING_CREDITS } from "../config/constants.js";

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: [50, "First name must be under 50 characters"] },
    lastName: { type: String, required: true, trim: true, maxlength: [50, "Last name must be under 50 characters"] },
    // set when an unconfirmed address was signed up for again: the verify link
    // then asks the inbox owner to choose the password (see auth.controller)
    mustChoosePassword: { type: Boolean, default: false, select: false },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    // Length is enforced by validatePassword() in utils/passwordPolicy.js
    // (8+ chars, upper, lower, number, symbol) BEFORE hashing. The schema
    // minimum stays low deliberately: this field stores the bcrypt HASH, and
    // a minlength here would validate the hash, not the plaintext.
    password: { type: String, required: true, select: false },

    // Time banking
    credits: { type: Number, default: STARTING_CREDITS, min: 0 },
    // Credits reserved in escrow for accepted-but-unfinished exchanges (not spendable)
    heldCredits: { type: Number, default: 0, min: 0 },

    // Gamification
    points: { type: Number, default: 0 },
    badges: [{ type: String }],

    // Carbon context
    region: { type: String, default: "IN-PB" }, // needed for EV grid-mix adjustment
    ownsEV: { type: Boolean, default: false },
    // Bumped on password reset / "sign out everywhere": every older login
    // token stops working at once (JWTs are otherwise valid until expiry).
    tokenVersion: { type: Number, default: 0 },
    // Reliability: times this person dropped an exchange they had accepted
    dropouts: { type: Number, default: 0 },

    groups: [{ type: mongoose.Schema.Types.ObjectId, ref: "FriendGroup" }],
    // The circle the user is currently acting in (see utils/activeGroup.js)
    primaryGroup: { type: mongoose.Schema.Types.ObjectId, ref: "FriendGroup" },
    // Hashed ids of the phones/browsers this account signed in from (never the raw id).
    // Two accounts that share a phone can still trade credits, but earn no points together.
    devices: {
      type: [{ hash: String, firstSeen: Date, lastSeen: Date }],
      default: [],
      select: false,
    },
    // Accounts created by `npm run seed:demo` - excluded from admin analytics,
    // removable in one command (`npm run seed:demo -- --remove`)
    isDemo: { type: Boolean, default: false, index: true },
    // Admin moderation: a suspended account can sign in and read, but cannot use the Time Bank
    suspended: {
      at: Date,
      reason: String,
      by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      until: Date, // temporary suspension ends by itself at this time (none = until lifted)
    },

    // Reputation
    servicesProvided: { type: Number, default: 0 },
    servicesReceived: { type: Number, default: 0 },
    ratingSum: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    // Exchanges completed WITH QR proof - unlocks self-reported exchanges (trustPolicy.canSelfReport)
    verifiedExchanges: { type: Number, default: 0 },

    // Email verification
    isVerified: { type: Boolean, default: false },
    verificationTokenHash: { type: String, select: false, index: true, sparse: true },
    verificationTokenExpiresAt: { type: Date, select: false },

    // Password reset
    resetTokenHash: { type: String, select: false, index: true, sparse: true },
    resetTokenExpiresAt: { type: Date, select: false },

    // Profile
    avatarUrl: { type: String, default: null },
  },
  { timestamps: true }
);

userSchema.virtual("fullName").get(function () {
  return `${this.firstName} ${this.lastName}`;
});

userSchema.virtual("rating").get(function () {
  return this.ratingCount ? Number((this.ratingSum / this.ratingCount).toFixed(2)) : null;
});

userSchema.set("toJSON", { virtuals: true });
userSchema.set("toObject", { virtuals: true });

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

export default mongoose.model("User", userSchema);
