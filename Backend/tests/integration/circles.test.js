// First-time user journey + friend circles (create / code / join / limits).
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const signUp = async (first, email) => {
  const r = await api.post("/api/v1/auth/register").send({ firstName: first, lastName: "K", email, password: "Str0ng!Passw0rd" });
  assert.equal(r.status, 201, r.body.message);
  // verify the email the way the link in the email would
  const { default: User } = await import("../../src/models/User.js");
  await User.updateOne({ email }, { $set: { isVerified: true } });
  const login = await api.post("/api/v1/auth/login").send({ email, password: "Str0ng!Passw0rd" });
  assert.equal(login.status, 200, login.body.message);
  return { token: login.body.data.token, user: login.body.data.user };
};

test("FIRST-TIME USER: sign up -> personal circle -> logs carbon -> creates a circle with a code -> friend joins -> same circle, services visible both ways", async () => {
  const asha = await signUp("Asha", "asha.first@test.dev");
  // a brand-new account already has a personal circle and 50 welcome credits
  let mine = (await api.get("/api/v1/groups").set(auth(asha.token))).body.data;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].isOwner, true);
  assert.match(mine[0].inviteCode, /^[A-Z0-9]{6}$/);

  // first carbon entries: bus trip, LPG cylinder, electricity
  for (const body of [
    { domain: "transportation", subtype: "public_transit", distanceKm: 12 },
    { domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2" },
    { domain: "electricity", subtype: "grid_electricity", kwh: 6 },
  ]) {
    const r = await api.post("/api/v1/carbon/activities").set(auth(asha.token)).send(body);
    assert.equal(r.status, 201, r.body.message);
  }

  // create a circle -> becomes her active circle, code generated
  const c = await api.post("/api/v1/groups").set(auth(asha.token)).send({ name: "Hostel C", description: "Block C friends" });
  assert.equal(c.status, 201, c.body.message);
  const code = c.body.data.inviteCode;
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  mine = (await api.get("/api/v1/groups").set(auth(asha.token))).body.data;
  assert.equal(mine.find((g) => g.inviteCode === code).isActive, true);

  // friend joins with the code -> same circle, also active for him
  const ravi = await signUp("Ravi", "ravi.first@test.dev");
  const j = await api.post("/api/v1/group/join").set(auth(ravi.token)).send({ inviteCode: code.toLowerCase() });
  assert.equal(j.status, 200, j.body.message);
  assert.match(j.body.message, /active circle/);
  const hisCircles = (await api.get("/api/v1/groups").set(auth(ravi.token))).body.data;
  const shared = hisCircles.find((g) => g.inviteCode === code);
  assert.ok(shared, "Ravi must see the shared circle");
  assert.equal(shared.isActive, true);
  assert.equal(shared.memberCount, 2);
  assert.deepEqual(shared.members.map((m) => m.name).sort(), ["Asha K", "Ravi K"]);

  // joining again is harmless and says so
  const again = await api.post("/api/v1/group/join").set(auth(ravi.token)).send({ inviteCode: code });
  assert.match(again.body.message, /already in/);

  // BOTH directions: Ravi's offer is visible to Asha (it used to go to his solo circle)
  const rl = await api.post("/api/v1/listings").set(auth(ravi.token)).send({ title: "Cycle repair", category: "home_repair", estimatedHours: 1 });
  assert.equal(rl.status, 201);
  const al = await api.post("/api/v1/listings").set(auth(asha.token)).send({ title: "Python tutoring", category: "tutoring_in_person", estimatedHours: 1 });
  const ashaSees = (await api.get("/api/v1/listings").set(auth(asha.token))).body.data.map((l) => l.title);
  const raviSees = (await api.get("/api/v1/listings").set(auth(ravi.token))).body.data.map((l) => l.title);
  assert.ok(ashaSees.includes("Cycle repair"), "Asha must see Ravi's service");
  assert.ok(raviSees.includes("Python tutoring"), "Ravi must see Asha's service");

  // and he can request it
  const req = await api.post("/api/v1/transactions").set(auth(ravi.token)).send({ listingId: al.body.data._id, hours: 1 });
  assert.equal(req.status, 201, req.body.message);

  // dashboard summary works for a first-time user with cooking gas logged
  const sum = await api.get("/api/v1/carbon/summary").set(auth(asha.token));
  if (!process.env.TEST_DB_FLAVOR) {
    assert.equal(sum.status, 200);
    assert.ok(sum.body.data.byDomain.some((d) => d.domain === "cooking_fuel"));
  }
});

test("CIRCLES: wrong / malformed codes, foreign-circle requests and switching active circle", async () => {
  const a = await makeUser();
  const outsider = await makeUser();
  const bad = await api.post("/api/v1/group/join").set(auth(outsider.token)).send({ inviteCode: "ZZZZZZ" });
  assert.equal(bad.status, 404);
  const malformed = await api.post("/api/v1/group/join").set(auth(outsider.token)).send({ inviteCode: "hi" });
  assert.equal(malformed.status, 400);

  const g = (await api.post("/api/v1/groups").set(auth(a.token)).send({ name: "Private" })).body.data;
  const l = (await api.post("/api/v1/listings").set(auth(a.token)).send({ title: "Secret help", category: "general_assistance", estimatedHours: 1 })).body.data;
  assert.equal(l.group, g.id);
  // a listing id alone must not let a stranger request across circles
  const foreign = await api.post("/api/v1/transactions").set(auth(outsider.token)).send({ listingId: l._id, hours: 1 });
  assert.equal(foreign.status, 403);

  // switch active circle back to the personal one
  const groups = (await api.get("/api/v1/groups").set(auth(a.token))).body.data;
  const other = groups.find((x) => x.id !== g.id);
  if (other) {
    assert.equal((await api.post(`/api/v1/groups/${other.id}/primary`).set(auth(a.token))).status, 200);
    const now = (await api.get("/api/v1/groups").set(auth(a.token))).body.data;
    assert.equal(now.find((x) => x.id === other.id).isActive, true);
  }
  assert.equal((await api.post(`/api/v1/groups/${g.id}/primary`).set(auth(outsider.token))).status, 403);
});

test("CIRCLES: the 50-member cap (sequential)", async () => {
  const owner = await makeUser();
  const g = (await api.post("/api/v1/groups").set(auth(owner.token)).send({ name: "Big" })).body.data;
  const { default: FriendGroup } = await import("../../src/models/FriendGroup.js");
  const { default: mongoose } = await import("mongoose");
  await FriendGroup.updateOne({ _id: g.id }, { $push: { members: { $each: Array.from({ length: 48 }, () => new mongoose.Types.ObjectId()) } } });
  const [u1, u2] = [await makeUser(), await makeUser()];
  const r1 = await api.post("/api/v1/group/join").set(auth(u1.token)).send({ inviteCode: g.inviteCode });
  assert.equal(r1.status, 200);
  assert.match(r1.body.message, /50 members/);
  const r2 = await api.post("/api/v1/group/join").set(auth(u2.token)).send({ inviteCode: g.inviteCode });
  assert.equal(r2.status, 400);
  assert.match(r2.body.message, /50-member limit/);
  assert.equal((await FriendGroup.findById(g.id)).status, "ACTIVE");
});

// Needs real MongoDB (atomic single-document updates). FerretDB-over-SQLite
// loses concurrent $push updates, so this runs in CI / on Atlas, not there.
test("CIRCLES: 50-member cap holds when people join at the same moment",
  { skip: process.env.TEST_DB_FLAVOR === "ferretdb" && "needs MongoDB's atomic document updates" }, async () => {
  const owner = await makeUser();
  const g = (await api.post("/api/v1/groups").set(auth(owner.token)).send({ name: "Race" })).body.data;
  const { default: FriendGroup } = await import("../../src/models/FriendGroup.js");
  const { default: mongoose } = await import("mongoose");
  await FriendGroup.updateOne({ _id: g.id }, { $push: { members: { $each: Array.from({ length: 47 }, () => new mongoose.Types.ObjectId()) } } });
  const joiners = await Promise.all(Array.from({ length: 5 }, () => makeUser()));
  const res = await Promise.all(joiners.map((u) => api.post("/api/v1/group/join").set(auth(u.token)).send({ inviteCode: g.inviteCode })));
  assert.equal(res.filter((r) => r.status === 200).length, 2);
  const after = (await FriendGroup.findById(g.id)).members.map(String);
  assert.equal(after.length, 50);
  assert.equal(joiners.filter((u) => after.includes(String(u.user._id))).length, 2); // nobody told "joined" is missing
});

test("CIRCLES: invite-code guessing is rate-limited per account", async () => {
  const u = await makeUser();
  let last;
  for (let i = 0; i < 21; i++) last = await api.post("/api/v1/group/join").set(auth(u.token)).send({ inviteCode: `QQQQ${String(i).padStart(2, "0").replace(/0/g, "Q").replace(/1/g, "R")}` });
  assert.equal(last.status, 429);
});
