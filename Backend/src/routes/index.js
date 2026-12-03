import express from "express";
import { protect } from "../middleware/auth.js";

import * as auth from "../controllers/auth.controller.js";
import * as listing from "../controllers/listing.controller.js";
import * as txn from "../controllers/transaction.controller.js";
import * as help from "../controllers/helpRequest.controller.js";
import * as carbon from "../controllers/carbon.controller.js";
import * as game from "../controllers/gamification.controller.js";
import * as insights from "../controllers/insights.controller.js";
import * as profile from "../controllers/profile.controller.js";
import { submitContact } from "../controllers/contact.controller.js";
import { previewEstimate } from "../controllers/recommendationPreview.controller.js";
import { requireEngineSecret } from "../middleware/engineAuth.js";
import { getChallenges } from "../controllers/challenge.controller.js";
import { uploadAvatar } from "../middleware/upload.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { requireAdmin, notSuspended } from "../middleware/admin.js";
import { getEngineState, putEngineState } from "../controllers/engineState.controller.js";
import { submitFeedback } from "../controllers/feedback.controller.js";
import * as admin from "../controllers/admin.controller.js";

const router = express.Router();

/* ---- Auth ----
   Login and registration are rate limited per IP. Without this, an attacker
   can script unlimited password guesses against a known email address - the
   single most common real-world attack on an app like this. The contact form
   already had limiting; auth did not. */
// Per ACCOUNT (+ IP): 10 tries per 15 min stops password guessing on one account,
// while a whole campus behind one IP can still sign in...
const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many sign-in attempts for this account. Please wait a few minutes and try again.",
  keyBy: (req, ip) => `${ip}|${String(req.body?.email || "").trim().toLowerCase()}`,
});
// Invite codes: 20 tries per 15 min per account makes guessing codes impractical
const joinRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many invite-code attempts. Please wait a few minutes.",
  keyBy: (req, ip) => `${ip}|${req.user?._id || ""}`,
});
// Per ACCOUNT alone (whatever IP the request claims): 30 tries per 15 min, so
// guessing one password stays slow even where the client IP can't be trusted.
const loginAccountCeiling = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many sign-in attempts for this account. Please wait a few minutes and try again.",
  keyBy: (req) => `acct|${String(req.body?.email || "").trim().toLowerCase()}`,
});
// ...and a generous per-IP ceiling still blocks credential-stuffing across many accounts.
const loginIpCeiling = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: "Too many sign-in attempts from this network. Please try again shortly.",
});
const registerRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 40, // a class signing up together on campus Wi-Fi shares one IP
  message: "Too many accounts created from this network. Please try again later.",
});
const resetRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 6,
  message: "Too many password reset requests. Please wait a few minutes.",
});

// Token pages (verify / reset): 30 tries per 15 min per IP - plenty for a
// real person, useless for guessing.
const tokenRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many attempts with this link. Please wait a few minutes.",
});
// Logging: generous for real use (a busy day is ~20 entries), but scripts
// can't flood the database or the points table.
const logRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: "That's a lot of entries in one hour - please wait a little before logging more.",
  keyBy: (req, ip) => String(req.user?._id || ip),
});
const insightFeedbackLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: "Thanks - you've rated a lot of tips this hour. Try again later.",
  keyBy: (req, ip) => String(req.user?._id || ip),
});

router.post("/auth/register", registerRateLimit, auth.register);
router.post("/auth/login", loginIpCeiling, loginAccountCeiling, loginRateLimit, auth.login);
router.post("/auth/verify-email", tokenRateLimit, auth.verifyEmail);
router.post("/auth/resend-verification", resetRateLimit, auth.resendVerification);
router.post("/auth/forgot-password", resetRateLimit, auth.forgotPassword);
router.post("/auth/reset-password", tokenRateLimit, auth.resetPassword);
router.get("/auth/me", protect, auth.me);
router.post("/auth/logout-all", protect, auth.logoutAll);
router.patch("/auth/profile", protect, auth.updateProfile);

/* ---- Profile (avatar) ---- */
router.post("/profile/avatar", protect, uploadAvatar, profile.uploadUserAvatar);
router.delete("/profile/avatar", protect, profile.deleteUserAvatar);

/* ---- Contact ---- */
const contactRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many messages sent. Please try again in a little while.",
});
router.post("/contact", contactRateLimit, submitContact);

/* ---- In-app feedback (users) + usage analytics (admins) ---- */
const feedbackRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 12,
  message: "You have sent a lot of feedback recently - thank you! Please try again later.",
  // per person, not per network: a whole campus shares one IP
  keyBy: (req, ip) => String(req.user?._id || ip),
});
router.post("/feedback", protect, feedbackRateLimit, submitFeedback);
router.get("/admin/analytics", protect, requireAdmin, admin.analytics);
router.get("/admin/feedback", protect, requireAdmin, admin.listFeedback);

/* ---- Service listings ---- */
router.post("/listings", protect, notSuspended, listing.createListing);
router.get("/listings", protect, listing.browseListings);
router.delete("/listings/:id", protect, listing.deleteListing);
router.get("/listings/matches", protect, listing.matchedListings);

/* ---- Transactions (time banking state machine) ---- */
router.get("/transactions", protect, txn.list);
router.post("/transactions", protect, notSuspended, txn.request);
router.patch("/transactions/:id/accept", protect, notSuspended, txn.accept);
router.patch("/transactions/:id/execute", protect, notSuspended, txn.execute);
router.patch("/transactions/:id/confirm", protect, notSuspended, txn.confirm);
router.patch("/transactions/:id/dispute", protect, txn.dispute);
router.patch("/transactions/:id/cancel", protect, txn.cancel);
router.patch("/transactions/:id/extend", protect, notSuspended, txn.extend);

/* ---- Ask for help (need-first posts with a deadline) ---- */
const helpLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: "Too many help posts or accepts this hour - please try again later.",
  keyBy: (req, ip) => String(req.user?._id || ip),
});
router.get("/help-requests", protect, help.list);
router.post("/help-requests", protect, notSuspended, helpLimit, help.create);
router.post("/help-requests/:id/accept", protect, notSuspended, helpLimit, help.accept);
router.patch("/help-requests/:id/cancel", protect, help.cancel);
/* Proof of service: rotating QR check-in/out + GPS trip evidence */
router.post("/transactions/:id/proof/issue", protect, notSuspended, txn.issueProof);
router.post("/transactions/:id/proof/scan", protect, notSuspended, txn.scanProof);
router.post("/transactions/:id/proof/trace", protect, txn.submitTrace);
router.post("/transactions/scan", protect, notSuspended, txn.scanAny);
router.get("/credits/statement", protect, txn.creditStatement);
router.get("/admin/disputes", protect, requireAdmin, txn.listDisputes);
router.post("/admin/transactions/:id/resolve", protect, requireAdmin, txn.resolveDispute);
router.get("/admin/risk", protect, requireAdmin, admin.riskSignals);
router.get("/admin/audit", protect, requireAdmin, admin.auditLog);
router.post("/admin/users/:id/suspend", protect, requireAdmin, admin.suspendUser);
router.post("/admin/users/:id/unsuspend", protect, requireAdmin, admin.unsuspendUser);

/* ---- Carbon tracking ---- */
router.post("/carbon/activities", protect, logRateLimit, carbon.logActivity);
router.get("/carbon/summary", protect, carbon.summary);
router.get("/carbon/compare", protect, carbon.compare);
router.get("/carbon/activities", protect, carbon.history);
router.patch("/carbon/activities/:id/reverse", protect, carbon.reverse);
router.post("/carbon/rides", protect, logRateLimit, carbon.rideStart);
router.post("/carbon/rides/join", protect, logRateLimit, carbon.rideJoin);
router.post("/carbon/rides/:id/code", protect, carbon.rideCode);
router.get("/carbon/rides/:id", protect, carbon.rideStatus);

/* ---- Gamification and groups ---- */
router.get("/leaderboards", protect, game.leaderboards);
router.get("/points", protect, game.myPoints);
router.get("/group", protect, game.myGroup);
router.post("/group/join", protect, joinRateLimit, game.joinGroup);
router.post("/groups/:id/primary", protect, game.setPrimaryGroup);
router.get("/groups", protect, game.myGroups);
router.post("/groups", protect, game.createGroup);
router.post("/groups/:id/leave", protect, game.leaveGroup);

/* ---- AI Insights (rule-based recommendation engine) ---- */
router.get("/insights", protect, insights.getInsights);
router.post("/insights/feedback", protect, insightFeedbackLimit, insights.submitFeedback);

/* ---- Weekly challenges ---- */
router.get("/challenges", protect, getChallenges);

/* ---- Recommendation engine integration contract (service-to-service) ---- */
router.post("/recommendations/preview", requireEngineSecret, previewEstimate);
/* Engine learned-state snapshots (service-to-service, secret-guarded) */
router.get("/engine/state", requireEngineSecret, getEngineState);
router.put("/engine/state", requireEngineSecret, putEngineState);

export default router;
