// QA round (29 Nov): abuse cases found by the QA team, kept as permanent tests.
// The concurrency test needs genuine MongoDB (atomic $inc) and is skipped on
// the FerretDB stand-in; it runs in GitHub CI on the in-memory replica set.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const listing = async (token, title = "QA tutoring") => {
  const r = await api.post("/api/v1/listings").set(auth(token)).send({ title, category: "tutoring_in_person", estimatedHours: 1 });
  assert.equal(r.status, 201, r.body.message);
  return r.body.data;
};

test("OVERDRAFT: 5 providers accept at the same moment, the receiver only has 30 credits -> exactly 3 reservations, never negative",
  { skip: process.env.TEST_DB_FLAVOR === "ferretdb" && "needs MongoDB's atomic document updates" }, async () => {
  const { default: User } = await import("../../src/models/User.js");
  const recv = await makeUser({ credits: 30 });
  const group = await makeGroup(recv.user);
  const provs = [];
  for (let i = 0; i < 5; i++) provs.push(await makeUser({ group }));
  const txns = [];
  for (const p of provs) {
    const l = await listing(p.token, `Overdraft ${txns.length}`);
    const r = await api.post("/api/v1/transactions").set(auth(recv.token)).send({ listingId: l._id, hours: 1 });
    assert.equal(r.status, 201, r.body.message);
    txns.push({ id: r.body.data._id, token: p.token });
  }
  const res = await Promise.all(txns.map((t) => api.patch(`/api/v1/transactions/${t.id}/accept`).set(auth(t.token))));
  const accepted = res.filter((r) => r.status === 200).length;
  const u = await User.findById(recv.user._id).lean();
  assert.equal(accepted, 3, `accepted ${accepted}: ${res.map((r) => r.status).join(",")}`);
  assert.equal(u.credits, 0);
  assert.equal(u.heldCredits, 30);
});

test("HOURS: junk hours on a request are refused, empty hours use the listing's estimate", async () => {
  const recv = await makeUser();
  const group = await makeGroup(recv.user);
  const prov = await makeUser({ group });
  const l = await listing(prov.token);
  for (const hours of ["abc", "1; drop", 0, -2, 0.01, 99, { $gt: 0 }, [1]]) {
    const r = await api.post("/api/v1/transactions").set(auth(recv.token)).send({ listingId: l._id, hours });
    assert.equal(r.status, 400, `hours ${JSON.stringify(hours)} gave ${r.status}`);
  }
  const ok = await api.post("/api/v1/transactions").set(auth(recv.token)).send({ listingId: l._id });
  assert.equal(ok.status, 201, ok.body.message);
  assert.equal(ok.body.data.credits, 10);
});

test("TEXT LIMITS: oversized listing titles, descriptions and circle names are refused", async () => {
  const u = await makeUser();
  await makeGroup(u.user);
  const long = await api.post("/api/v1/listings").set(auth(u.token)).send({ title: "x".repeat(101), category: "tutoring_in_person", estimatedHours: 1 });
  assert.equal(long.status, 400);
  const desc = await api.post("/api/v1/listings").set(auth(u.token)).send({ title: "Fine", description: "y".repeat(601), category: "tutoring_in_person", estimatedHours: 1 });
  assert.equal(desc.status, 400);
  const circle = await api.post("/api/v1/groups").set(auth(u.token)).send({ name: "z".repeat(61) });
  assert.equal(circle.status, 400);
});

test("RIDES: a shared ride must have 2-6 people; a wrong count is refused, not quietly changed", async () => {
  const d = await makeUser();
  for (const participants of [1, 7, 40, "abc", 2.5]) {
    const r = await api.post("/api/v1/carbon/rides").set(auth(d.token)).send({ distanceKm: 8, participants, location: { lat: 30.34, lng: 76.39, acc: 15 } });
    assert.equal(r.status, 400, `participants ${JSON.stringify(participants)} gave ${r.status}`);
  }
  const ok = await api.post("/api/v1/carbon/rides").set(auth(d.token)).send({ distanceKm: 8, participants: 3, location: { lat: 30.34, lng: 76.39, acc: 15 } });
  assert.equal(ok.status, 201, ok.body.message);
});
