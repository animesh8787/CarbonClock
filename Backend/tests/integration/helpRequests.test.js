// "Ask for help" and the other Time Bank points from the team's design board.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const T = { verifiedExchanges: 1 };
const inHours = (h) => new Date(Date.now() + h * 3600000).toISOString();
const Model = async (name) => (await import(`../../src/models/${name}.js`)).default;
const post = (u, body) => api.post("/api/v1/help-requests").set(auth(u.token)).send({ title: "Fix my cycle puncture", category: "home_repair", hours: 1, deadline: inHours(24), ...body });
const take = (u, id) => api.post(`/api/v1/help-requests/${id}/accept`).set(auth(u.token));
const board = async (u) => (await api.get("/api/v1/help-requests").set(auth(u.token))).body.data;

const circle = async (n = 2) => {
  const first = await makeUser(T);
  const group = await makeGroup(first.user);
  const rest = [];
  for (let i = 1; i < n; i++) rest.push(await makeUser({ group, ...T }));
  return { group, users: [first, ...rest] };
};

test("HELP: a post is visible to the circle only; validation is strict", async () => {
  const { users: [owner, friend] } = await circle(2);
  const outsider = await makeUser(T);
  for (const bad of [{ title: "x" }, { category: "teleport" }, { hours: 20 }, { deadline: inHours(0.1) }, { deadline: inHours(24 * 40) }, { deadline: "soon" }]) {
    assert.equal((await post(owner, bad)).status, 400, JSON.stringify(bad));
  }
  const r = await post(owner, { title: "<b>Fix</b> my cycle" });
  assert.equal(r.status, 201, r.body.message);
  assert.equal(r.body.data.title, "bFix/b my cycle", "markup characters are stripped");
  assert.equal((await board(friend)).open.length, 1);
  assert.equal((await board(outsider)).open.length, 0);
  assert.equal((await take(owner, r.body.data._id)).status, 400, "can't take your own");
  assert.equal((await take(outsider, r.body.data._id)).status, 403, "outsiders can't take a circle-only post");
});

test("HELP: five friends tap 'I can help' at once - exactly one gets it, credits are reserved once", async () => {
  const { users: [owner, ...friends] } = await circle(6);
  const id = (await post(owner, { hours: 2 })).body.data._id;
  const rs = await Promise.all(friends.map((f) => take(f, id)));
  const winners = rs.filter((r) => r.status === 200);
  assert.equal(winners.length, 1, rs.map((r) => `${r.status} ${r.body.message}`).join(" | "));
  assert.ok(rs.filter((r) => r.status === 409).every((r) => /already took/.test(r.body.message)));
  const Txn = await Model("Transaction");
  const txns = await Txn.find({ helpRequest: id });
  assert.equal(txns.length, 1);
  assert.equal(txns[0].status, "ACCEPTED");
  assert.equal(txns[0].title, "Fix my cycle puncture");
  const U = await Model("User");
  const o = await U.findById(owner.user._id);
  assert.deepEqual([o.credits, o.heldCredits], [30, 20], "20 credits reserved exactly once");
});

test("HELP: a helper who drops out gives a reason, the post reopens, reliability records it", async () => {
  const { users: [owner, helper, other] } = await circle(3);
  const id = (await post(owner)).body.data._id;
  const txnId = (await take(helper, id)).body.data.transaction._id;
  const c = await api.patch(`/api/v1/transactions/${txnId}/cancel`).set(auth(helper.token)).send({ reason: "Can't make it in time" });
  assert.equal(c.status, 200, c.body.message);
  assert.equal(c.body.data.cancelReason, "Can't make it in time");
  const U = await Model("User");
  assert.equal((await U.findById(helper.user._id)).dropouts, 1);
  const o = await U.findById(owner.user._id);
  assert.deepEqual([o.credits, o.heldCredits], [50, 0], "reservation returned in full - no credit penalty");
  const reopened = (await board(other)).open.find((p) => p.id === id);
  assert.ok(reopened, "the request is back on the board for someone else");
  assert.equal(reopened.reopenedCount, 1);
  assert.equal((await take(other, id)).status, 200);
});

test("HELP: friends of friends see 'extended' posts, need one verified exchange, and must use the QR check-in", async () => {
  const { group: g1, users: [owner] } = await circle(1);
  const bridge = await makeUser({ group: g1, ...T });
  const g2 = await makeGroup(bridge.user);
  const newbie = await makeUser({ group: g2 });            // no verified exchange yet
  const trusted = await makeUser({ group: g2, ...T });
  const circleOnly = (await post(owner, { title: "Circle only please" })).body.data._id;
  const extended = (await post(owner, { title: "Anyone nearby?", audience: "extended", category: "general_assistance" })).body.data._id;
  const seen = (await board(trusted)).open;
  assert.ok(seen.some((p) => p.id === extended && p.fromExtended));
  assert.ok(!seen.some((p) => p.id === circleOnly), "circle-only posts never leave the circle");
  assert.equal((await take(newbie, extended)).status, 403);
  const r = await take(trusted, extended);
  assert.equal(r.status, 200, r.body.message);
  assert.equal(r.body.data.transaction.requireProof, true);
  const quick = await api.patch(`/api/v1/transactions/${r.body.data.transaction._id}/execute`).set(auth(trusted.token));
  assert.equal(quick.status, 400);
  assert.match(quick.body.message, /QR check-in/);
});

test("HELP: an untaken post expires at its deadline; at most 3 open posts", async () => {
  const { users: [owner, friend] } = await circle(2);
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await post(owner, { title: `Task number ${i}` })).body.data._id);
  assert.equal((await post(owner, { title: "One too many" })).status, 409);
  const H = await Model("HelpRequest");
  await H.updateOne({ _id: ids[0] }, { $set: { deadline: new Date(Date.now() - 60000) } });
  const b = await board(friend);
  assert.ok(!b.open.some((p) => p.id === ids[0]));
  assert.equal((await H.findById(ids[0])).status, "EXPIRED");
  assert.equal((await take(friend, ids[0])).status, 409);
});

test("DEADLINE: the person who asked can extend (max 3, ≤ 14 days); others can't", async () => {
  const { users: [owner, helper] } = await circle(2);
  const id = (await post(owner)).body.data._id;
  const txnId = (await take(helper, id)).body.data.transaction._id;
  const ext = (u, hours) => api.patch(`/api/v1/transactions/${txnId}/extend`).set(auth(u.token)).send({ hours });
  assert.equal((await ext(helper, 24)).status, 403);
  assert.equal((await ext(owner, 0)).status, 400);
  assert.equal((await ext(owner, 999)).status, 400);
  for (let i = 0; i < 3; i++) assert.equal((await ext(owner, 24)).status, 200);
  assert.equal((await ext(owner, 24)).status, 400, "a 4th extension is refused");
  const Txn = await Model("Transaction");
  const t = await Txn.findById(txnId);
  assert.equal(t.extensions, 3);
  assert.ok(t.scheduledFor - Date.now() <= 14 * 86400000 + 5000);
});

test("ONLINE: remote services get a private meeting room on accept; in-person ones don't", async () => {
  const { users: [owner, helper] } = await circle(2);
  const remote = (await post(owner, { title: "Help with Excel formulas", category: "digital_help" })).body.data._id;
  const inPerson = (await post(owner, { title: "Carry a cupboard", category: "general_assistance" })).body.data._id;
  const a = (await take(helper, remote)).body.data.transaction;
  const b = (await take(helper, inPerson)).body.data.transaction;
  assert.match(a.meetingUrl, /^https:\/\/meet\.jit\.si\/CarbonClock-[\w-]{6}-[\w-]{12}$/);
  assert.equal(b.meetingUrl, undefined);
  const outsiderView = await api.get("/api/v1/transactions").set(auth((await makeUser()).token));
  assert.ok(!JSON.stringify(outsiderView.body.data).includes("meet.jit.si"), "only the two people see the room");
});

test("SUSPENSION: a timed suspension blocks the Time Bank and lifts by itself", async () => {
  const admin = await makeUser({ email: "admin@test.dev" });
  const { users: [u, friend] } = await circle(2);
  const s = await api.post(`/api/v1/admin/users/${u.user._id}/suspend`).set(auth(admin.token)).send({ reason: "Repeated no-shows", days: 7 });
  assert.equal(s.status, 200, s.body.message);
  assert.ok(s.body.data.until);
  const blocked = await post(u, {});
  assert.equal(blocked.status, 403);
  assert.match(blocked.body.message, /until/);
  assert.equal((await api.post(`/api/v1/admin/users/${u.user._id}/suspend`).set(auth(admin.token)).send({ reason: "bad length", days: 400 })).status, 400);
  const U = await Model("User");
  await U.updateOne({ _id: u.user._id }, { $set: { "suspended.until": new Date(Date.now() - 1000) } });
  assert.equal((await post(u, {})).status, 201, "expired suspension no longer blocks");
  assert.equal((await api.get("/api/v1/auth/me").set(auth(u.token))).body.data.user.suspended, false);
  void friend;
});

test("RELIABILITY: shown on listings once a helper has 3+ exchanges", async () => {
  const { users: [p, r] } = await circle(2);
  const U = await Model("User");
  await api.post("/api/v1/listings").set(auth(p.token)).send({ title: "Maths tutoring", category: "tutoring_in_person", estimatedHours: 1 });
  let l = (await api.get("/api/v1/listings").set(auth(r.token))).body.data[0];
  assert.equal(l.provider.reliability.pct, null);
  assert.equal(l.provider.dropouts, undefined, "raw counters aren't exposed");
  await U.updateOne({ _id: p.user._id }, { $set: { servicesProvided: 9, dropouts: 1 } });
  l = (await api.get("/api/v1/listings").set(auth(r.token))).body.data[0];
  assert.equal(l.provider.reliability.pct, 90);
});
