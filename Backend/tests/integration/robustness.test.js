// Production-readiness round: retries, duplicates and journey edge cases.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, waitFor, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const Activity = async () => (await import("../../src/models/CarbonActivity.js")).default;
const log = (u, body) => api.post("/api/v1/carbon/activities").set(auth(u.token)).send(body);
const thali = (clientRef) => ({ domain: "food", subtype: "veg_thali", servings: 1, ...(clientRef ? { clientRef } : {}) });

test("RETRY-SAFE LOG: the same tap sent twice creates one record", async () => {
  const u = await makeUser();
  const ref = "tap-0001-abcdef12";
  const a = await log(u, thali(ref));
  assert.equal(a.status, 201, a.body.message);
  const b = await log(u, thali(ref));
  assert.equal(b.status, 200);
  assert.equal(b.body.data._id, a.body.data._id);
  assert.equal(await (await Activity()).countDocuments({ user: u.user._id }), 1);
});

test("RETRY-SAFE LOG: three simultaneous copies of one tap still give one record",
  { skip: process.env.TEST_DB_FLAVOR === "ferretdb" && "needs MongoDB's partial unique index (the local stand-in has none)" }, async () => {
  const u = await makeUser();
  const ref = "tap-0002-race-0001";
  const rs = await Promise.all([1, 2, 3].map(() => log(u, thali(ref))));
  assert.ok(rs.every((r) => r.status === 200 || r.status === 201), rs.map((r) => `${r.status} ${r.body.message}`).join(" | "));
  assert.equal(new Set(rs.map((r) => r.body.data._id)).size, 1);
  assert.equal(await (await Activity()).countDocuments({ user: u.user._id }), 1);
});

test("RETRY-SAFE LOG: different taps are different records; refs are per user; junk refs are ignored", async () => {
  const u = await makeUser();
  const v = await makeUser();
  assert.equal((await log(u, thali("tap-0003-aaaa-0001"))).status, 201);
  assert.equal((await log(u, thali("tap-0003-aaaa-0002"))).status, 201);
  assert.equal((await log(v, thali("tap-0003-aaaa-0001"))).status, 201); // same ref, other person
  assert.equal((await log(u, thali("$where:1"))).status, 201);           // invalid ref -> treated as none
  assert.equal((await log(u, thali("$where:1"))).status, 201);
  assert.equal(await (await Activity()).countDocuments({ user: u.user._id }), 4);
  const hist = (await api.get("/api/v1/carbon/activities").set(auth(u.token))).body.data;
  assert.ok(hist.every((h) => h.clientRef === undefined), "clientRef is never sent back");
});

/* ------------------------------------------------------------------ */
/* Cheats found in the independent pre-launch review - each now fails */
/* ------------------------------------------------------------------ */


const PATIALA = { lat: 30.3398, lng: 76.3869, acc: 15 };
const near = (p, m) => ({ ...p, lat: p.lat + m / 111320 });
const phoneOf = (token) => `phone-${token.slice(-24).replace(/[^A-Za-z0-9-]/g, "x")}`;
const User = async () => (await import("../../src/models/User.js")).default;
const Ledger = async () => (await import("../../src/models/PointsLedger.js")).default;

test("CHEAT C1: a ride can't be opened or joined in someone else's name", async () => {
  const me = await makeUser();
  const victim = await makeUser();
  const r = await api.post("/api/v1/carbon/rides").set(auth(me.token))
    .send({ user: { _id: String(victim.user._id) }, distanceKm: 12, participants: 3, location: PATIALA });
  assert.equal(r.status, 201, r.body.message);
  const { default: RideSession } = await import("../../src/models/RideSession.js");
  const ride = await RideSession.findById(r.body.data.rideId);
  assert.equal(String(ride.driver), String(me.user._id), "the ride belongs to the signed-in user, never the body");
  // and the driver can't join their own ride by pretending to be someone else
  const j = await api.post("/api/v1/carbon/rides/join").set(auth(me.token))
    .send({ user: { _id: String(victim.user._id) }, qr: r.body.data.qr, location: near(PATIALA, 10) });
  assert.ok([400, 403].includes(j.status), `driver self-join must fail, got ${j.status}`);
  assert.equal(await (await Activity()).countDocuments({ user: victim.user._id }), 0);
});

test("CHEAT C1b: shared rides are capped at 300 km", async () => {
  const me = await makeUser();
  const r = await api.post("/api/v1/carbon/rides").set(auth(me.token)).send({ distanceKm: 999, participants: 6, location: PATIALA });
  assert.equal(r.status, 400);
});

test("CHEAT C2: a Time Bank ride share can't claim a million km", async () => {
  const p = await makeUser({ verifiedExchanges: 1 });
  const group = await makeGroup(p.user);
  const rcv = await makeUser({ group, verifiedExchanges: 1 });
  const l = await api.post("/api/v1/listings").set(auth(p.token)).send({ title: "Remote help", category: "digital_help", estimatedHours: 1 });
  for (const distanceKm of [1000000, -5, "1e9", 301]) {
    const r = await api.post("/api/v1/transactions").set(auth(rcv.token)).send({ listingId: l.body.data._id, hours: 1, distanceKm, participants: 2 });
    assert.equal(r.status, 400, `distanceKm=${distanceKm} must be refused`);
  }
  const okReq = await api.post("/api/v1/transactions").set(auth(rcv.token)).send({ listingId: l.body.data._id, hours: 1, distanceKm: 12, participants: 2 });
  assert.equal(okReq.status, 201, okReq.body.message);
});

test("CHEAT C3: a typed shared ride can't mark itself verified or claim a billion riders", async () => {
  const u = await makeUser();
  const huge = await log(u, { domain: "transportation", subtype: "shared_ride", distanceKm: 20, participants: 1e9, qrVerified: true });
  assert.equal(huge.status, 400);
  const fake = await log(u, { domain: "transportation", subtype: "shared_ride", distanceKm: 20, participants: 3, qrVerified: true, verificationMethod: "qr", savedGrams: 999999 });
  assert.equal(fake.status, 201, fake.body.message);
  assert.notEqual(fake.body.data.verificationStatus, "verified");
  assert.equal(fake.body.data.verificationMethod, "self_reported");
  assert.equal(fake.body.data.inputs.qrVerified, undefined, "server-only flags never reach the record");
});

test("CHEAT H1: GPS traces must be a trip from the last 24 h, and daily caps apply to evidence too", async () => {
  const u = await makeUser();
  const old = Date.now() - 3 * 86400000; // three days ago
  const pts = Array.from({ length: 121 }, (_, i) => ({ lat: PATIALA.lat + (i * 83) / 111320, lng: PATIALA.lng, t: old + i * 10000, acc: 12 }));
  const r = await log(u, { domain: "transportation", subtype: "two_wheeler", trace: pts });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /last 24 hours/);
  const future = pts.map((p) => ({ ...p, t: p.t + 4 * 86400000 }));
  assert.equal((await log(u, { domain: "transportation", subtype: "two_wheeler", trace: future })).status, 400);
});

test("CHEAT H2: logging points stop after 10 entries a day; new daily caps hold", async () => {
  const u = await makeUser();
  for (let i = 0; i < 12; i++) {
    const r = await log(u, { domain: "consumption", subtype: "tshirt", quantity: 1, clientRef: `bulk-${i}-abcdefgh` });
    assert.equal(r.status, 201, r.body.message);
  }
  const L = await Ledger();
  await waitFor(async () => (await L.countDocuments({ user: u.user._id, refType: "carbon" })) >= 10, { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 400));
  const rows = await L.find({ user: u.user._id, refType: "carbon" }).lean();
  const total = rows.reduce((s, r) => s + r.points, 0);
  assert.ok(total <= 50, `12 entries earned ${total} points - must be at most 10 x 5`);
  // electricity typed per day, piped gas per month, items per day
  assert.equal((await log(u, { domain: "electricity", subtype: "grid_electricity", kwh: 150 })).status, 201);
  assert.equal((await log(u, { domain: "electricity", subtype: "grid_electricity", kwh: 60 })).status, 400);
  assert.equal((await log(u, { domain: "cooking_fuel", subtype: "png", scm: 151 })).status, 400);
  assert.equal((await log(u, { domain: "consumption", subtype: "tshirt", quantity: 40 })).status, 400); // 12 + 40 > 50
});

test("CHEAT H4: the receiver can't cut the provider's pay below the QR-measured time", async () => {
  const provider = await makeUser({ verifiedExchanges: 1 });
  const group = await makeGroup(provider.user);
  const receiver = await makeUser({ group, verifiedExchanges: 1 });
  const l = await api.post("/api/v1/listings").set(auth(provider.token)).send({ title: "Cycle repair", category: "home_repair", estimatedHours: 2 });
  const id = (await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId: l.body.data._id, hours: 2 })).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token));
  const dev = (t) => ({ ...auth(t), "X-Device-Id": phoneOf(t) });
  const s = await api.post(`/api/v1/transactions/${id}/proof/issue`).set(dev(provider.token)).send({ phase: "start", location: PATIALA });
  await api.post(`/api/v1/transactions/${id}/proof/scan`).set(dev(receiver.token)).send({ phase: "start", code: s.body.data.code, location: near(PATIALA, 30) });
  const { default: Transaction } = await import("../../src/models/Transaction.js");
  await Transaction.updateOne({ _id: id }, { $set: { "proof.checkIn.at": new Date(Date.now() - 115 * 60000) } }); // ~2 h session
  const e = await api.post(`/api/v1/transactions/${id}/proof/issue`).set(dev(provider.token)).send({ phase: "end", location: PATIALA });
  await api.post(`/api/v1/transactions/${id}/proof/scan`).set(dev(receiver.token)).send({ phase: "end", code: e.body.data.code, location: near(PATIALA, 20) });
  // bad input is refused BEFORE anything moves
  assert.equal((await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ rating: 9 })).status, 400);
  assert.equal((await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ actualHours: 50 })).status, 400);
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ actualHours: 0.25, rating: 5 });
  assert.equal(done.status, 200, done.body.message);
  assert.ok(done.body.data.transaction.hours >= 1.75, `paid ${done.body.data.transaction.hours} h for a QR-measured ~2 h session`);
});

test("CHEAT M6: no dispute on a request that holds nothing, or on a cancelled exchange", async () => {
  const p = await makeUser({ verifiedExchanges: 1 });
  const group = await makeGroup(p.user);
  const r = await makeUser({ group, verifiedExchanges: 1 });
  const l = await api.post("/api/v1/listings").set(auth(p.token)).send({ title: "Errand", category: "shared_errand", estimatedHours: 1 });
  const id = (await api.post("/api/v1/transactions").set(auth(r.token)).send({ listingId: l.body.data._id, hours: 1 })).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/cancel`).set(auth(r.token));
  assert.equal((await api.patch(`/api/v1/transactions/${id}/dispute`).set(auth(r.token)).send({ reason: "x" })).status, 400);
});

test("SESSIONS H5: a password reset or 'sign out everywhere' ends old tokens", async () => {
  const u = await makeUser();
  assert.equal((await api.get("/api/v1/auth/me").set(auth(u.token))).status, 200);
  assert.equal((await api.post("/api/v1/auth/logout-all").set(auth(u.token))).status, 200);
  assert.equal((await api.get("/api/v1/auth/me").set(auth(u.token))).status, 401, "old token is dead");
  const fresh = await api.post("/api/v1/auth/login").send({ email: u.user.email, password: "Str0ng!Passw0rd" });
  assert.equal(fresh.status, 200);
  assert.equal((await api.get("/api/v1/auth/me").set(auth(fresh.body.data.token))).status, 200);
  // password reset
  const { generateToken } = await import("../../src/utils/tokens.js");
  const { raw, hash } = generateToken();
  await (await User()).updateOne({ _id: u.user._id }, { resetTokenHash: hash, resetTokenExpiresAt: new Date(Date.now() + 3600000) });
  assert.equal((await api.post("/api/v1/auth/reset-password").send({ token: raw, password: "N3w&Greener!Pass" })).status, 200);
  assert.equal((await api.get("/api/v1/auth/me").set(auth(fresh.body.data.token))).status, 401, "reset ends every session");
});

test("SIGN-UP M3 + inputs: verified emails can't be re-registered; junk types give 400, never 500", async () => {
  const u = await makeUser();
  // QA 29 Nov: same answer as a new sign-up (no account fishing), but no
  // second account and the owner's password is untouched
  const dup = await api.post("/api/v1/auth/register").send({ firstName: "X", lastName: "Y", email: u.user.email.toUpperCase(), password: "Gr33n&Leaves!" });
  assert.equal(dup.status, 201);
  assert.equal(await (await User()).countDocuments({ email: u.user.email }), 1);
  assert.equal((await api.post("/api/v1/auth/login").send({ email: u.user.email, password: "Str0ng!Passw0rd" })).status, 200);
  assert.equal((await api.post("/api/v1/auth/login").send({ email: u.user.email, password: "Gr33n&Leaves!" })).status, 401);
  for (const [path, body] of [
    ["/api/v1/auth/register", { firstName: "A", lastName: "B", email: ["a@b.c"], password: "Gr33n&Leaves!" }],
    ["/api/v1/auth/register", { firstName: "A", lastName: "B", email: "fresh@test.dev", password: "Gr33n&Leaves!", region: "MARS" }],
    ["/api/v1/auth/forgot-password", { email: { a: 1 } }],
    ["/api/v1/auth/resend-verification", { email: 42 }],
    ["/api/v1/auth/verify-email", { token: { a: 1 } }],
    ["/api/v1/auth/reset-password", { token: ["x"], password: "Gr33n&Leaves!" }],
  ]) {
    const r = await api.post(path).send(body);
    assert.equal(r.status, 400, `${path} ${JSON.stringify(body)} -> ${r.status}`);
  }
  assert.equal((await api.patch("/api/v1/auth/profile").set(auth(u.token)).send({ region: "<script>" })).status, 400);
});

test("PRIVACY: circle members can't see each other's credit balance; query operators are refused", async () => {
  const u = await makeUser();
  const g = await makeGroup(u.user);
  await makeUser({ group: g });
  const r = await api.get("/api/v1/group").set(auth(u.token));
  assert.equal(r.status, 200);
  assert.ok(r.body.data.members.every((m) => m.credits === undefined));
  assert.equal((await api.get("/api/v1/transactions?status[$ne]=x").set(auth(u.token))).status, 400);
});

test("UPLOADS M9: a web page renamed as an image is refused", async () => {
  const u = await makeUser();
  const r = await api.post("/api/v1/profile/avatar").set(auth(u.token))
    .attach("avatar", Buffer.from("<html><script>alert(1)</script></html>"), { filename: "x.html", contentType: "image/png" });
  assert.equal(r.status, 400);
  const png = Buffer.from("89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D49444154789C6360000000000500010D0A2DB40000000049454E44AE426082", "hex");
  const ok = await api.post("/api/v1/profile/avatar").set(auth(u.token)).attach("avatar", png, { filename: "evil.html", contentType: "image/png" });
  assert.equal(ok.status, 200, ok.body.message);
  assert.match(ok.body.data.avatarUrl, /\.png$/, "extension comes from the real type, never the file name");
});

test("AI FEEDBACK M11: the same reaction to the same tip counts once", async () => {
  const u = await makeUser();
  const a = await api.post("/api/v1/insights/feedback").set(auth(u.token)).send({ recommendationId: "tip-abc", eventType: "accepted" });
  const b = await api.post("/api/v1/insights/feedback").set(auth(u.token)).send({ recommendationId: "tip-abc", eventType: "accepted" });
  assert.equal(a.status, 200, a.body.message);
  assert.equal(b.status, 200);
  assert.equal(b.body.data.duplicate, true);
});

test("CHARTS: a scanned 30-day bill is spread over its period, not one giant spike; totals unchanged", async () => {
  const u = await makeUser();
  const A = await Activity();
  await A.create({ user: u.user._id, domain: "electricity", subtype: "grid_electricity", emissionsGrams: 30000, savedGrams: 0,
    inputs: { kwh: 44.4, periodDays: 30 }, verificationStatus: "verified", verificationMethod: "bill_ocr", source: "manual", occurredAt: new Date() });
  const s = (await api.get("/api/v1/carbon/summary").set(auth(u.token))).body.data;
  assert.equal(s.emissionsKg, 30, "total is the whole bill");
  const days = s.series.dailyEmissionsKg;
  assert.ok(Math.abs(days[29] - 1) < 0.01, `today carries one day's share (${days[29]} kg)`);
  assert.ok(days.slice(0, 29).filter((d) => Math.abs(d - 1) < 0.01).length >= 28, "the other days of the period carry theirs");
  const monthTotal = s.series.monthlyEmissionsKg.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(monthTotal - 30) < 0.05, "monthly buckets still add up to the bill");
});
