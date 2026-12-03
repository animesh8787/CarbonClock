import test from "node:test";
import assert from "node:assert/strict";
import { weekStart, fillWeeks, summariseBehaviour } from "../../src/services/analytics/usageAnalytics.js";
import { isAdminUser } from "../../src/config/admin.js";

test("weekStart snaps to Monday 00:00 IST (= Sunday 18:30 UTC)", () => {
  assert.equal(weekStart(new Date("2026-11-28T15:30:00Z")).toISOString(), "2026-11-22T18:30:00.000Z"); // Sat
  assert.equal(weekStart(new Date("2026-11-22T18:30:00Z")).toISOString(), "2026-11-22T18:30:00.000Z"); // Mon 00:00 IST
  // Sunday 20:00 UTC is already Monday 01:30 IST -> the NEW week
  assert.equal(weekStart(new Date("2026-11-29T20:00:00Z")).toISOString(), "2026-11-29T18:30:00.000Z");
});

test("fillWeeks returns a full 8-week window with zeros for empty weeks", () => {
  const now = new Date("2026-11-28T10:00:00Z");
  // $dateTrunc with timezone Asia/Kolkata returns Monday 00:00 IST instants
  const rows = [{ _id: new Date("2026-11-22T18:30:00Z"), count: 5 }, { _id: new Date("2026-11-01T18:30:00Z"), count: 2 }];
  const out = fillWeeks(rows, now);
  assert.equal(out.length, 8);
  assert.equal(out.at(-1).week, "2026-11-23");
  assert.equal(out.at(-1).count, 5);
  assert.equal(out.find((w) => w.week === "2026-11-02").count, 2);
  assert.equal(out.filter((w) => w.count === 0).length, 6);
  assert.deepEqual(fillWeeks([], now).map((w) => w.count), Array(8).fill(0));
});

test("behaviour change counts only users with data in BOTH windows", () => {
  const r = summariseBehaviour([
    { recent: 80, previous: 100 }, // -20%
    { recent: 120, previous: 100 }, // +20%
    { recent: 50, previous: 100 }, // -50%
    { recent: 30, previous: 0 }, // new user -> excluded
    { recent: 0, previous: 40 }, // went silent -> excluded
  ]);
  assert.equal(r.comparableUsers, 3);
  assert.equal(r.reducedPct, 67);
  assert.equal(r.avgChangePct, -16.7);
});

test("behaviour change with no comparable users is null, not NaN", () => {
  assert.deepEqual(summariseBehaviour([]), { comparableUsers: 0, reducedPct: null, avgChangePct: null });
});

test("admin = verified account whose email is in ADMIN_EMAILS", () => {
  process.env.ADMIN_EMAILS = " Boss@Example.com , second@x.io ";
  assert.equal(isAdminUser({ email: "boss@example.com", isVerified: true }), true);
  assert.equal(isAdminUser({ email: "SECOND@x.io", isVerified: true }), true);
  assert.equal(isAdminUser({ email: "boss@example.com", isVerified: false }), false);
  assert.equal(isAdminUser({ email: "rando@x.io", isVerified: true }), false);
  assert.equal(isAdminUser(null), false);
  delete process.env.ADMIN_EMAILS;
  assert.equal(isAdminUser({ email: "boss@example.com", isVerified: true }), false);
});
