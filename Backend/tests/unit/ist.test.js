import test from "node:test";
import assert from "node:assert/strict";
import { startOfIstDay, istWeekKey, istWeekRange, istMonthKey } from "../../src/utils/ist.js";

test("IST day starts at 18:30 UTC of the previous calendar day", () => {
  // 00:30 IST on 28 Nov = 19:00 UTC on 27 Nov -> belongs to 28 Nov (IST)
  assert.equal(startOfIstDay(new Date("2026-11-27T19:00:00Z")).toISOString(), "2026-11-27T18:30:00.000Z");
  assert.equal(startOfIstDay(new Date("2026-11-27T18:00:00Z")).toISOString(), "2026-11-26T18:30:00.000Z");
});

test("week and month keys follow the IST calendar, not UTC", () => {
  // Sunday 29 Nov 23:00 UTC = Monday 30 Nov 04:30 IST -> week 49
  assert.equal(istWeekKey(new Date("2026-11-29T23:00:00Z")), "2026-W49");
  assert.equal(istWeekKey(new Date("2026-11-29T12:00:00Z")), "2026-W48");
  // 30 Nov 20:00 UTC = 1 Dec 01:30 IST -> December
  assert.equal(istMonthKey(new Date("2026-11-30T20:00:00Z")), "2026-12");
  const { start, end } = istWeekRange(new Date("2026-11-28T10:00:00Z"));
  assert.equal(end - start, 7 * 86400000);
});
