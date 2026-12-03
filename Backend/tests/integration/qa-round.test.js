// QA round (29 Nov, afternoon): every confirmed finding of the independent QA
// review, kept as a permanent regression test.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth, waitFor } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const SPOT = { lat: 30.3398, lng: 76.3869, acc: 15 };
const near = (m, acc = 15) => ({ ...SPOT, lat: SPOT.lat + m / 111320, acc });
let devN = 0;
const dev = () => `qa-device-${String(++devN).padStart(12, "0")}`;
const model = async (name) => (await import(`../../src/models/${name}.js`)).default;

const market = async (category = "home_repair", { hours = 1, body = {}, verified = 1 } = {}) => {
  const provider = await makeUser({ verifiedExchanges: verified });
  const group = await makeGroup(provider.user);
  const receiver = await makeUser({ group, verifiedExchanges: verified });
  const l = await api.post("/api/v1/listings").set(auth(provider.token)).send({ title: "QA help", category, estimatedHours: hours });
  assert.equal(l.status, 201, l.body.message);
  const r = await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId: l.body.data._id, hours, ...body });
  assert.equal(r.status, 201, r.body.message);
  const id = r.body.data._id;
  assert.equal((await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token))).status, 200);
  return { provider, receiver, group, id, pDev: dev(), rDev: dev() };
};
const issue = (m, phase) => api.post(`/api/v1/transactions/${m.id}/proof/issue`).set({ ...auth(m.provider.token), "X-Device-Id": m.pDev }).send({ phase, location: SPOT });
const scan = (m, phase, code, loc = near(20)) => api.post(`/api/v1/transactions/${m.id}/proof/scan`).set({ ...auth(m.receiver.token), "X-Device-Id": m.rDev }).send({ phase, code, location: loc });
const age = async (id, min) => (await model("Transaction")).updateOne({ _id: id }, { $set: { "proof.checkIn.at": new Date(Date.now() - min * 60000) } });
const start = async (m) => { const s = await issue(m, "start"); const r = await scan(m, "start", s.body.data.code); assert.equal(r.status, 200, r.body.message); };
const finish = async (m, minutes) => { await age(m.id, minutes); const e = await issue(m, "end"); const r = await scan(m, "end", e.body.data.code); assert.equal(r.status, 200, r.body.message); };
// points are applied by background listeners: wait until the balance stops moving
const settledPoints = async (userId) => {
  const User = await model("User");
  let last = null, stableSince = Date.now();
  for (const end = Date.now() + 10000; Date.now() < end;) {
    const p = (await User.findById(userId).lean()).points;
    if (p !== last) { last = p; stableSince = Date.now(); } else if (Date.now() - stableSince > 1200) return p;
    await new Promise((r) => setTimeout(r, 150));
  }
  return last;
};
const confirm = (m, body = {}) => api.patch(`/api/v1/transactions/${m.id}/confirm`).set(auth(m.receiver.token)).send({ rating: 5, ...body });

test("QA-H1: a time-bank ride's carbon saving follows the measured session, not a typed 300 km / 6 people", async () => {
  const m = await market("ride_share", { body: { distanceKm: 300, participants: 6 } });
  await start(m); await finish(m, 25);
  const c = await confirm(m);
  assert.equal(c.status, 200, c.body.message);
  const act = await (await model("CarbonActivity")).findById(c.body.data.linkedActivityId).lean();
  assert.ok(act.inputs.distanceMetres <= 25 / 60 * 40000 + 1, `recorded ${act.inputs.distanceMetres} m for a 25-minute session`);
  assert.equal(act.inputs.participants, 2);
});

test("QA-H1b: remote help ignores a typed distance and uses the standard avoided commute", async () => {
  const m = await market("digital_help", { body: { distanceKm: 300 } });
  await start(m); await finish(m, 15);
  const c = await confirm(m);
  const act = await (await model("CarbonActivity")).findById(c.body.data.linkedActivityId).lean();
  assert.equal(act.inputs.distanceMetres, 8000);
});

test("QA-H2: confirming with under 15 minutes moves nothing; a normal retry pays exactly once", async () => {
  const User = await model("User");
  const m = await market("home_repair");
  await start(m); await finish(m, 20);
  const before = await User.findById(m.receiver.user._id).lean();
  const bad = await confirm(m, { actualHours: 0.2 });
  assert.equal(bad.status, 400);
  const mid = await User.findById(m.receiver.user._id).lean();
  assert.deepEqual([mid.credits, mid.heldCredits], [before.credits, before.heldCredits]);
  assert.equal((await confirm(m)).status, 200);
  assert.equal((await confirm(m)).status, 400);
  const pay = await (await model("CreditEntry")).countDocuments({ transaction: m.id, kind: "pay" });
  assert.equal(pay, 1);
});

test("QA-H3: a shared ride is split by the people who scanned, and one phone can't vouch for itself", async () => {
  const d = await makeUser(), r = await makeUser();
  const phone = dev();
  const ride = await api.post("/api/v1/carbon/rides").set({ ...auth(d.token), "X-Device-Id": phone }).send({ distanceKm: 12, participants: 6, location: SPOT });
  assert.equal(ride.status, 201, ride.body.message);
  const j = await api.post("/api/v1/carbon/rides/join").set({ ...auth(r.token), "X-Device-Id": phone }).send({ qr: ride.body.data.qr, location: near(10) });
  assert.equal(j.status, 201, j.body.message);
  assert.equal(j.body.data.verified, false, "same phone must not verify");
  assert.equal(j.body.data.activity.inputs.participants, 2, "split by the 2 people who actually scanned");
  const d2 = await makeUser(), r2 = await makeUser();
  const ride2 = await api.post("/api/v1/carbon/rides").set({ ...auth(d2.token), "X-Device-Id": dev() }).send({ distanceKm: 120, participants: 2, location: SPOT });
  const j2 = await api.post("/api/v1/carbon/rides/join").set({ ...auth(r2.token), "X-Device-Id": dev() }).send({ qr: ride2.body.data.qr, location: near(10) });
  assert.equal(j2.body.data.activity.verificationStatus, "unverified", "a long typed distance needs GPS to verify");
});

test("QA-H4: once the session started the receiver can't cancel for a refund - they dispute, credits stay reserved", async () => {
  const m = await market("home_repair", { hours: 3 });
  await start(m); await age(m.id, 170);
  const cx = await api.patch(`/api/v1/transactions/${m.id}/cancel`).set(auth(m.receiver.token)).send({ reason: "changed my mind" });
  assert.equal(cx.status, 400);
  const dp = await api.patch(`/api/v1/transactions/${m.id}/dispute`).set(auth(m.provider.token)).send({ reason: "I worked 3 h" });
  assert.equal(dp.status, 200);
  const u = await (await model("User")).findById(m.receiver.user._id).lean();
  assert.equal(u.heldCredits, 30);
});

test("QA-M5: a receiver cutting self-reported hours needs the provider's agreement", async () => {
  const m = await market("general_assistance", { hours: 4, verified: 3 });
  assert.equal((await api.patch(`/api/v1/transactions/${m.id}/execute`).set(auth(m.provider.token))).status, 200);
  const c = await confirm(m, { actualHours: 0.25 });
  assert.equal(c.status, 200, c.body.message);
  assert.equal(c.body.data.completed, false);
  assert.equal(c.body.data.transaction.hoursReducedBy, "receiver");
  const p = await api.patch(`/api/v1/transactions/${m.id}/confirm`).set(auth(m.provider.token)).send({});
  assert.equal(p.body.data.completed, true, "the provider agreeing completes it");
});

test("QA-M6: an unconfirmed address signed up twice makes the inbox owner choose the password", async () => {
  const email = "contested@test.dev";
  await api.post("/api/v1/auth/register").send({ firstName: "Owner", lastName: "A", email, password: "Owner&Green1!" });
  await api.post("/api/v1/auth/register").send({ firstName: "Squat", lastName: "B", email, password: "Squat&Green1!" });
  const { generateToken } = await import("../../src/utils/tokens.js");
  const { raw, hash } = generateToken();
  await (await model("User")).updateOne({ email }, { verificationTokenHash: hash });
  const v = await api.post("/api/v1/auth/verify-email").send({ token: raw });
  assert.equal(v.status, 200);
  assert.equal(v.body.data.choosePassword, true);
  assert.equal(v.body.data.token, undefined, "no session until a password is chosen");
  for (const password of ["Owner&Green1!", "Squat&Green1!"]) assert.equal((await api.post("/api/v1/auth/login").send({ email, password })).status, 401);
  assert.equal((await api.post("/api/v1/auth/reset-password").send({ token: v.body.data.resetToken, password: "Inbox&Owner9!" })).status, 200);
  assert.equal((await api.post("/api/v1/auth/login").send({ email, password: "Inbox&Owner9!" })).status, 200);
});

test("QA-M8: challenge points are taken back when the entries behind them are undone", async () => {
  const u = await makeUser();
  await makeGroup(u.user);
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push((await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "food", subtype: "veg_thali", servings: 1 })).body.data._id);
  await api.get("/api/v1/challenges").set(auth(u.token));
  for (const id of ids) await api.patch(`/api/v1/carbon/activities/${id}/reverse`).set(auth(u.token)).send({ reason: "qa" });
  await api.get("/api/v1/challenges").set(auth(u.token));
  const User = await model("User");
  // awards and take-backs are applied by background listeners: wait for them to settle
  const ok = await waitFor(async () => (await User.findById(u.user._id).lean()).points === 0, { timeout: 10000 });
  assert.ok(ok, `points left: ${(await User.findById(u.user._id).lean()).points}`);
});

test("QA-M9/L13: one entry can't top the footprint board; back-dated entries don't make a streak", async () => {
  const a = await makeUser();
  const g = await makeGroup(a.user);
  const b = await makeUser({ group: g });
  await api.post("/api/v1/carbon/activities").set(auth(a.token)).send({ domain: "transportation", subtype: "walk_cycle", distanceKm: 1 });
  for (let d = 0; d < 7; d++) await api.post("/api/v1/carbon/activities").set(auth(b.token)).send({ domain: "food", subtype: "veg_thali", servings: 1, occurredAt: new Date(Date.now() - d * 86400000).toISOString() });
  const { absoluteBoard } = await import("../../src/services/gamification/leaderboardService.js");
  const board = await absoluteBoard(g._id);
  assert.ok(board.every((r) => r.noData), "nobody has 7 real logging days yet");
  const s = await api.get("/api/v1/carbon/summary").set(auth(b.token));
  if (s.status === 200) assert.equal(s.body.data.engagement.streakDays, 1);
});

test("QA-M10: the provider can't freeze the receiver's credits with a dispute before the session starts", async () => {
  const m = await market("home_repair");
  assert.equal((await api.patch(`/api/v1/transactions/${m.id}/dispute`).set(auth(m.provider.token)).send({ reason: "x" })).status, 400);
  assert.equal((await api.patch(`/api/v1/transactions/${m.id}/cancel`).set(auth(m.receiver.token)).send({})).status, 200);
});

test("QA-L14/L15: undoing a 0-point entry costs nothing; the new-partner bonus is paid", async () => {
  const u = await makeUser();
  const PL = await model("PointsLedger");
  const ids = [];
  for (let i = 0; i < 12; i++) ids.push((await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "food", subtype: "veg_thali", servings: 1 })).body.data._id);
  await waitFor(async () => (await PL.countDocuments({ user: u.user._id })) >= 1);
  const last = ids.at(-1);
  const before = await settledPoints(u.user._id);
  const hadAward = await PL.exists({ user: u.user._id, refId: last, points: { $gt: 0 } });
  await api.patch(`/api/v1/carbon/activities/${last}/reverse`).set(auth(u.token)).send({});
  const afterPts = await settledPoints(u.user._id);
  if (!hadAward) assert.equal(afterPts, before, "an entry that earned nothing costs nothing to undo");
  const m = await market("home_repair");
  await start(m); await finish(m, 30);
  await confirm(m);
  const bonus = await waitFor(() => PL.exists({ user: m.provider.user._id, reason: /new group member/ }));
  assert.ok(bonus, "first exchange with a new partner pays the bonus");
});

test("QA-L18/L21/L17: emails hidden from exchange lists; claimed accuracy can't stretch 'together'; cancelled help posts close", async () => {
  const m = await market("home_repair");
  const list = await api.get("/api/v1/transactions").set(auth(m.receiver.token));
  assert.ok(!JSON.stringify(list.body).includes("@test.dev"));
  const s = await issue(m, "start");
  const far = await scan(m, "start", s.body.data.code, near(350, 1e9));
  assert.equal(far.status, 200);
  assert.notEqual(far.body.data?.transaction?.proof?.checkIn?.colocated, true);
  const { colocated } = await import("../../src/services/verification/geoVerify.js");
  assert.equal(colocated(SPOT, near(350, 1e9)).ok, false);
  const owner = await makeUser(), g = await makeGroup(owner.user), helper = await makeUser({ group: g });
  const post = await api.post("/api/v1/help-requests").set(auth(owner.token)).send({ title: "Fix my cycle", category: "home_repair", hours: 1, deadline: new Date(Date.now() + 86400000).toISOString() });
  assert.equal(post.status, 201, post.body.message);
  const take = await api.post(`/api/v1/help-requests/${post.body.data._id}/accept`).set(auth(helper.token));
  assert.equal(take.status, 200, take.body.message);
  const txnId = take.body.data.transaction?._id || take.body.data.transactionId || take.body.data._id;
  await api.patch(`/api/v1/transactions/${txnId}/cancel`).set(auth(owner.token)).send({ reason: "found someone" });
  const HR = await model("HelpRequest");
  assert.equal((await HR.findById(post.body.data._id).lean()).status, "CANCELLED");
});

test("QA-L19/L23/E: junk listing hours and invisible names refused; parallel requests make one", async () => {
  const u = await makeUser(); await makeGroup(u.user);
  for (const estimatedHours of [0, "abc"]) assert.equal((await api.post("/api/v1/listings").set(auth(u.token)).send({ title: "x", category: "home_repair", estimatedHours })).status, 400);
  assert.equal((await api.post("/api/v1/auth/register").send({ firstName: "​​", lastName: "‮evil", email: "inv@test.dev", password: "Gr33n&Leaves!" })).status, 400);
  const p = await makeUser(), g = await makeGroup(p.user), r = await makeUser({ group: g });
  const l = await api.post("/api/v1/listings").set(auth(p.token)).send({ title: "Quick", category: "home_repair", estimatedHours: 0.25 });
  const all = await Promise.all(Array.from({ length: 8 }, () => api.post("/api/v1/transactions").set(auth(r.token)).send({ listingId: l.body.data._id, hours: 0.25 })));
  assert.equal(all.filter((x) => x.status === 201).length, 1, all.map((x) => x.status).join(","));
});
