// Money, concurrency and API edge cases. Tests named BUG-xx assert the CORRECT
// behaviour, so they fail until the product code is fixed.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth } from "./helpers.js";

process.env.RECOMMENDATION_ENGINE_URL = "http://127.0.0.1:1"; // engine deliberately unreachable

let api, User, Transaction, CreditEntry, HelpRequest;
before(async () => {
  ({ api } = await boot());
  User = (await import("../../src/models/User.js")).default;
  Transaction = (await import("../../src/models/Transaction.js")).default;
  CreditEntry = (await import("../../src/models/CreditEntry.js")).default;
  HelpRequest = (await import("../../src/models/HelpRequest.js")).default;
}, { timeout: 180000 });
after(async () => { await shutdown(); });

const T = { verifiedExchanges: 1 };
const circle = async (n = 2) => {
  const first = await makeUser(T);
  const group = await makeGroup(first.user);
  const rest = [];
  for (let i = 1; i < n; i++) rest.push(await makeUser({ group, ...T }));
  return { group, users: [first, ...rest] };
};
let k = 0;
const listing = async (u, hours = 1, category = "general_assistance") =>
  (await api.post("/api/v1/listings").set(auth(u.token)).send({ title: `L${++k}`, category, estimatedHours: hours })).body.data._id;
const request = (u, listingId, hours) => api.post("/api/v1/transactions").set(auth(u.token)).send({ listingId, hours });
const act = (u, id, verb, body) => api.patch(`/api/v1/transactions/${id}/${verb}`).set(auth(u.token)).send(body);
const doc = (u) => User.findById(u.user._id).lean();
const open = async (hours = 1) => {
  const { users: [p, r] } = await circle();
  const id = (await request(r, await listing(p, hours), hours)).body.data._id;
  return { p, r, id };
};

/* ---------- invariants ---------- */
test("credits are conserved and every balance matches its statement over every end state", async () => {
  const { users } = await circle(7);
  const [r, ...providers] = users;
  const total = async () => (await User.find({ _id: { $in: users.map((u) => u.user._id) } }).lean()).reduce((s, u) => s + u.credits + u.heldCredits, 0);
  const start = await total();
  const make = async (p) => (await request(r, await listing(p, 0.5), 0.5)).body.data._id;
  const paths = [
    async (p, id) => { await act(p, id, "accept"); await act(p, id, "execute"); await act(r, id, "confirm"); },
    async (p, id) => { await act(p, id, "accept"); await act(r, id, "cancel"); },
    async (p, id) => { await act(r, id, "cancel"); },
    async (p, id) => { await act(p, id, "accept"); await act(r, id, "dispute", { reason: "x" }); },
    async (p, id) => { await act(p, id, "accept"); await act(p, id, "cancel", { reason: "busy" }); },
  ];
  for (let i = 0; i < paths.length; i++) {
    await paths[i](providers[i], await make(providers[i]));
    assert.equal(await total(), start, `path ${i}`);
  }
  for (const u of users) {
    const d = await doc(u);
    const rows = await CreditEntry.find({ user: u.user._id }).lean();
    assert.ok(d.credits >= 0 && d.heldCredits >= 0);
    // makeUser writes no welcome entry, so the statement starts from the 50 default
    assert.equal(50 + rows.reduce((s, e) => s + e.delta, 0), d.credits);
    assert.equal(rows.reduce((s, e) => s + (e.heldDelta || 0), 0), d.heldCredits);
  }
});

test("an outsider cannot touch someone else's exchange through any route", async () => {
  const { p, r, id } = await open();
  const outsider = await makeUser(T);
  for (const verb of ["accept", "execute", "confirm", "dispute", "cancel", "extend"]) {
    const res = await act(outsider, id, verb, { hours: 1 });
    assert.ok([403, 404].includes(res.status), `${verb}: ${res.status}`);
  }
  for (const verb of ["issue", "scan", "trace"]) {
    const res = await api.post(`/api/v1/transactions/${id}/proof/${verb}`).set(auth(outsider.token)).send({ phase: "start", code: "AAAAAA", points: [] });
    assert.ok(res.status >= 400 && res.status < 500, `proof ${verb}: ${res.status}`);
  }
  assert.equal((await Transaction.findById(id)).status, "REQUESTED");
});

test("malformed ids are 4xx on every :id route, never 500", async () => {
  const u = await makeUser(T);
  const calls = [
    ["patch", "/transactions/nope/accept"], ["patch", "/transactions/nope/confirm"], ["patch", "/transactions/nope/cancel"],
    ["delete", "/listings/nope"], ["post", "/help-requests/nope/accept"], ["patch", "/help-requests/nope/cancel"],
    ["patch", "/carbon/activities/nope/reverse"], ["get", "/carbon/rides/nope"], ["post", "/carbon/rides/nope/code"],
    ["post", "/groups/nope/primary"], ["post", "/groups/nope/leave"],
  ];
  const bad = [];
  for (const [m, url] of calls) {
    const res = await api[m](`/api/v1${url}`).set(auth(u.token)).send({});
    if (res.status < 400 || res.status >= 500) bad.push(`${m} ${url} -> ${res.status}`);
  }
  assert.deepEqual(bad, []);
});

test("parallel carbon logs cannot slip past a daily cap", async () => {
  const u = await makeUser();
  const res = await Promise.all(Array.from({ length: 10 }, () =>
    api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "walk_cycle", distanceKm: 20 })));
  assert.equal(res.filter((r) => r.status === 201).length, 3); // 60 km a day
});

/* ---------- confirmed bugs ---------- */
test("BUG-06 an exchange accepted for a provider near the 400 cap can still be completed", async () => {
  const { p, r, id } = await open();
  await User.updateOne({ _id: p.user._id }, { credits: 400 });
  if ((await act(p, id, "accept")).status !== 200) return; // refusing up front would be fine
  await act(p, id, "execute");
  const res = await act(r, id, "confirm");
  assert.equal(res.status, 200, res.body.message);
});

test("BUG-07 a settlement claim left behind by a crash does not block the exchange forever", async () => {
  const { p, r, id } = await open();
  await act(p, id, "accept"); await act(p, id, "execute");
  await Transaction.updateOne({ _id: id }, { settlingAt: new Date(Date.now() - 86400000) });
  const res = await act(r, id, "confirm");
  assert.equal(res.status, 200, res.body.message);
});

test("BUG-08 an exchange cannot be cancelled while its payment is being settled", async () => {
  const { p, r, id } = await open();
  await act(p, id, "accept");
  await Transaction.updateOne({ _id: id }, { settlingAt: new Date() });
  const res = await act(r, id, "cancel");
  assert.equal(res.status, 409, `cancel returned ${res.status}`);
});

test("BUG-09 the timeout job does not overwrite an exchange completed after it read it", async () => {
  const { p, id } = await open();
  await act(p, id, "accept"); await act(p, id, "execute");
  await Transaction.updateOne({ _id: id }, { confirmationDeadline: new Date(Date.now() - 1000) });
  const { resolveExpiredConfirmations } = await import("../../src/services/timeBanking/confirmationTimeout.js");
  const find = Transaction.find;
  Transaction.find = function (q) {
    if (!q?.confirmationDeadline) return find.apply(this, arguments);
    return { limit: async (n) => {
      const docs = await find.call(Transaction, q).limit(n);
      await Transaction.updateOne({ _id: id }, { status: "COMPLETED" }); // the other request wins here
      return docs;
    } };
  };
  try { await resolveExpiredConfirmations(); } finally { Transaction.find = find; }
  assert.equal((await Transaction.findById(id)).status, "COMPLETED");
});

test("parallel requests cannot exceed the 5 open exchange limit", async () => {
  const { users: [r, ...providers] } = await circle(11);
  const ids = [];
  for (const p of providers) ids.push(await listing(p, 0.25));
  await Promise.all(ids.map((l) => request(r, l, 0.25)));
  const n = await Transaction.countDocuments({ receiver: r.user._id });
  assert.equal(n, 5, `${n} open exchanges created`);
});

test("parallel help posts cannot exceed the 3 open post limit", async () => {
  const { users: [r] } = await circle();
  await Promise.all(Array.from({ length: 10 }, (_, i) => api.post("/api/v1/help-requests").set(auth(r.token))
    .send({ title: `help ${i}`, category: "general_assistance", hours: 0.25, deadline: new Date(Date.now() + 86400000).toISOString() })));
  const n = await HelpRequest.countDocuments({ owner: r.user._id });
  assert.equal(n, 3);
});

test("BUG-12 insights for a zero-emission month show no NaN", async () => {
  const u = await makeUser();
  await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: "walk_cycle", distanceKm: 2 });
  const { generateInsights } = await import("../../src/services/insights/recommendationEngine.js");
  assert.doesNotMatch(JSON.stringify(await generateInsights(u.user._id)), /NaN/);
});

test("BUG-05 (API) a built-in object name as a food item is a 400, not a 500", async () => {
  const u = await makeUser();
  const res = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "food", subtype: "toString" });
  assert.equal(res.status, 400, `${res.status} ${res.body.message}`);
});

test("BUG-01 (API) a numeric subtype with a fast GPS trace is a 400, not a 500", async () => {
  const u = await makeUser();
  const t0 = Date.now() - 600000;
  const trace = Array.from({ length: 61 }, (_, i) => ({ lat: 30 + i * 0.005, lng: 76, t: t0 + i * 10000, acc: 5 }));
  const res = await api.post("/api/v1/carbon/activities").set(auth(u.token)).send({ domain: "transportation", subtype: 7, trace });
  assert.equal(res.status, 400, `${res.status} ${res.body.message}`);
});

test("BUG-13 queued suggestion feedback survives a failed replay", async () => {
  const u = await makeUser();
  const Cache = (await import("../../src/models/RecommendationCache.js")).default;
  await Cache.collection.insertOne({ user: u.user._id, pendingFeedback: [{ recommendationId: "r1", eventType: "accepted" }] });
  const { replayPendingFeedback } = await import("../../src/services/insights/recommendationBridge.js");
  await replayPendingFeedback(u.user);
  assert.equal((await Cache.collection.findOne({ user: u.user._id })).pendingFeedback.length, 1);
});

/* ---------- timeout job, admin "pay" and the 14-day auto-refund ---------- */
test("timeout job: each branch ends in the right state and moves the right credits", async () => {
  const { resolveExpiredConfirmations } = await import("../../src/services/timeBanking/confirmationTimeout.js");
  const run = async (patch) => {
    const x = await open();
    await act(x.p, x.id, "accept");
    await Transaction.updateOne({ _id: x.id }, { status: "EXECUTED", confirmationDeadline: new Date(Date.now() - 1000), ...patch });
    await resolveExpiredConfirmations();
    return { ...x, t: await Transaction.findById(x.id).lean(), payer: await doc(x.r), payee: await doc(x.p) };
  };
  const paid = await run({ receiverConfirmed: true });
  assert.deepEqual([paid.t.status, paid.payer.credits, paid.payer.heldCredits, paid.payee.credits], ["COMPLETED", 40, 0, 60]);
  for (const patch of [{ providerConfirmed: true }, { receiverConfirmed: true, hoursReducedBy: "receiver" }, {}]) {
    const x = await run(patch);
    assert.deepEqual([x.t.status, x.payer.heldCredits, x.payee.credits], ["DISPUTED", 10, 50], JSON.stringify(patch));
  }
});

test("disputes: admin pay settles once; auto-refund waits 14 days and skips proven delivery", async () => {
  const { resolveDispute, autoRefundStaleDisputes } = await import("../../src/services/timeBanking/transactionService.js");
  const disputed = async () => { const x = await open(); await act(x.p, x.id, "accept"); await act(x.r, x.id, "dispute", { reason: "x" }); return x; };
  const a = await disputed();
  await resolveDispute({ admin: null, txnId: a.id, outcome: "pay" });
  await assert.rejects(resolveDispute({ admin: null, txnId: a.id, outcome: "pay" }));
  assert.equal((await doc(a.p)).credits, 60);

  const fresh = await disputed(), stale = await disputed(), proven = await disputed();
  const age = (id, days, extra = {}) => Transaction.collection.updateOne({ _id: new Transaction.base.Types.ObjectId(id) }, { $set: { updatedAt: new Date(Date.now() - days * 86400000), ...extra } });
  await age(fresh.id, 13.9); await age(stale.id, 14.1); await age(proven.id, 30, { riskFlags: ["disputed_after_proof"] });
  await autoRefundStaleDisputes();
  const status = async (x) => (await Transaction.findById(x.id)).status;
  assert.deepEqual([await status(fresh), await status(stale), await status(proven)], ["DISPUTED", "CANCELLED", "DISPUTED"]);
  assert.equal((await doc(stale.r)).credits, 50);
});

/* ---------- edges of the fixes for 06-09 ---------- */
test("the cap counts earnings already due, even when two accepts arrive together", async () => {
  const { users: [p, r1, r2] } = await circle(3);
  const l = await listing(p);
  const ids = [(await request(r1, l, 1)).body.data._id, (await request(r2, l, 1)).body.data._id];
  await User.updateOne({ _id: p.user._id }, { credits: 390 }); // room for exactly one
  const res = await Promise.all(ids.map((id) => act(p, id, "accept")));
  assert.deepEqual(res.map((x) => x.status).sort(), [200, 409]);
  const i = res.findIndex((x) => x.status === 200);
  await act(p, ids[i], "execute");
  assert.equal((await act([r1, r2][i], ids[i], "confirm")).status, 200);
  assert.equal((await doc(p)).credits, 400);
});

test("a recent claim still blocks confirm, cancel and dispute", async () => {
  const { p, r, id } = await open();
  await act(p, id, "accept"); await act(p, id, "execute");
  await Transaction.updateOne({ _id: id }, { settlingAt: new Date(Date.now() - 4 * 60000) });
  assert.equal((await act(r, id, "confirm")).status, 409);
  assert.equal((await act(r, id, "dispute", { reason: "x" })).status, 409);
  assert.equal((await doc(r)).heldCredits, 10);
});

test("after a crash that already paid, retry finishes without paying twice and nothing can refund it", async () => {
  const { p, r, id } = await open();
  await act(p, id, "accept"); await act(p, id, "execute");
  // what a standalone server leaves behind if it dies right after paying
  await User.updateOne({ _id: r.user._id }, { heldCredits: 0 });
  await User.updateOne({ _id: p.user._id }, { credits: 60 });
  await Transaction.updateOne({ _id: id }, { "escrow.state": "settled", settlingAt: new Date(Date.now() - 600000) });
  // the timeout job must not park it either: an admin could then pay it a second time
  await Transaction.updateOne({ _id: id }, { confirmationDeadline: new Date(Date.now() - 1000) });
  const { resolveExpiredConfirmations } = await import("../../src/services/timeBanking/confirmationTimeout.js");
  await resolveExpiredConfirmations();
  assert.equal((await Transaction.findById(id).lean()).status, "EXECUTED");
  assert.equal((await act(p, id, "cancel", { reason: "x" })).status, 409);
  assert.equal((await act(r, id, "dispute", { reason: "x" })).status, 409);
  const res = await act(r, id, "confirm");
  assert.equal(res.status, 200, res.body.message);
  assert.deepEqual([(await doc(p)).credits, (await doc(r)).credits], [60, 40]);
});

test("cancel and dispute leave no claim behind", async () => {
  for (const verb of ["cancel", "dispute"]) {
    const { p, r, id } = await open();
    await act(p, id, "accept");
    assert.equal((await act(r, id, verb, { reason: "x" })).status, 200);
    assert.equal((await Transaction.findById(id).lean()).settlingAt, undefined, verb);
  }
});
