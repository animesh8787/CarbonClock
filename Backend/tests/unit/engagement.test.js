// Dashboard habit signals: streak and weekly low-carbon trips (POINT 5, 28 Nov).
import test from "node:test";
import assert from "node:assert/strict";
import { engagementFrom } from "../../src/services/carbonTracking/dashboardAggregator.js";

// Friday 27 Nov 2026, 18:00 IST
const NOW = new Date("2026-11-27T12:30:00Z");
const daysAgo = (n, hourIst = 10) => new Date(Date.UTC(2026, 10, 27 - n, hourIst, 0) - 330 * 60000);
const a = (n, extra = {}) => ({ domain: "food", subtype: "veg_thali", emissionsGrams: 900, savedGrams: 0, occurredAt: daysAgo(n), ...extra });

test("streak counts consecutive IST days ending today", () => {
  const e = engagementFrom([a(0), a(1), a(2), a(4)], NOW);
  assert.equal(e.streakDays, 3);
  assert.equal(e.loggedToday, 1);
});

test("nothing logged yet today: the streak still counts up to yesterday", () => {
  assert.equal(engagementFrom([a(1), a(2)], NOW).streakDays, 2);
  assert.equal(engagementFrom([a(2), a(3)], NOW).streakDays, 0, "a missed day breaks it");
});

test("a scanned monthly bill is one entry on one day - it cannot fake a 31-day streak", () => {
  const bill = a(0, { domain: "electricity", subtype: "grid_electricity", emissionsGrams: 133650, inputs: { periodDays: 31 } });
  const e = engagementFrom([bill], NOW);
  assert.equal(e.streakDays, 1);
  assert.equal(e.todayEmissionsKg, 4.311, "today shows one day's share of the bill");
});

test("IST day boundary: 00:30 IST counts for the new day", () => {
  const justAfterMidnight = { ...a(0), occurredAt: new Date(Date.UTC(2026, 10, 26, 19, 0)) }; // 27 Nov 00:30 IST
  assert.equal(engagementFrom([justAfterMidnight], NOW).loggedToday, 1);
});

test("weekly goal counts only low-carbon trips from Monday 00:00 IST", () => {
  const trips = [
    a(0, { domain: "transportation", subtype: "rail_metro" }),
    a(1, { domain: "transportation", subtype: "public_transit" }),
    a(2, { domain: "transportation", subtype: "petrol_car" }),      // not low-carbon
    a(3, { domain: "transportation", subtype: "walk_cycle" }),      // Tuesday: this week
    a(5, { domain: "transportation", subtype: "shared_ride" }),     // Sunday 22 Nov: last week
  ];
  const e = engagementFrom(trips, NOW);
  assert.equal(e.weekLowCarbonTrips, 3);
  assert.equal(e.weeklyTripGoal, 5);
});

test("QA 29 Nov: back-dated entries logged today don't build a streak (days come from createdAt)", () => {
  const now = new Date();
  const acts = [0, 1, 2, 3, 4, 5, 6].map((n) => ({ ...a(n), createdAt: now }));
  assert.equal(engagementFrom(acts, now).streakDays, 1);
});
