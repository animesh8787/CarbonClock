// Hostile input on every write route and query string, plus ride and analytics edges.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, makeUser, makeGroup, auth } from "./helpers.js";

process.env.RECOMMENDATION_ENGINE_URL = "http://127.0.0.1:1";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const WRITE = [
  ["post", "/auth/register"], ["post", "/auth/login"], ["post", "/auth/verify-email"], ["post", "/auth/resend-verification"],
  ["post", "/auth/forgot-password"], ["post", "/auth/reset-password"], ["patch", "/auth/profile"], ["post", "/profile/avatar"],
  ["post", "/contact"], ["post", "/feedback"], ["post", "/listings"], ["post", "/transactions"], ["post", "/transactions/scan"],
  ["post", "/help-requests"], ["post", "/carbon/activities"], ["post", "/carbon/rides"], ["post", "/carbon/rides/join"],
  ["post", "/group/join"], ["post", "/groups"], ["post", "/insights/feedback"],
  ["post", "/admin/users/ID/suspend"], ["post", "/admin/transactions/ID/resolve"],
];
const X = "a".repeat(5000);
const ID = "0123456789abcdef01234567";
const junk = [null, [], [1], 7, "text", true];
const keys = ["email", "password", "firstName", "lastName", "region", "token", "title", "category", "hours", "estimatedHours", "listingId", "deadline",
  "domain", "subtype", "distanceKm", "from", "to", "trace", "evidence", "kwh", "servings", "occurredAt", "code", "qr", "rideId", "inviteCode", "name",
  "message", "rating", "recommendationId", "eventType", "outcome", "participants", "location", "groupId", "page", "ownsEV"];
const bodies = [
  {}, [], [null],
  ...junk.map((v) => Object.fromEntries(keys.map((k) => [k, v]))),
  Object.fromEntries(keys.map((k) => [k, X])),
  Object.fromEntries(keys.map((k) => [k, "toString"])),
  { domain: "transportation", subtype: "petrol_car", distanceKm: 5, trace: [null, 1, "x"] },
  { domain: "transportation", subtype: "petrol_car", from: { lat: "a" }, to: [] },
  { domain: "electricity", subtype: "grid", evidence: { kind: "bill" } },
  { domain: "transportation", subtype: "public_transit", distanceKm: 3, evidence: { kind: "ticket" } },
  { domain: "food", subtype: "veg_thali", occurredAt: "not-a-date" },
];

test("no write route answers 5xx to hostile bodies", async () => {
  const owner = await makeUser({ email: "admin@test.dev" });
  await makeGroup(owner.user);
  const bad = new Set();
  let token = owner.token;
  let i = 0;
  for (const body of bodies) {
    if (++i % 3 === 0) token = (await makeUser()).token; // stay under per-user rate limits
    for (const [m, route] of WRITE) {
      const url = `/api/v1${route.replace("ID", ID)}`;
      const t = route.startsWith("/admin") ? owner.token : token;
      const res = await api[m](url).set(auth(t)).set("Content-Type", "application/json").send(JSON.stringify(body));
      if (res.status >= 500) bad.add(`${m} ${route} -> ${res.status} ${res.body.message} :: ${JSON.stringify(body).slice(0, 90)}`);
    }
  }
  assert.deepEqual([...bad].slice(0, 25), []);
});

test("non-JSON and broken JSON bodies are 4xx", async () => {
  const u = await makeUser();
  for (const [type, body] of [["application/json", "{bad"], ["text/plain", "hello"], ["application/x-www-form-urlencoded", "a[$gt]=1"]]) {
    const res = await api.post("/api/v1/listings").set(auth(u.token)).set("Content-Type", type).send(body);
    assert.ok(res.status >= 400 && res.status < 500, `${type}: ${res.status}`);
  }
});

test("no read route answers 5xx to hostile query strings", async () => {
  const u = await makeUser({ email: "admin2@test.dev" });
  await makeGroup(u.user);
  const bad = [];
  const paths = ["/listings", "/listings/matches", "/transactions", "/carbon/summary", "/carbon/compare", "/carbon/activities", "/leaderboards", "/points", "/group", "/groups", "/help-requests", "/credits/statement", "/insights", "/challenges"];
  const queries = ["?months=-1&limit=-1&page=-1", "?months=1e9&limit=1e9&page=1e9", "?months[]=a&status[]=b&groupId[]=c&category[]=d", "?groupId=nope&category=toString&status=nope&months=abc&limit=abc"];
  for (const p of paths)
    for (const q of queries) {
      const res = await api.get(`/api/v1${p}${q}`).set(auth(u.token));
      if (res.status >= 500) bad.push(`${p}${q} -> ${res.status} ${res.body.message}`);
    }
  assert.deepEqual(bad, []);
});

test("BUG-14 a ride join never reports failure after it has already logged the rider", async () => {
  const driver = await makeUser(), rider = await makeUser();
  const log = await api.post("/api/v1/carbon/activities").set(auth(driver.token)).send({ domain: "transportation", subtype: "shared_ride", distanceKm: 1195, participants: 2 });
  assert.equal(log.status, 201, log.body.message);
  const ride = (await api.post("/api/v1/carbon/rides").set(auth(driver.token)).send({ distanceKm: 10 })).body.data;
  const res = await api.post("/api/v1/carbon/rides/join").set(auth(rider.token)).send({ rideId: ride.rideId, code: ride.code });
  const Activity = (await import("../../src/models/CarbonActivity.js")).default;
  const logged = await Activity.countDocuments({ user: rider.user._id });
  assert.equal(res.status < 300, logged === 1, `join answered ${res.status} "${res.body.message}" but the rider has ${logged} record(s)`);
});

test("BUG-15 activities per active user counts only the same 30 days", async () => {
  const mongoose = (await import("mongoose")).default;
  const db = mongoose.connection.db;
  await db.collection("carbonactivities").deleteMany({});
  const admin = (await mongoose.model("User").findOne({ email: "admin@test.dev" })) || (await makeUser({ email: "admin@test.dev" })).user;
  const { signToken } = await import("../../src/middleware/auth.js");
  const u = await makeUser();
  const old = new Date(Date.now() - 100 * 86400000);
  const row = { user: u.user._id, domain: "food", subtype: "veg_thali", emissionsGrams: 1, savedGrams: 0, isReversal: false };
  await db.collection("carbonactivities").insertMany([{ ...row, occurredAt: new Date(), createdAt: new Date() }, ...Array.from({ length: 9 }, () => ({ ...row, occurredAt: old, createdAt: old }))]);
  await db.collection("transactions").deleteMany({});
  const res = await api.get("/api/v1/admin/analytics").set(auth(signToken(admin._id, admin.tokenVersion)));
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.engagement.activitiesPerActiveUser, 1);
});
