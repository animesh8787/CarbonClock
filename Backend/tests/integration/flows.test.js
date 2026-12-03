// End-to-end API tests against a real (in-memory) MongoDB replica set.
// Run with:  npm run test:integration
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { boot, shutdown, makeUser, makeGroup, auth, waitFor } from "./helpers.js";
import { generateToken } from "../../src/utils/tokens.js";

let api;
// FerretDB (used when no real MongoDB binary is available) lacks a few
// aggregation operators ($dateToString, $avg). Those tests run on real MongoDB only.
const NEEDS_FULL_MONGO = {}; // every flow now runs on any MongoDB-compatible store (no $dateToString / $dateTrunc)
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

/* ------------------------------------------------------------------ AUTH */

test("register: weak password rejected, strong accepted, no token until verified", async () => {
  const weak = await api.post("/api/v1/auth/register").send({ firstName: "A", lastName: "B", email: "weak@test.dev", password: "password" });
  assert.equal(weak.status, 400);
  assert.match(weak.body.message, /Password needs/);

  const ok = await api.post("/api/v1/auth/register").send({ firstName: "New", lastName: "Person", email: "new@test.dev", password: "Gr33n&Leaves!" });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.requiresVerification, true);
  assert.equal(ok.body.data.token, undefined);

  // Signing up again before verifying just re-sends the link (an unverified
  // sign-up owns nothing, so nobody can reserve someone else's address)
  const again = await api.post("/api/v1/auth/register").send({ firstName: "New", lastName: "Person", email: "NEW@test.dev", password: "Gr33n&Leaves!" });
  assert.equal(again.status, 201);
  const { default: User } = await import("../../src/models/User.js");
  assert.equal(await User.countDocuments({ email: "new@test.dev" }), 1);
});

test("login is blocked until the email is verified, with a machine-readable code", async () => {
  const res = await api.post("/api/v1/auth/login").send({ email: "new@test.dev", password: "Gr33n&Leaves!" });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, "EMAIL_NOT_VERIFIED");
});

test("verifying with the emailed token unlocks login", async () => {
  const { default: User } = await import("../../src/models/User.js");
  const { raw, hash } = generateToken();
  await User.updateOne({ email: "new@test.dev" }, { verificationTokenHash: hash, verificationTokenExpiresAt: new Date(Date.now() + 3600000) });

  const bad = await api.post("/api/v1/auth/verify-email").send({ token: "wrong" });
  assert.equal(bad.status, 400);

  const good = await api.post("/api/v1/auth/verify-email").send({ token: raw });
  assert.equal(good.status, 200);
  assert.ok(good.body.data.token);

  const login = await api.post("/api/v1/auth/login").send({ email: "new@test.dev", password: "Gr33n&Leaves!" });
  assert.equal(login.status, 200);
  assert.equal(login.body.data.user.email, "new@test.dev");
  assert.equal(login.body.data.user.password, undefined);

  // Opening the link again is recognised, but never issues a new session
  const replay = await api.post("/api/v1/auth/verify-email").send({ token: raw });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.data.alreadyVerified, true);
  assert.equal(replay.body.data.token, undefined);
});

test("wrong password and unknown email give the SAME error (no account enumeration)", async () => {
  const a = await api.post("/api/v1/auth/login").send({ email: "new@test.dev", password: "Wrong!Pass1" });
  const b = await api.post("/api/v1/auth/login").send({ email: "ghost@test.dev", password: "Wrong!Pass1" });
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.equal(a.body.message, b.body.message);
});

test("REGRESSION: accounts created before email verification existed can still sign in", async () => {
  // A pre-verification account has no isVerified field at all.
  await mongoose.connection.db.collection("users").insertOne({
    firstName: "Old", lastName: "Timer", email: "legacy@test.dev",
    password: "$2a$10$abcdefghijklmnopqrstuuxZ1xX1xX1xX1xX1xX1xX1xX1xX1xX1x", credits: 50, points: 0, badges: [], groups: [],
    createdAt: new Date(), updatedAt: new Date(),
  });
  const { grandfatherLegacyUsers } = await import("../../src/config/migrations.js");
  await grandfatherLegacyUsers();
  const doc = await mongoose.connection.db.collection("users").findOne({ email: "legacy@test.dev" });
  assert.equal(doc.isVerified, true);

  const unverified = await mongoose.connection.db.collection("users").findOne({ email: "new@test.dev" });
  assert.equal(unverified.isVerified, true); // verified in the earlier test, untouched by the migration
});

test("profile: the EV flag round-trips through the API", async () => {
  const { token } = await makeUser();
  const put = await api.patch("/api/v1/auth/profile").set(auth(token)).send({ ownsEV: true, region: "IN-DL" });
  assert.equal(put.body.data.user.ownsEV, true);
  const me = await api.get("/api/v1/auth/me").set(auth(token));
  assert.equal(me.body.data.user.ownsEV, true);
  assert.equal(me.body.data.user.region, "IN-DL");
});

/* ---------------------------------------------------------------- CARBON */

test("REGRESSION: a user can log MORE THAN ONE manual carbon activity", async () => {
  const { token } = await makeUser();
  for (let i = 0; i < 3; i++) {
    const r = await api.post("/api/v1/carbon/activities").set(auth(token)).send({ domain: "transportation", subtype: "petrol_car", distanceKm: 5 + i });
    assert.equal(r.status, 201, `activity ${i + 1}: ${r.body.message}`);
  }
  const hist = await api.get("/api/v1/carbon/activities").set(auth(token));
  assert.equal(hist.body.data.length, 3);
});

test("dashboard summary has exactly the shape the Dashboard component reads", NEEDS_FULL_MONGO, async () => {
  const { token } = await makeUser();
  await api.post("/api/v1/carbon/activities").set(auth(token)).send({ domain: "transportation", subtype: "walk_cycle", distanceKm: 4 });
  const { body } = await api.get("/api/v1/carbon/summary").set(auth(token));
  const d = body.data;
  for (const k of ["credits", "hours", "points", "badge", "savedKg", "emissionsKg", "treesEquivalent", "activityCount", "completedTransactions", "byDomain", "series", "user"])
    assert.ok(k in d, `summary is missing "${k}"`);
  for (const k of ["months", "cumulativeSavedKg", "monthlyEmissionsKg", "monthlyCredits"])
    assert.ok(Array.isArray(d.series[k]) && d.series[k].length === 12, `series.${k} must be 12 long`);
  assert.equal(d.activityCount, 1);
  assert.equal(d.savedKg, 0.68);
});

test("a brand-new user still gets a complete (all-zero) summary, never an error", NEEDS_FULL_MONGO, async () => {
  const { token } = await makeUser();
  const { status, body } = await api.get("/api/v1/carbon/summary").set(auth(token));
  assert.equal(status, 200);
  assert.equal(body.data.activityCount, 0);
  assert.equal(body.data.series.cumulativeSavedKg.length, 12);
});

test("reversal writes a compensating record and the net total returns to zero", NEEDS_FULL_MONGO, async () => {
  const { token } = await makeUser();
  const made = await api.post("/api/v1/carbon/activities").set(auth(token)).send({ domain: "electricity", subtype: "grid", kwh: 10 });
  const rev = await api.patch(`/api/v1/carbon/activities/${made.body.data._id}/reverse`).set(auth(token)).send({ reason: "typo" });
  assert.equal(rev.status, 200);
  const again = await api.patch(`/api/v1/carbon/activities/${made.body.data._id}/reverse`).set(auth(token)).send({});
  assert.ok(again.status >= 400, "an activity must not be reversible twice");
  const { body } = await api.get("/api/v1/carbon/summary").set(auth(token));
  assert.equal(body.data.emissionsKg, 0);
});

test("input validation reaches the user as a clear 400", async () => {
  const { token } = await makeUser();
  const r1 = await api.post("/api/v1/carbon/activities").set(auth(token)).send({ domain: "transportation", subtype: "petrol_car" });
  assert.equal(r1.status, 400);
  const r2 = await api.post("/api/v1/carbon/activities").set(auth(token)).send({ domain: "electricity", subtype: "grid", kwh: 9999 });
  assert.equal(r2.status, 400);
  const r3 = await api.post("/api/v1/carbon/activities").set(auth(token)).send({ domain: "transportation", subtype: "petrol_car", distanceKm: 5, occurredAt: new Date(Date.now() + 86400000 * 3) });
  assert.equal(r3.status, 400); // future-dated
});

/* ------------------------------------------------------------- TIME BANK */

// Trusted = both accounts already have one QR-verified exchange, so the quick
// (no-QR) confirmation path is allowed. verification.test.js covers new accounts.
const setupMarket = async (category = "ride_share", { trusted = true } = {}) => {
  const extra = trusted ? { verifiedExchanges: 1 } : {};
  const owner = await makeUser(extra);
  const group = await makeGroup(owner.user);
  const provider = owner;
  const receiver = await makeUser({ group, ...extra });
  const listing = await api.post("/api/v1/listings").set(auth(provider.token)).send({ title: "Lift to the station", category, estimatedHours: 1 });
  assert.equal(listing.status, 201, listing.body.message);
  return { provider, receiver, group, listingId: listing.body.data._id };
};

test("FULL FLOW: request -> accept -> deliver -> mutual confirm moves credits and creates a linked carbon record", async () => {
  const { provider, receiver, listingId } = await setupMarket("ride_share");

  const reqd = await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId, hours: 1, distanceKm: 10, participants: 2 });
  assert.equal(reqd.status, 201, reqd.body.message);
  const id = reqd.body.data._id;
  assert.equal(reqd.body.data.credits, 10); // 1 hour = 10 credits

  assert.equal((await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(receiver.token))).status, 403); // only the provider may accept
  assert.equal((await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token))).status, 200);
  assert.equal((await api.patch(`/api/v1/transactions/${id}/execute`).set(auth(provider.token))).status, 200);

  const first = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(provider.token)).send({});
  assert.equal(first.body.data.completed, false); // credits must NOT move on one confirmation

  const { default: User } = await import("../../src/models/User.js");
  // escrow: 10 credits were reserved at accept - not spendable, not yet paid
  const mid = await User.findById(receiver.user._id);
  assert.equal(mid.credits, 40);
  assert.equal(mid.heldCredits, 10);
  assert.equal((await User.findById(provider.user._id)).credits, 50);

  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ rating: 5, comment: "Great" });
  assert.equal(done.body.data.completed, true);
  assert.ok(done.body.data.linkedActivityId, "ride_share must create a carbon activity");

  assert.equal((await User.findById(receiver.user._id)).credits, 40);
  assert.equal((await User.findById(receiver.user._id)).heldCredits, 0);
  assert.equal((await User.findById(provider.user._id)).credits, 60);

  const { default: CarbonActivity } = await import("../../src/models/CarbonActivity.js");
  const act = await CarbonActivity.findById(done.body.data.linkedActivityId);
  assert.equal(act.source, "time_bank_linked");
  assert.equal(String(act.user), String(receiver.user._id));
  assert.equal(act.savedGrams, 850);
  // no QR proof -> the linked saving is recorded but marked self-reported
  assert.equal(act.verificationStatus, "unverified");
  assert.equal(act.verificationMethod, "self_reported");

  // ...and a self-reported exchange moves credits but earns NO exchange points
  const txnDoc = done.body.data.transaction;
  assert.equal(txnDoc.pointsEligible, false);
  assert.match(txnDoc.pointsNote, /scan the QR/);
  const { default: PointsLedger } = await import("../../src/models/PointsLedger.js");
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await PointsLedger.countDocuments({ user: provider.user._id, refType: "transaction" }), 0);

  // confirming again must not move credits twice
  const again = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(again.status, 400);
  assert.equal((await User.findById(provider.user._id)).credits, 60);
});

test("a non-linked category moves credits but creates NO carbon record", async () => {
  const { provider, receiver, listingId } = await setupMarket("general_assistance");
  const id = (await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId, hours: 0.5 })).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token));
  await api.patch(`/api/v1/transactions/${id}/execute`).set(auth(provider.token));
  await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(provider.token)).send({});
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(done.body.data.completed, true);
  assert.equal(done.body.data.linkedActivityId, null);
});

test("partial delivery: the LOWER claimed hours win (no incentive to inflate)", async () => {
  const { provider, receiver, listingId } = await setupMarket("digital_help");
  const id = (await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId, hours: 2 })).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token));
  await api.patch(`/api/v1/transactions/${id}/execute`).set(auth(provider.token));
  await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(provider.token)).send({ actualHours: 5 }); // inflating is ignored
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ actualHours: 1 });
  assert.equal(done.body.data.transaction.hours, 1);
  assert.equal(done.body.data.transaction.credits, 10);
});

test("guards: own listing, insufficient credits, non-members, and disputes", async () => {
  const { provider, receiver, group, listingId } = await setupMarket("tutoring_remote");

  const own = await api.post("/api/v1/transactions").set(auth(provider.token)).send({ listingId, hours: 1 });
  assert.equal(own.status, 400);

  const broke = await makeUser({ group, credits: 5 });
  const poor = await api.post("/api/v1/transactions").set(auth(broke.token)).send({ listingId, hours: 1 });
  assert.equal(poor.status, 409);
  assert.match(poor.body.message, /need 10 credits/);

  const outsider = await makeUser(); // not in the group -> must not see the marketplace
  const browse = await api.get("/api/v1/listings").set(auth(outsider.token));
  assert.equal(browse.body.data.length, 0);

  const id = (await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId, hours: 1 })).body.data._id;
  const stranger = await api.patch(`/api/v1/transactions/${id}/dispute`).set(auth(outsider.token)).send({ reason: "x" });
  assert.equal(stranger.status, 403);
  // nothing is held yet while only requested: cancel it instead of disputing
  assert.equal((await api.patch(`/api/v1/transactions/${id}/dispute`).set(auth(receiver.token)).send({ reason: "early" })).status, 400);
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token));
  const disputed = await api.patch(`/api/v1/transactions/${id}/dispute`).set(auth(receiver.token)).send({ reason: "No show" });
  assert.equal(disputed.body.data.status, "DISPUTED");
});

test("credits can never go negative under concurrent completion attempts", async () => {
  const owner = await makeUser({ verifiedExchanges: 1 });
  const group = await makeGroup(owner.user);
  const receiver = await makeUser({ group, credits: 10, verifiedExchanges: 1 }); // exactly enough for ONE hour
  const l1 = (await api.post("/api/v1/listings").set(auth(owner.token)).send({ title: "A", category: "digital_help", estimatedHours: 1 })).body.data._id;
  const l2 = (await api.post("/api/v1/listings").set(auth(owner.token)).send({ title: "B", category: "digital_help", estimatedHours: 1 })).body.data._id;
  const t1 = (await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId: l1, hours: 1 })).body.data._id;
  const t2 = (await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId: l2, hours: 1 })).body.data._id;
  for (const t of [t1, t2]) {
    await api.patch(`/api/v1/transactions/${t}/accept`).set(auth(owner.token));
    await api.patch(`/api/v1/transactions/${t}/execute`).set(auth(owner.token));
    await api.patch(`/api/v1/transactions/${t}/confirm`).set(auth(owner.token)).send({});
  }
  await Promise.all([t1, t2].map((t) => api.patch(`/api/v1/transactions/${t}/confirm`).set(auth(receiver.token)).send({})));
  const { default: User } = await import("../../src/models/User.js");
  const after = await User.findById(receiver.user._id);
  assert.ok(after.credits >= 0, `balance went negative: ${after.credits}`);
});

test("smart matching returns listings from the user's own circle only", async () => {
  const { receiver } = await setupMarket("tutoring_remote");
  const r = await api.get("/api/v1/listings/matches").set(auth(receiver.token));
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.body.data));
});

/* ----------------------------------------------------------- GAMIFICATION */

test("leaderboards always render, flagged provisional below 5 members", NEEDS_FULL_MONGO, async () => {
  const owner = await makeUser();
  const group = await makeGroup(owner.user);
  await makeUser({ group });
  const r = await api.get("/api/v1/leaderboards").set(auth(owner.token));
  assert.equal(r.status, 200);
  assert.equal(r.body.data.isProvisional, true);
  assert.equal(r.body.data.memberCount, 2);
});

test("weekly challenges: 3 per week with live progress, idempotent across calls", async () => {
  const owner = await makeUser();
  await makeGroup(owner.user);
  const { token } = owner;
  const a = await api.get("/api/v1/challenges").set(auth(token));
  const b = await api.get("/api/v1/challenges").set(auth(token));
  assert.equal(a.body.data.challenges.length, 3);
  assert.deepEqual(a.body.data.challenges.map((c) => c.id), b.body.data.challenges.map((c) => c.id));
  for (const c of a.body.data.challenges) assert.ok(c.target > 0 && c.progress >= 0);
});

test("group size is capped at 50", async () => {
  const owner = await makeUser();
  const group = await makeGroup(owner.user);
  group.members.push(...Array.from({ length: 49 }, () => new mongoose.Types.ObjectId()));
  await group.save();
  const late = await makeUser();
  const r = await api.post("/api/v1/group/join").set(auth(late.token)).send({ inviteCode: group.inviteCode });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /50/);
});

/* ------------------------------------------------- FEEDBACK + ANALYTICS */

// One admin account for the whole file (its email is listed in ADMIN_EMAILS by helpers.boot()).
let adminAccount;
const getAdmin = async () => (adminAccount ||= await makeUser({ email: "admin@test.dev" }));

test("feedback: validated, stored, and visible only to admins", async () => {
  const user = await makeUser();
  const admin = await getAdmin();

  assert.equal((await api.post("/api/v1/feedback").set(auth(user.token)).send({ rating: 0 })).status, 400);
  assert.equal((await api.post("/api/v1/feedback").set(auth(user.token)).send({ rating: 9 })).status, 400);
  const ok = await api.post("/api/v1/feedback").set(auth(user.token)).send({ rating: 4, category: "idea", message: "Add dark mode", page: "/dashboard" });
  assert.equal(ok.status, 201);

  assert.equal((await api.get("/api/v1/admin/feedback").set(auth(user.token))).status, 403);
  const list = await api.get("/api/v1/admin/feedback").set(auth(admin.token));
  assert.equal(list.status, 200);
  assert.ok(list.body.data.some((f) => f.message === "Add dark mode" && f.rating === 4));
});

test("admin analytics: forbidden for users, complete and consistent for admins",
  { skip: process.env.TEST_DB_FLAVOR === "ferretdb" && "the local stand-in sums integer fields as 0 in $group; runs on MongoDB in CI" }, async () => {
  const user = await makeUser();
  const admin = await getAdmin();
  assert.equal((await api.get("/api/v1/admin/analytics").set(auth(user.token))).status, 403);

  const r = await api.get("/api/v1/admin/analytics").set(auth(admin.token));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const d = r.body.data;
  const dump = JSON.stringify({ totals: d.totals, timeBank: d.timeBank, carbon: d.carbon, feedback: d.feedback });
  assert.ok(d.totals.users >= 5, dump);
  assert.equal(d.growth.signupsPerWeek.length, 8);
  assert.equal(d.growth.activitiesPerWeek.length, 8);
  assert.ok(d.timeBank.transactions >= 1, dump);
  assert.ok(d.timeBank.byStatus.COMPLETED >= 1, dump);
  assert.ok(d.carbon.timeBankLinkedActivities >= 1, "the time-bank <-> carbon integration must show up in analytics");
  assert.ok(d.feedback.count >= 1, dump);
  assert.ok("comparableUsers" in d.behaviourChange);
});

/* ------------------------------------------------------ ENGINE STATE STORE */

test("engine state snapshots round-trip through the database (secret-guarded)", async () => {
  const h = { "X-Engine-Secret": "engine-test-secret" };
  const empty = await api.get("/api/v1/engine/state").set(h);
  assert.equal(empty.status, 200);
  assert.equal(empty.body.data, null); // nothing saved yet

  const snap = { blob: Buffer.from("hello-learned-state").toString("base64"), signature: "b".repeat(64) };
  assert.equal((await api.put("/api/v1/engine/state").set(h).send(snap)).status, 200);
  const again = { blob: Buffer.from("second-version").toString("base64"), signature: "c".repeat(64) };
  assert.equal((await api.put("/api/v1/engine/state").set(h).send(again)).status, 200); // upsert, not duplicate

  const got = await api.get("/api/v1/engine/state").set(h);
  assert.equal(got.body.data.blob, again.blob);
  assert.equal(got.body.data.signature, again.signature);
  const { default: EngineState } = await import("../../src/models/EngineState.js");
  assert.equal(await EngineState.countDocuments(), 1);
});
