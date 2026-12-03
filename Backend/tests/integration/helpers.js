// Shared setup for database-backed tests. Starts an in-memory MongoDB REPLICA
// SET (so multi-document transactions are exercised exactly as on Atlas).
// First run downloads a MongoDB binary (~100 MB) and caches it.
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";

let replSet;
export let indexesLimited = false;

export const boot = async () => {
  // TEST_MONGO_URI lets the suite run against any MongoDB-compatible server
  // (a local mongod, Atlas test cluster, or FerretDB) when the in-memory
  // binary cannot be downloaded. The database is dropped first.
  if (process.env.TEST_MONGO_URI) {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
  } else {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    process.env.MONGO_URI = replSet.getUri("stbct_test");
  }
  process.env.JWT_SECRET = "integration-test-secret";
  process.env.ENGINE_SHARED_SECRET = "engine-test-secret";
  process.env.ADMIN_EMAILS = "admin@test.dev";

  const { default: app } = await import("../../src/app.js");
  const { default: connectDB } = await import("../../src/config/db.js");
  const { runIndexMigrations, grandfatherLegacyUsers } = await import("../../src/config/migrations.js");
  const { registerGamificationListeners } = await import("../../src/services/gamification/pointsService.js");

  await connectDB();
  if (process.env.TEST_MONGO_URI) {
    // These tests WIPE the database first. Refuse anything that isn't clearly
    // a test database, so a copied production connection string can't erase
    // real users: the database name must contain "test".
    const name = mongoose.connection.db.databaseName;
    if (!/test/i.test(name)) {
      await mongoose.disconnect();
      throw new Error(`Refusing to run integration tests on database "${name}": they delete everything in it. Use a database whose name contains "test", e.g. .../carbonclock_test`);
    }
    await mongoose.connection.db.dropDatabase();
  }
  // On a MongoDB-compatible server without partial/TTL index support
  // (FerretDB), index creation is allowed to fail; the duplicate-claim tests
  // that depend on those indexes are then skipped via `indexesLimited`.
  const tolerant = (p) => (process.env.TEST_MONGO_URI ? p.catch((e) => { indexesLimited = true; console.warn("[test] index skipped:", e.message); }) : p);
  await tolerant(runIndexMigrations());
  await grandfatherLegacyUsers();
  registerGamificationListeners();

  // Make sure unique/partial indexes exist before the first test runs.
  await Promise.all(Object.values(mongoose.models).map((m) => tolerant(m.init())));
  return { app, api: request(app) };
};

export const shutdown = async () => {
  await mongoose.disconnect();
  await replSet?.stop();
};

let n = 0;
/** Creates a verified user (+ optionally puts them in a group) and returns { user, token }. */
export const makeUser = async ({ email, group, credits, ...extra } = {}) => {
  const { default: User } = await import("../../src/models/User.js");
  const { signToken } = await import("../../src/middleware/auth.js");
  n += 1;
  const user = await User.create({
    firstName: `Test${n}`,
    lastName: "User",
    email: email || `user${n}@test.dev`,
    password: "Str0ng!Passw0rd",
    isVerified: true,
    ...(credits !== undefined ? { credits } : {}),
    ...extra,
  });
  if (group) {
    group.members.push(user._id);
    group.refreshStatus();
    await group.save();
    user.groups.push(group._id);
    await user.save();
  }
  return { user, token: signToken(user._id) };
};

export const makeGroup = async (owner) => {
  const { default: FriendGroup } = await import("../../src/models/FriendGroup.js");
  const group = await FriendGroup.create({
    name: "Test Circle",
    inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    owner: owner._id,
    members: [owner._id],
  });
  owner.groups.push(group._id);
  await owner.save();
  return group;
};

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

/** Polls until `fn` returns truthy (event listeners run just after the response). */
export const waitFor = async (fn, { timeout = 3000, step = 50 } = {}) => {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, step));
  }
};
