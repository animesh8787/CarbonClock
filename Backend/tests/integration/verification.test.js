// Proof-of-service and anti-cheating tests against a real database.
// Run with:  npm run test:integration
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth, waitFor } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const PATIALA = { lat: 30.3398, lng: 76.3869, acc: 15 }; // Thapar campus
const nearby = (p, metres) => ({ ...p, lat: p.lat + metres / 111320 });

/** A synthetic phone trace moving north at `kmh` for `minutes`, one fix every 10 s. */
const trace = ({ start = PATIALA, kmh = 30, minutes = 20, t0 = Date.now() - minutes * 60000 } = {}) => {
  const pts = [];
  const steps = (minutes * 60) / 10;
  const metresPerStep = (kmh * 1000) / 360;
  for (let i = 0; i <= steps; i++) {
    pts.push({ lat: start.lat + (i * metresPerStep) / 111320, lng: start.lng, t: t0 + i * 10000, acc: 12 });
  }
  return pts;
};

const market = async (category, { trusted = false } = {}) => {
  const extra = trusted ? { verifiedExchanges: 1 } : {};
  const provider = await makeUser(extra);
  const group = await makeGroup(provider.user);
  const receiver = await makeUser({ group, ...extra });
  const l = await api.post("/api/v1/listings").set(auth(provider.token)).send({ title: `${category} help`, category, estimatedHours: 2 });
  assert.equal(l.status, 201, l.body.message);
  const r = await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId: l.body.data._id, hours: 2, distanceKm: 10, participants: 2 });
  assert.equal(r.status, 201, r.body.message);
  const id = r.body.data._id;
  assert.equal((await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token))).status, 200);
  return { provider, receiver, group, id };
};

// Each person's own phone: the app always sends its install id
const phoneOf = (token) => `phone-${token.slice(-24).replace(/[^A-Za-z0-9-]/g, "x")}`;
const issue = (token, id, phase, location) =>
  api.post(`/api/v1/transactions/${id}/proof/issue`).set({ ...auth(token), "X-Device-Id": phoneOf(token) }).send({ phase, location });
const scan = (token, id, phase, code, location) =>
  api.post(`/api/v1/transactions/${id}/proof/scan`).set({ ...auth(token), "X-Device-Id": phoneOf(token) }).send({ phase, code, location });
/** Real sessions last a while; tests move the start back instead of waiting. */
const ageSession = async (id, minutes = 30) => {
  const { default: Transaction } = await import("../../src/models/Transaction.js");
  await Transaction.updateOne({ _id: id }, { $set: { "proof.checkIn.at": new Date(Date.now() - minutes * 60000) } });
};

/* ------------------------------------------------------ SYBIL / NEW ACCOUNTS */

test("new accounts cannot complete an exchange on self-report alone", async () => {
  const { provider, receiver, id } = await market("general_assistance");
  const ex = await api.patch(`/api/v1/transactions/${id}/execute`).set(auth(provider.token));
  assert.equal(ex.status, 400);
  assert.match(ex.body.message, /QR check-in/);
  const conf = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(conf.status, 400);
});

/* ------------------------------------------------------ QR CHECK-IN/OUT */

test("FULL QR FLOW (in person): start scan + end scan + confirm -> verified, points, verifiedExchanges++", async () => {
  const { provider, receiver, id } = await market("home_repair");

  // only the provider shows the code, only the receiver scans it
  assert.equal((await issue(receiver.token, id, "start")).status, 403);
  const start = await issue(provider.token, id, "start", PATIALA);
  assert.equal(start.status, 200, start.body.message);
  assert.match(start.body.data.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.match(start.body.data.qr, new RegExp(`^CCPROOF:1:txn:${id}:start:`));

  // a wrong code is rejected
  assert.equal((await scan(receiver.token, id, "start", "AAAAAA", nearby(PATIALA, 40))).status, 400);
  // the provider cannot scan their own code
  assert.equal((await scan(provider.token, id, "start", start.body.data.code, PATIALA)).status, 403);

  const s1 = await scan(receiver.token, id, "start", start.body.data.code, nearby(PATIALA, 40));
  assert.equal(s1.status, 200, s1.body.message);
  assert.equal(s1.body.data.transaction.status, "IN_PROGRESS");
  assert.equal(s1.body.data.colocated.ok, true);

  // confirming while the session is running is refused
  assert.equal((await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({})).status, 400);

  // the "end" code from the start phase cannot be reused
  assert.equal((await scan(receiver.token, id, "end", start.body.data.code, PATIALA)).status, 400);

  await ageSession(id, 12);
  const end = await issue(provider.token, id, "end", PATIALA);
  const s2 = await scan(receiver.token, id, "end", end.body.data.code, nearby(PATIALA, 25));
  assert.equal(s2.status, 200, s2.body.message);
  assert.equal(s2.body.data.transaction.status, "EXECUTED");
  assert.equal(s2.body.data.transaction.proof.level, "qr_colocated");

  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ rating: 5 });
  assert.equal(done.status, 200, done.body.message);
  assert.equal(done.body.data.completed, true);
  assert.equal(done.body.data.proofLevel, "qr_colocated");

  // measured 12 min + 10 grace = 22 min, far below the 2 agreed hours -> billed 0.5 h = 5 credits
  assert.equal(done.body.data.transaction.hours, 0.5);
  assert.equal(done.body.data.transaction.credits, 5);
  assert.equal(done.body.data.transaction.pointsEligible, true);

  const { default: CarbonActivity } = await import("../../src/models/CarbonActivity.js");
  const act = await CarbonActivity.findById(done.body.data.linkedActivityId);
  assert.equal(act.verificationStatus, "verified");
  assert.equal(act.verificationMethod, "qr_colocated");

  const { default: User } = await import("../../src/models/User.js");
  assert.equal((await User.findById(provider.user._id)).verifiedExchanges, 1);
  assert.equal((await User.findById(receiver.user._id)).verifiedExchanges, 1);
  const pts = await waitFor(async () => (await User.findById(provider.user._id)).points > 0);
  assert.ok(pts, "a verified exchange earns points");
});

test("credits follow the MEASURED session time, capped at what was agreed", async () => {
  const { provider, receiver, id } = await market("tutoring_in_person");
  const s = await issue(provider.token, id, "start", PATIALA);
  await scan(receiver.token, id, "start", s.body.data.code, nearby(PATIALA, 15));

  // pretend the session started 50 minutes ago
  const { default: Transaction } = await import("../../src/models/Transaction.js");
  await Transaction.updateOne({ _id: id }, { $set: { "proof.checkIn.at": new Date(Date.now() - 50 * 60000) } });

  const e = await issue(provider.token, id, "end", PATIALA);
  await scan(receiver.token, id, "end", e.body.data.code, nearby(PATIALA, 15));
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(done.body.data.completed, true, done.body.message);
  // 50 min + 10 grace = 60 min -> 1 h billed of the 2 h agreed
  assert.equal(done.body.data.transaction.hours, 1);
  assert.equal(done.body.data.transaction.credits, 10);
});

test("phones far apart: scan accepted but NOT location-verified, so no points", async () => {
  const { provider, receiver, id } = await market("home_repair");
  const s = await issue(provider.token, id, "start", PATIALA);
  const r = await scan(receiver.token, id, "start", s.body.data.code, nearby(PATIALA, 5000)); // 5 km away
  assert.equal(r.status, 200);
  assert.equal(r.body.data.colocated.ok, false);
  const e = await issue(provider.token, id, "end", PATIALA);
  await scan(receiver.token, id, "end", e.body.data.code, nearby(PATIALA, 5000));
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(done.body.data.completed, true);
  assert.equal(done.body.data.proofLevel, "qr");
  assert.equal(done.body.data.transaction.pointsEligible, false); // in-person needs co-location
});

test("remote services: QR alone (no location) is enough to be verified", async () => {
  const { provider, receiver, id } = await market("tutoring_remote");
  const s = await issue(provider.token, id, "start");
  await scan(receiver.token, id, "start", s.body.data.code);
  await ageSession(id, 30);
  const e = await issue(provider.token, id, "end");
  await scan(receiver.token, id, "end", e.body.data.code);
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(done.body.data.proofLevel, "qr");
  assert.equal(done.body.data.transaction.pointsEligible, true);
});

test("the universal scanner endpoint accepts the raw QR text", async () => {
  const { provider, receiver, id } = await market("home_repair");
  const s = await issue(provider.token, id, "start", PATIALA);
  const r = await api.post("/api/v1/transactions/scan").set(auth(receiver.token)).send({ qr: s.body.data.qr, location: PATIALA });
  assert.equal(r.status, 200, r.body.message);
  assert.equal(r.body.data.transaction.status, "IN_PROGRESS");
  const bad = await api.post("/api/v1/transactions/scan").set(auth(receiver.token)).send({ qr: "hello" });
  assert.equal(bad.status, 400);
});

/* ------------------------------------------------------ RIDE SHARE + GPS */

test("ride share with GPS trace: distance comes from the trace, level qr_gps", async () => {
  const { provider, receiver, id } = await market("ride_share");
  const s = await issue(provider.token, id, "start", PATIALA);
  await scan(receiver.token, id, "start", s.body.data.code, nearby(PATIALA, 8));

  const { default: Transaction } = await import("../../src/models/Transaction.js");
  const startAt = Date.now() - 20 * 60000;
  await Transaction.updateOne({ _id: id }, { $set: { "proof.checkIn.at": new Date(startAt) } });

  const tr = await api.post(`/api/v1/transactions/${id}/proof/trace`).set(auth(receiver.token)).send({ points: trace({ kmh: 36, minutes: 20, t0: startAt }) });
  assert.equal(tr.status, 200, tr.body.message);
  assert.equal(tr.body.data.analysis.verdict, "verified");
  const km = tr.body.data.analysis.distanceMetres / 1000;
  assert.ok(km > 11 && km < 13, `expected ~12 km, got ${km}`);

  const end = nearby(PATIALA, 12000);
  const e = await issue(provider.token, id, "end", end);
  await scan(receiver.token, id, "end", e.body.data.code, nearby(end, 8));
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({});
  assert.equal(done.body.data.proofLevel, "qr_gps");

  const { default: CarbonActivity } = await import("../../src/models/CarbonActivity.js");
  const act = await CarbonActivity.findById(done.body.data.linkedActivityId);
  assert.equal(act.verificationStatus, "verified");
  assert.ok(Math.abs(act.inputs.distanceMetres - tr.body.data.analysis.distanceMetres) < 2, "GPS distance replaces the typed 10 km");
});

test("a spoofed (teleporting / too fast) trace is flagged and does not upgrade the level", async () => {
  const { provider, receiver, id } = await market("ride_share");
  const s = await issue(provider.token, id, "start", PATIALA);
  await scan(receiver.token, id, "start", s.body.data.code, PATIALA);
  const tr = await api.post(`/api/v1/transactions/${id}/proof/trace`).set(auth(provider.token)).send({ points: trace({ kmh: 400, minutes: 10 }) });
  assert.equal(tr.status, 200);
  assert.notEqual(tr.body.data.analysis.verdict, "verified");
});

/* ------------------------------------------------------ MANUAL GPS TRIPS */

test("calculator GPS trip: bus at bus speed is verified, 'walking' at 60 km/h is flagged", async () => {
  const u = await makeUser();
  const bus = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "public_transit", trace: trace({ kmh: 25, minutes: 24 }) });
  assert.equal(bus.status, 201, bus.body.message);
  assert.equal(bus.body.data.verificationStatus, "verified");
  assert.equal(bus.body.data.verificationMethod, "gps_trace");
  assert.equal(bus.body.data.distanceSource, "gps");

  const walk = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "walk_cycle", trace: trace({ kmh: 60, minutes: 15 }) });
  assert.equal(walk.status, 201);
  assert.equal(walk.body.data.verificationStatus, "flagged");

  const tiny = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "walk_cycle", trace: trace({ kmh: 5, minutes: 0.5 }) });
  assert.equal(tiny.status, 400);
});

test("typed trips are self-reported and earn at most half-weight, capped savings points", async () => {
  const u = await makeUser();
  for (let i = 0; i < 3; i++) {
    const r = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "walk_cycle", distanceKm: 18 });
    assert.equal(r.status, 201, r.body.message);
    assert.equal(r.body.data.verificationStatus, "unverified");
  }
  // a fourth walk takes the day past what anyone walks or cycles - refused, not counted
  const tooFar = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "walk_cycle", distanceKm: 18 });
  assert.equal(tooFar.status, 400);
  const { default: User } = await import("../../src/models/User.js");
  await waitFor(async () => (await User.findById(u.user._id)).points > 0);
  const pts = (await User.findById(u.user._id)).points;
  // 54 km of walking would be ~50 points if trusted; the daily self-report cap holds it at 5×3 + 20
  assert.ok(pts <= 35, `self-reported points not capped: ${pts}`);
});

/* ------------------------------------------------------ SHARED RIDE QR (calculator) */

test("ride QR: rider scans in person -> both rider AND driver get a verified record; no double join", async () => {
  const driver = await makeUser();
  const rider = await makeUser();
  const other = await makeUser();
  const open = await api.post("/api/v1/carbon/rides").set(auth(driver.token)).send({ distanceKm: 8, participants: 2, location: PATIALA });
  assert.equal(open.status, 201, open.body.message);

  assert.equal((await api.post("/api/v1/carbon/rides/join").set(auth(driver.token)).send({ qr: open.body.data.qr, location: PATIALA })).status, 400);

  const join = await api.post("/api/v1/carbon/rides/join").set(auth(rider.token)).send({ qr: open.body.data.qr, location: nearby(PATIALA, 30) });
  assert.equal(join.status, 201, join.body.message);
  assert.equal(join.body.data.verified, true);
  assert.equal(join.body.data.activity.verificationStatus, "verified");

  const { default: CarbonActivity } = await import("../../src/models/CarbonActivity.js");
  const driverRec = await waitFor(() => CarbonActivity.findOne({ user: driver.user._id, subtype: "shared_ride" }));
  assert.ok(driverRec, "driver must also get a shared-ride record");

  assert.equal((await api.post("/api/v1/carbon/rides/join").set(auth(rider.token)).send({ qr: open.body.data.qr, location: PATIALA })).status, 409);
  // 2 participants = driver + 1 rider -> full
  assert.equal((await api.post("/api/v1/carbon/rides/join").set(auth(other.token)).send({ qr: open.body.data.qr, location: PATIALA })).status, 409);
});

test("ride QR scanned from far away is logged but unverified", async () => {
  const driver = await makeUser();
  const rider = await makeUser();
  const open = await api.post("/api/v1/carbon/rides").set(auth(driver.token)).send({ distanceKm: 5, participants: 3, location: PATIALA });
  const join = await api.post("/api/v1/carbon/rides/join").set(auth(rider.token)).send({ qr: open.body.data.qr, location: nearby(PATIALA, 20000) });
  assert.equal(join.status, 201);
  assert.equal(join.body.data.verified, false);
  assert.equal(join.body.data.activity.verificationStatus, "unverified");
});
