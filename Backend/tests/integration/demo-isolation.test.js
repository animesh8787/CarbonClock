// Demo seed data must never leak into real users' charts or the admin's
// usage figures, and must be removable without touching real data.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { boot, shutdown, makeUser, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const seed = (...args) => execFileSync(process.execPath, ["scripts/seedDemo.js", ...args], {
  env: { ...process.env, MONGO_URI: process.env.TEST_MONGO_URI || process.env.MONGO_URI_USED, DEMO_PASSWORD: "Demo-Seed-2026!", NODE_ENV: "test" },
  encoding: "utf8",
});

test("seed → real user → analytics → remove: demo data stays out of everything real", { timeout: 120000 }, async (t) => {
  if (!process.env.TEST_MONGO_URI) { t.skip("needs TEST_MONGO_URI (the seed runs as a separate process against the same DB)"); return; }
  const out = seed();
  assert.match(out, /Demo ready/);

  const real = await makeUser({ email: "real.student@test.dev" });
  const log = await api.post("/api/v1/carbon/activities").set(auth(real.token)).send({ domain: "food", subtype: "veg_thali", servings: 1 });
  assert.equal(log.status, 201);

  // the real user's dashboard is only their own single entry
  const sum = (await api.get("/api/v1/carbon/summary").set(auth(real.token))).body.data;
  assert.equal(sum.activityCount, 1);
  assert.equal(sum.emissionsKg, 0.928);
  // and their circle comparison never contains demo people
  const cmp = (await api.get("/api/v1/carbon/compare").set(auth(real.token))).body.data;
  assert.ok(cmp.people.every((p) => !/Asha|Ravi|Meena/.test(p.name)));

  // admin analytics: demo accounts excluded from every figure
  const admin = await makeUser({ email: "admin@test.dev" });
  const a = (await api.get("/api/v1/admin/analytics").set(auth(admin.token))).body.data;
  assert.equal(a.demoAccountsExcluded, 3);
  assert.equal(a.totals.users, 2, "real student + admin only");
  assert.equal(a.carbon.activities, 1, "765 demo activities not counted");

  // remove: demo gone, real user's data untouched
  const rm = seed("--remove");
  assert.match(rm, /Removed 3 demo accounts/);
  const after2 = (await api.get("/api/v1/carbon/summary").set(auth(real.token))).body.data;
  assert.equal(after2.activityCount, 1);
  const { default: User } = await import("../../src/models/User.js");
  assert.equal(await User.countDocuments({ isDemo: true }), 0);
  assert.equal(await User.countDocuments({ email: "real.student@test.dev" }), 1);
});

test("the seed refuses to overwrite a real account that happens to use a demo email", { timeout: 60000 }, async (t) => {
  if (!process.env.TEST_MONGO_URI) { t.skip("needs TEST_MONGO_URI"); return; }
  await makeUser({ email: "asha.demo@carbonclock.in" }); // a REAL account
  assert.throws(() => seed(), /NOT a demo account/);
});
