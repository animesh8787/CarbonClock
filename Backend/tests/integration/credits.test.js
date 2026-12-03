// Credit safety: escrow, statement, disputes, anti-spam, rings, documents.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const T = { verifiedExchanges: 1 };
const circle = async (n = 2, extra = T) => {
  const first = await makeUser(extra);
  const group = await makeGroup(first.user);
  const rest = [];
  for (let i = 1; i < n; i++) rest.push(await makeUser({ group, ...extra }));
  return { group, users: [first, ...rest] };
};
const listing = async (u, category = "general_assistance", hours = 1) =>
  (await api.post("/api/v1/listings").set(auth(u.token)).send({ title: `${category} ${Math.random()}`, category, estimatedHours: hours })).body.data._id;
const request = (u, listingId, hours = 1) => api.post("/api/v1/transactions").set(auth(u.token)).send({ listingId, hours });
const userDoc = async (u) => (await import("../../src/models/User.js")).default.findById(u.user._id);

test("ESCROW: accept reserves credits; cancel returns them; statement reconciles", async () => {
  const { users: [p, r] } = await circle();
  const id = (await request(r, await listing(p), 2)).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(p.token));
  let u = await userDoc(r);
  assert.deepEqual([u.credits, u.heldCredits], [30, 20]);

  const c = await api.patch(`/api/v1/transactions/${id}/cancel`).set(auth(r.token));
  assert.equal(c.status, 200, c.body.message);
  u = await userDoc(r);
  assert.deepEqual([u.credits, u.heldCredits], [50, 0]);

  const st = (await api.get("/api/v1/credits/statement").set(auth(r.token))).body.data;
  assert.deepEqual(st.entries.map((e) => e.kind), ["release", "hold"]);
  assert.equal(st.entries.reduce((a, e) => a + e.delta, 0), 0);
  assert.equal(st.credits, 50);
});

test("ESCROW: the requester can't spend reserved credits elsewhere (no double-spend)", async () => {
  const { users: [p, r] } = await circle();
  const a = (await request(r, await listing(p, "general_assistance", 4), 4)).body.data._id; // 40 cr
  const b = (await request(r, await listing(p, "tutoring_in_person", 2), 2)).body.data._id; // 20 cr
  assert.equal((await api.patch(`/api/v1/transactions/${a}/accept`).set(auth(p.token))).status, 200);
  const second = await api.patch(`/api/v1/transactions/${b}/accept`).set(auth(p.token));
  assert.equal(second.status, 409); // only 10 spendable left
  assert.match(second.body.message, /no longer has enough credits/);
  const u = await userDoc(r);
  assert.equal(u.credits + u.heldCredits, 50); // nothing lost
});

test("ESCROW: paying for measured time returns the unused part", async () => {
  const { users: [p, r] } = await circle();
  const id = (await request(r, await listing(p, "general_assistance", 2), 2)).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(p.token));
  await api.patch(`/api/v1/transactions/${id}/execute`).set(auth(p.token));
  // QA 29 Nov: the receiver cutting self-reported hours waits for the provider to agree
  const cut = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(r.token)).send({ actualHours: 1 });
  assert.equal(cut.body.data.completed, false, cut.body.message);
  const done = await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(p.token)).send({});
  assert.equal(done.body.data.completed, true, done.body.message);
  const u = await userDoc(r);
  assert.deepEqual([u.credits, u.heldCredits], [40, 0]); // 20 held, 10 paid, 10 returned
  assert.equal((await userDoc(p)).credits, 60);
  const kinds = (await api.get("/api/v1/credits/statement").set(auth(p.token))).body.data.entries.map((e) => e.kind);
  assert.ok(kinds.includes("earn"));
});

test("DISPUTE freezes credits; only an admin resolves; cancel after proven delivery is blocked", async () => {
  const { users: [p, r] } = await circle();
  const admin = await makeUser({ email: "admin@test.dev" });
  const id = (await request(r, await listing(p), 1)).body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(p.token));
  await api.patch(`/api/v1/transactions/${id}/dispute`).set(auth(r.token)).send({ reason: "never came" });
  assert.equal((await api.patch(`/api/v1/transactions/${id}/cancel`).set(auth(r.token))).status, 400); // frozen
  assert.equal((await userDoc(r)).heldCredits, 10);
  assert.equal((await api.post(`/api/v1/admin/transactions/${id}/resolve`).set(auth(r.token)).send({ outcome: "refund" })).status, 403);
  const list = await api.get("/api/v1/admin/disputes").set(auth(admin.token));
  assert.ok(list.body.data.some((t) => t._id === id));
  const res = await api.post(`/api/v1/admin/transactions/${id}/resolve`).set(auth(admin.token)).send({ outcome: "refund", note: "no-show" });
  assert.equal(res.status, 200, res.body.message);
  const u = await userDoc(r);
  assert.deepEqual([u.credits, u.heldCredits], [50, 0]);
});

test("ANTI-SPAM: max 5 open requests, and no duplicate request for the same service", async () => {
  const { users: [p, r] } = await circle();
  const l = await listing(p, "general_assistance", 0.25);
  assert.equal((await request(r, l, 0.25)).status, 201);
  const dup = await request(r, l, 0.25);
  assert.equal(dup.status, 409);
  assert.match(dup.body.message, /already have an open request/);
  for (let i = 0; i < 4; i++) assert.equal((await request(r, await listing(p, "general_assistance", 0.25), 0.25)).status, 201);
  const sixth = await request(r, await listing(p, "general_assistance", 0.25), 0.25);
  assert.equal(sixth.status, 409);
  assert.match(sixth.body.message, /5 open exchanges/);
});

test("RING: A→B, B→C, C→A within 72 h moves credits but earns no points", async () => {
  const { users: [a, b, c] } = await circle(3);
  const done = async (prov, recv) => {
    const id = (await request(recv, await listing(prov), 1)).body.data._id;
    await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(prov.token));
    await api.patch(`/api/v1/transactions/${id}/execute`).set(auth(prov.token));
    return (await api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(recv.token)).send({})).body.data.transaction;
  };
  await done(a, b);
  await done(b, c);
  const third = await done(c, a);
  assert.equal(third.status, "COMPLETED");
  assert.equal(third.pointsEligible, false);
  assert.match(third.pointsNote, /circle/);
});

test("WELCOME credits appear as the first statement line for new sign-ups", async () => {
  const r = await api.post("/api/v1/auth/register").send({ firstName: "Neha", lastName: "K", email: "neha@test.dev", password: "Str0ng!Passw0rd" });
  assert.equal(r.status, 201, r.body.message);
  const { default: CreditEntry } = await import("../../src/models/CreditEntry.js");
  const { default: User } = await import("../../src/models/User.js");
  const u = await User.findOne({ email: "neha@test.dev" });
  const e = await CreditEntry.find({ user: u._id });
  assert.equal(e.length, 1);
  assert.equal(e[0].kind, "welcome");
  assert.equal(e[0].delta, 50);
});

/* ---------------- documents (bill / ticket OCR evidence) ---------------- */

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

test("BILL: 342 units over 60 days logs as verified; the same bill can't be logged twice (by anyone)", async () => {
  const u1 = await makeUser();
  const u2 = await makeUser();
  const bill = { kind: "bill", units: 342, days: 60, consumerNo: "3001234567", billDate: today(), discom: "PSPCL", state: "IN-PB" };
  const r = await api.post("/api/v1/carbon/activities").set(auth(u1.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: bill });
  assert.equal(r.status, 201, r.body.message);
  assert.equal(r.body.data.verificationStatus, "verified");
  assert.equal(r.body.data.verificationMethod, "bill_ocr");
  assert.equal(r.body.data.emissionsGrams, 342 * 675);
  const again = await api.post("/api/v1/carbon/activities").set(auth(u2.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: bill });
  assert.equal(again.status, 409); // app check + unique index
  const edited = await api.post("/api/v1/carbon/activities").set(auth(u1.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: { ...bill, consumerNo: "999888777", edited: true } });
  assert.equal(edited.body.data.verificationStatus, "unverified");
  const absurd = await api.post("/api/v1/carbon/activities").set(auth(u1.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: { ...bill, consumerNo: "1112223334", units: 19000, days: 30 } });
  assert.equal(absurd.status, 400);
});

test("TICKET: today's metro ticket verifies a metro trip; old tickets, wrong mode and huge distances are caught", async () => {
  const u = await makeUser();
  const ticket = { kind: "ticket", operator: "Delhi Metro", mode: "rail_metro", date: today(), ticketNo: "DM8834721159", fare: 64 };
  const ok = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "rail_metro", distanceKm: 28, evidence: ticket });
  assert.equal(ok.status, 201, ok.body.message);
  assert.equal(ok.body.data.verificationStatus, "verified");
  assert.equal(ok.body.data.verificationMethod, "ticket_ocr");

  const old = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "rail_metro", distanceKm: 10, evidence: { ...ticket, ticketNo: "X1", date: "2026-01-01" } });
  assert.equal(old.status, 400);
  assert.match(old.body.message, /only today's or yesterday's/);

  const wrongMode = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "public_transit", distanceKm: 8, evidence: { ...ticket, ticketNo: "DM000111222" } });
  assert.equal(wrongMode.body.data.verificationStatus, "flagged");

  const far = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "rail_metro", distanceKm: 300, evidence: { ...ticket, ticketNo: "DM999000111" } });
  assert.equal(far.body.data.verificationStatus, "flagged");

  const car = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "petrol_car", distanceKm: 8, evidence: { ...ticket, ticketNo: "DM5" } });
  assert.equal(car.status, 400);
});

test("BILL: after undoing a misread bill, the same bill can be scanned again (once)", async () => {
  const u = await makeUser();
  const bill = { kind: "bill", units: 210, days: 30, consumerNo: "4005556667", billDate: today(), discom: "PSPCL", state: "IN-PB" };
  const first = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: bill });
  assert.equal(first.status, 201, first.body.message);
  const undo = await api.patch(`/api/v1/carbon/activities/${first.body.data._id}/reverse`).set(auth(u.token)).send({ reason: "misread" });
  assert.equal(undo.status, 200, undo.body.message);
  const rescan = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: bill });
  assert.equal(rescan.status, 201, rescan.body.message);
  const third = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "electricity", subtype: "grid_electricity", evidence: bill });
  assert.equal(third.status, 409, "still only once while it stands");
});
