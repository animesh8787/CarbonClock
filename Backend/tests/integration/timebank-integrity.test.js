// Time Bank integrity (round 6): device binding, copied GPS, too-short sessions,
// shared-phone accounts, suspension, admin conflict of interest, audit trail.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const SPOT = { lat: 30.3398, lng: 76.3869, acc: 15 };
const near = (m) => ({ ...SPOT, lat: SPOT.lat + m / 111320 });
const PHONE_A = "device-aaaaaaaaaaaaaaaa", PHONE_B = "device-bbbbbbbbbbbbbbbb";

const market = async (category = "home_repair") => {
  const provider = await makeUser();
  const group = await makeGroup(provider.user);
  const receiver = await makeUser({ group });
  const l = await api.post("/api/v1/listings").set(auth(provider.token)).send({ title: "Help", category, estimatedHours: 2 });
  const r = await api.post("/api/v1/transactions").set(auth(receiver.token)).send({ listingId: l.body.data._id, hours: 2 });
  const id = r.body.data._id;
  assert.equal((await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(provider.token))).status, 200);
  return { provider, receiver, group, id };
};
const issue = (tok, id, phase, location, device) =>
  api.post(`/api/v1/transactions/${id}/proof/issue`).set({ ...auth(tok), "X-Device-Id": device }).send({ phase, location });
const scan = (tok, id, phase, code, location, device) =>
  api.post(`/api/v1/transactions/${id}/proof/scan`).set({ ...auth(tok), "X-Device-Id": device }).send({ phase, code, location });
const age = async (id, min) => {
  const { default: T } = await import("../../src/models/Transaction.js");
  await T.updateOne({ _id: id }, { $set: { "proof.checkIn.at": new Date(Date.now() - min * 60000) } });
};
const runSession = async ({ provider, receiver, id }, { pDev = PHONE_A, rDev = PHONE_B, rLoc = near(20), minutes = 30 } = {}) => {
  const s = await issue(provider.token, id, "start", SPOT, pDev);
  const s1 = await scan(receiver.token, id, "start", s.body.data.code, rLoc, rDev);
  assert.equal(s1.status, 200, s1.body.message);
  await age(id, minutes);
  const e = await issue(provider.token, id, "end", SPOT, pDev);
  const s2 = await scan(receiver.token, id, "end", e.body.data.code, rLoc, rDev);
  assert.equal(s2.status, 200, s2.body.message);
  return api.patch(`/api/v1/transactions/${id}/confirm`).set(auth(receiver.token)).send({ rating: 5 });
};

test("one phone can't show the QR and scan it too", async () => {
  const m = await market();
  const s = await issue(m.provider.token, m.id, "start", SPOT, PHONE_A);
  const same = await scan(m.receiver.token, m.id, "start", s.body.data.code, near(10), PHONE_A);
  assert.equal(same.status, 400);
  assert.match(same.body.message, /same phone/);
  const other = await scan(m.receiver.token, m.id, "start", s.body.data.code, near(10), PHONE_B);
  assert.equal(other.status, 200);
});

test("a clean exchange on two phones, 20 m apart, 30 minutes: full points, no risk flags", async () => {
  const done = await runSession(await market());
  assert.equal(done.status, 200, done.body.message);
  assert.equal(done.body.data.transaction.pointsEligible, true);
  assert.deepEqual(done.body.data.transaction.riskFlags, []);
});

test("identical GPS fix on both phones = copied location: credits move, no points", async () => {
  const done = await runSession(await market(), { rLoc: { ...SPOT } });
  assert.equal(done.body.data.completed, true);
  assert.equal(done.body.data.transaction.pointsEligible, false);
  assert.ok(done.body.data.transaction.riskFlags.includes("copied_location"));
});

test("a 3-minute 'session' earns no points", async () => {
  const done = await runSession(await market(), { minutes: 3 });
  assert.equal(done.body.data.transaction.pointsEligible, false);
  assert.ok(done.body.data.transaction.riskFlags.includes("too_short"));
});

test("two accounts that signed in on the same phone earn no points together", async () => {
  const m = await market();
  // both accounts used on PHONE_C at some point (e.g. one person running two accounts)
  for (const t of [m.provider.token, m.receiver.token]) {
    const { default: User } = await import("../../src/models/User.js");
    const { hashDevice } = await import("../../src/middleware/device.js");
    const me = await api.get("/api/v1/auth/me").set(auth(t));
    await User.updateOne({ _id: me.body.data.user.id }, { $push: { devices: { hash: hashDevice("device-cccccccccccccccc"), firstSeen: new Date(), lastSeen: new Date() } } });
  }
  const done = await runSession(m);
  assert.equal(done.body.data.transaction.pointsEligible, false);
  assert.ok(done.body.data.transaction.riskFlags.includes("shared_device"));
  assert.match(done.body.data.transaction.pointsNote, /same phone/);
});

test("signing in records the device (as a hash only)", async () => {
  const email = `dev.${Date.now()}@test.dev`;
  await makeUser({ email });
  const r = await api.post("/api/v1/auth/login").set("X-Device-Id", PHONE_A).send({ email, password: "Str0ng!Passw0rd" });
  assert.equal(r.status, 200);
  assert.equal(JSON.stringify(r.body).includes(PHONE_A), false);
  const { default: User } = await import("../../src/models/User.js");
  const u = await User.findOne({ email }).select("+devices");
  assert.equal(u.devices.length, 1);
  assert.notEqual(u.devices[0].hash, PHONE_A);
});

test("admins: suspend blocks the Time Bank, is audited, can be lifted; admins can't suspend themselves", async () => {
  const admin = await makeUser({ email: "admin@test.dev" });
  const m = await market();
  const pid = (await api.get("/api/v1/auth/me").set(auth(m.provider.token))).body.data.user.id;
  const aid = (await api.get("/api/v1/auth/me").set(auth(admin.token))).body.data.user.id;

  assert.equal((await api.post(`/api/v1/admin/users/${pid}/suspend`).set(auth(m.receiver.token)).send({ reason: "testing" })).status, 403);
  assert.equal((await api.post(`/api/v1/admin/users/${pid}/suspend`).set(auth(admin.token)).send({ reason: "x" })).status, 400);
  assert.equal((await api.post(`/api/v1/admin/users/${aid}/suspend`).set(auth(admin.token)).send({ reason: "self test" })).status, 403);
  const sus = await api.post(`/api/v1/admin/users/${pid}/suspend`).set(auth(admin.token)).send({ reason: "shared-phone pattern" });
  assert.equal(sus.status, 200, sus.body.message);

  const blocked = await api.post(`/api/v1/transactions/${m.id}/proof/issue`).set(auth(m.provider.token)).send({ phase: "start" });
  assert.equal(blocked.status, 403);
  assert.match(blocked.body.message, /suspended/);
  assert.equal((await api.get("/api/v1/carbon/summary").set(auth(m.provider.token))).status, 200, "reading still works");
  assert.equal((await api.get("/api/v1/auth/me").set(auth(m.provider.token))).body.data.user.suspended, true);

  assert.equal((await api.post(`/api/v1/admin/users/${pid}/unsuspend`).set(auth(admin.token)).send({})).status, 200);
  assert.equal((await api.post(`/api/v1/transactions/${m.id}/proof/issue`).set(auth(m.provider.token)).send({ phase: "start" })).status, 200);

  const audit = (await api.get("/api/v1/admin/audit").set(auth(admin.token))).body.data;
  assert.ok(audit.some((a) => a.action === "suspend_user" && a.detail === "shared-phone pattern"));
  assert.ok(audit.some((a) => a.action === "unsuspend_user"));
  assert.equal((await api.get("/api/v1/admin/audit").set(auth(m.receiver.token))).status, 403);
  const risk = await api.get("/api/v1/admin/risk").set(auth(admin.token));
  assert.equal(risk.status, 200);
  assert.ok(Array.isArray(risk.body.data.pairs));
});

test("an admin who is part of a disputed exchange can't resolve it", async () => {
  const { default: User } = await import("../../src/models/User.js");
  const { signToken } = await import("../../src/middleware/auth.js");
  const adminDoc = (await User.findOne({ email: "admin@test.dev" })) || (await makeUser({ email: "admin@test.dev" })).user;
  const adminTok = signToken(adminDoc._id);
  const group = await makeGroup(adminDoc);
  const other = await makeUser({ group });
  const l = await api.post("/api/v1/listings").set(auth(adminTok)).send({ title: "Help", category: "home_repair", estimatedHours: 1, groupId: group._id });
  assert.equal(l.status, 201, l.body.message);
  const r = await api.post("/api/v1/transactions").set(auth(other.token)).send({ listingId: l.body.data._id, hours: 1 });
  const id = r.body.data._id;
  await api.patch(`/api/v1/transactions/${id}/accept`).set(auth(adminTok));
  assert.equal((await api.patch(`/api/v1/transactions/${id}/dispute`).set(auth(other.token)).send({ reason: "never came" })).status, 200);
  const res = await api.post(`/api/v1/admin/transactions/${id}/resolve`).set(auth(adminTok)).send({ outcome: "pay" });
  assert.equal(res.status, 403);
  assert.match(res.body.message, /another admin/);
});

test("falsified readings: impossible daily distance, servings and LPG are refused; normal days are fine", async () => {
  const u = await makeUser();
  const post = (body) => api.post("/api/v1/carbon/activities").set(auth(u.token)).send(body);
  assert.equal((await post({ domain: "transportation", subtype: "walk_cycle", distanceKm: 300 })).status, 400);
  assert.equal((await post({ domain: "transportation", subtype: "walk_cycle", distanceKm: 8 })).status, 201);
  assert.equal((await post({ domain: "food", subtype: "veg_thali", servings: 15 })).status, 201);
  assert.equal((await post({ domain: "food", subtype: "chai", servings: 10 })).status, 400);
  for (let i = 0; i < 4; i++) assert.equal((await post({ domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2" })).status, 201);
  assert.equal((await post({ domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2" })).status, 400);
  for (const junk of ["12abc", "1e400", "-0", "∞", "<script>", "0x10", ""]) {
    const r = await post({ domain: "transportation", subtype: "petrol_car", distanceKm: junk });
    assert.equal(r.status, 400, `distance ${JSON.stringify(junk)} -> ${r.status}`);
  }
  for (const junk of [0, -1, "0", null, "two"]) {
    const r = await post({ domain: "food", subtype: "dal", servings: junk });
    assert.ok(r.status === 400 || (junk === null && r.status === 201), `servings ${JSON.stringify(junk)} -> ${r.status}`);
  }
});

test("dashboard series and circle comparison: undone entries never count; friends compared month by month", async () => {
  const owner = await makeUser();
  const group = await makeGroup(owner.user);
  const friend = await makeUser({ group });
  const a = await api.post("/api/v1/carbon/activities").set(auth(owner.token)).send({ domain: "food", subtype: "mutton_curry_rice", servings: 1 });
  await api.post("/api/v1/carbon/activities").set(auth(owner.token)).send({ domain: "food", subtype: "veg_thali", servings: 1 });
  await api.post("/api/v1/carbon/activities").set(auth(friend.token)).send({ domain: "food", subtype: "dal", servings: 1 });
  await api.patch(`/api/v1/carbon/activities/${a.body.data._id}/reverse`).set(auth(owner.token)).send({ reason: "typo" });

  const sum = (await api.get("/api/v1/carbon/summary").set(auth(owner.token))).body.data;
  assert.equal(sum.emissionsKg, 0.928, "only the veg thali (0.928 kg) remains");
  assert.equal(sum.series.months.length, 12);
  assert.equal(sum.series.dailyEmissionsKg.length, 30);
  assert.equal(sum.series.weeklyEmissionsKg.length, 12);
  assert.equal(sum.series.monthlyByDomainKg.food.at(-1), 0.928);

  const cmp = (await api.get("/api/v1/carbon/compare?metric=emissions&months=6").set(auth(owner.token))).body.data;
  assert.equal(cmp.months.length, 6);
  assert.equal(cmp.people.length, 2);
  assert.equal(cmp.people[0].name !== "You", true, "friend with 0.07 kg ranks first on emissions");
  assert.equal(cmp.myRank, 2);
  assert.equal(cmp.betterIs, "lower");
  const outsider = await makeUser();
  const cmp2 = (await api.get(`/api/v1/carbon/compare?groupId=${group._id}`).set(auth(outsider.token))).body.data;
  assert.ok(!cmp2.people.some((p) => p.name !== "You"), "someone outside the circle never sees its members");
});

test("a provider who tapped 'done' too early can still run the verified QR session", async () => {
  const m = await market();
  const early = await api.patch(`/api/v1/transactions/${m.id}/confirm`).set(auth(m.provider.token)).send({});
  // new accounts can't self-report at all (trust policy, 400); established ones can (200) -
  // either way the verified QR session must still be possible afterwards
  assert.ok([200, 400].includes(early.status), early.body.message);
  const done = await runSession(m);
  assert.equal(done.status, 200, done.body.message);
  assert.equal(done.body.data.completed, true);
  assert.equal(done.body.data.transaction.pointsEligible, true);
});

test("five simultaneous confirms pay the provider exactly once; no credits are created", async () => {
  const m = await market();
  const { default: User } = await import("../../src/models/User.js");
  const pid = (await api.get("/api/v1/auth/me").set(auth(m.provider.token))).body.data.user.id;
  const rid = (await api.get("/api/v1/auth/me").set(auth(m.receiver.token))).body.data.user.id;
  const sum = async () => { const [p, r] = await Promise.all([User.findById(pid), User.findById(rid)]); return p.credits + p.heldCredits + r.credits + r.heldCredits; };
  const before = await sum();
  const p0 = (await User.findById(pid)).credits;
  // run the QR session up to the end scan, then fire 5 confirms at once
  const s = await issue(m.provider.token, m.id, "start", SPOT, PHONE_A);
  await scan(m.receiver.token, m.id, "start", s.body.data.code, near(20), PHONE_B);
  await age(m.id, 30);
  const e = await issue(m.provider.token, m.id, "end", SPOT, PHONE_A);
  await scan(m.receiver.token, m.id, "end", e.body.data.code, near(20), PHONE_B);
  const rs = await Promise.all(Array.from({ length: 5 }, () => api.patch(`/api/v1/transactions/${m.id}/confirm`).set(auth(m.receiver.token)).send({ rating: 5 })));
  const wins = rs.filter((r) => r.status === 200);
  assert.equal(wins.length, 1, rs.map((r) => r.status).join(","));
  const p1 = (await User.findById(pid)).credits;
  assert.equal(p1 - p0, wins[0].body.data.transaction.credits, "paid once, the billed amount");
  assert.equal(await sum(), before, "credits conserved");
});
