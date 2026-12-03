import test from "node:test";
import assert from "node:assert/strict";
import { getWeekKey, getWeekRange } from "../../src/services/gamification/challengeService.js";
import { pickWeeklyTemplates, CHALLENGE_TEMPLATES } from "../../src/config/challengeTemplates.js";

test("ISO week keys", () => {
  assert.equal(getWeekKey(new Date(2026, 10, 28)), "2026-W48"); // Sat 28 Nov 2026
  assert.equal(getWeekKey(new Date(2026, 0, 1)), "2026-W01");
  assert.equal(getWeekKey(new Date(2026, 11, 31)), "2026-W53");
});

test("week range runs Monday 00:00 IST to the next Monday 00:00 IST", () => {
  const { start, end } = getWeekRange(new Date("2026-11-28T06:00:00Z"));
  assert.equal(start.toISOString(), "2026-11-22T18:30:00.000Z");
  assert.equal(end.toISOString(), "2026-11-29T18:30:00.000Z");
});

test("each week picks 3 distinct challenges, identically for every member", () => {
  for (const wk of ["2026-W47", "2026-W48", "2026-W49", "2027-W01"]) {
    const a = pickWeeklyTemplates(wk).map((t) => t.id);
    const b = pickWeeklyTemplates(wk).map((t) => t.id);
    assert.deepEqual(a, b);
    assert.equal(new Set(a).size, 3);
  }
});

test("the set rotates across weeks, and every template has what the UI needs", () => {
  const sets = new Set(["2026-W44", "2026-W45", "2026-W46", "2026-W47", "2026-W48"].map((w) => pickWeeklyTemplates(w).map((t) => t.id).join()));
  assert.ok(sets.size > 1, "challenges never rotate");
  assert.equal(CHALLENGE_TEMPLATES.length, 5);
  for (const t of CHALLENGE_TEMPLATES) {
    assert.ok(t.id && t.title && t.description && t.icon);
    assert.ok(t.target > 0 && t.pointsReward > 0);
    assert.equal(typeof t.compute, "function");
  }
});
