// Boundary tests for the pure functions. Tests named BUG-xx assert the CORRECT
// behaviour, so they fail until the product code is fixed.
import test from "node:test";
import assert from "node:assert/strict";
import { strictNumber, hoursToCredits } from "../../src/utils/units.js";
import { startOfIstDay, istWeekKey, istWeekRange, istMonthKey } from "../../src/utils/ist.js";
import { currentCode, verifyCode, parseQrPayload } from "../../src/services/verification/proofCodes.js";
import { analyseTrace, cleanTrace, colocated, sanitiseLocation, MODE_SPEED_BANDS } from "../../src/services/verification/geoVerify.js";
import { billableHours, canSelfReport, isMirrorSwap, proofLevel } from "../../src/services/verification/trustPolicy.js";
import { billEvidence, ticketEvidence } from "../../src/services/verification/documentEvidence.js";
import { calculate } from "../../src/services/carbonTracking/carbonCalculationEngine.js";
import { TRANSPORT_MODE_KEYS } from "../../src/config/constants.js";
import { FOOD, CONSUMPTION } from "../../src/data/scientificEmissionFactors.js";
import { IST_OFFSET_MS } from "../../src/utils/ist.js";

const DAY = 86400000;
const istDate = (offsetDays = 0) => new Date(Date.now() + IST_OFFSET_MS + offsetDays * DAY).toISOString().slice(0, 10);

/* ---------- numbers ---------- */
test("strictNumber refuses everything that is not a plain number", () => {
  for (const bad of ["1e3", "0x10", "-5", "", " ", "12abc", "12345678", "1.1234567", "∞", null, undefined, [], {}, true, NaN, Infinity])
    assert.ok(Number.isNaN(strictNumber(bad)), `accepted ${String(bad)}`);
  assert.equal(strictNumber("  5 "), 5);
  assert.equal(strictNumber("1234567.123456"), 1234567.123456);
  assert.equal(strictNumber(-5), -5); // real numbers pass through; callers must range-check
});

test("hours to credits rounding", () => {
  assert.deepEqual([0.25, 0.5, 1, 1.25, 8].map((h) => hoursToCredits(h, 10)), [3, 5, 10, 13, 80]);
});

/* ---------- IST ---------- */
test("IST day rolls over at 18:30Z", () => {
  assert.equal(startOfIstDay(new Date("2026-12-01T18:29:59.999Z")).toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(startOfIstDay(new Date("2026-12-01T18:30:00.000Z")).toISOString(), "2026-12-01T18:30:00.000Z");
});

test("IST week: Sunday→Monday, year end, W53 and leap day", () => {
  assert.equal(istWeekKey("2026-12-31T06:00:00Z"), "2026-W53");
  assert.equal(istWeekKey("2027-01-03T18:29:59Z"), "2026-W53");
  assert.equal(istWeekKey("2027-01-03T18:30:00Z"), "2027-W01");
  const r = istWeekRange("2027-01-03T18:30:00Z");
  assert.equal(r.start.toISOString(), "2027-01-03T18:30:00.000Z");
  assert.equal(r.end - r.start, 7 * DAY);
  assert.equal(istMonthKey("2028-02-29T18:30:00Z"), "2028-03");
});

/* ---------- proof codes ---------- */
test("proof code: exactly the current and two past 30 s steps", () => {
  const t = 30_000 * 1000;
  const { code } = currentCode("a", "start", t);
  assert.equal(verifyCode("a", "start", code, t + 89_999), true);
  assert.equal(verifyCode("a", "start", code, t + 90_000), false);
  assert.equal(verifyCode("a", "start", code, t - 1), false); // not accepted from the future
  assert.equal(verifyCode("a", "start", `  ${code.toLowerCase()} `, t), true);
  for (const bad of [code + "A", code.slice(1), "", 123456, null]) assert.equal(verifyCode("a", "start", bad, t), false);
});

test("QR payload with the wrong shape is rejected", () => {
  for (const bad of ["CCPROOF:1:txn:id:start", "CCPROOF:1:txn:id:start:ABCDEF:x", "CCPROOF:2:txn:id:start:ABCDEF", "", null, 42])
    assert.equal(parseQrPayload(bad), null);
});

/* ---------- GPS ---------- */
const M_PER_DEG = 111194.93;
// straight northbound walk: `kmh` for `sec` seconds, one fix every `step` s
const trace = (kmh, sec = 600, step = 10, t0 = Date.now() - sec * 1000) =>
  Array.from({ length: Math.floor(sec / step) + 1 }, (_, i) => ({
    lat: 30 + (i * step * (kmh / 3.6)) / M_PER_DEG, lng: 76, t: t0 + i * step * 1000, acc: 5,
  }));

test("every mode: speed just inside the band verifies, just outside is flagged", () => {
  for (const [mode, { min, max }] of Object.entries(MODE_SPEED_BANDS)) {
    assert.equal(analyseTrace(trace(max * 0.98), mode).verdict, "verified", `${mode} under max`);
    assert.equal(analyseTrace(trace(max * 1.03), mode).verdict, "flagged", `${mode} over max`);
    // 3600 s so that even the slowest mode covers well over 200 m
    assert.equal(analyseTrace(trace(min * 1.05, 3600, 60), mode).verdict, "verified", `${mode} over min`);
    assert.equal(analyseTrace(trace(min * 0.9, 3600, 60), mode).verdict, "flagged", `${mode} under min`);
  }
});

test("traces that are too small are insufficient", () => {
  assert.equal(analyseTrace([], "walk_cycle").verdict, "insufficient");
  assert.equal(analyseTrace(trace(20, 20), "walk_cycle").verdict, "insufficient"); // under 60 s
  assert.equal(analyseTrace(trace(2, 300), "walk_cycle").verdict, "insufficient"); // under 200 m
  assert.equal(analyseTrace("nope", "walk_cycle").verdict, "insufficient");
});

test("more than two teleports flags a trip, two do not", () => {
  const spoof = (n) => {
    const p = trace(30, 1200, 10);
    for (let k = 1; k <= n; k++) p[k * 20] = { ...p[k * 20], lng: 77 }; // 96 km sideways and back = 2 jumps
    return analyseTrace(p, "petrol_car").verdict;
  };
  assert.equal(spoof(1), "verified");
  assert.equal(spoof(2), "flagged");
});

test("cleanTrace drops bad points and duplicate timestamps, then sorts", () => {
  const out = cleanTrace([
    { lat: 1, lng: 1, t: 3, acc: 80 }, { lat: 1, lng: 1, t: 1 }, { lat: 1, lng: 1, t: 1 },
    { lat: 91, lng: 1, t: 4 }, { lat: 1, lng: 181, t: 5 }, { lat: 1, lng: 1, t: 6, acc: 81 }, null, {},
  ]);
  assert.deepEqual(out.map((p) => p.t), [1, 3]);
});

test("BUG-01 a non-text mode on a too-fast trace is judged, not a crash", () => {
  assert.doesNotThrow(() => analyseTrace(trace(200, 600, 10), 123));
});

test("colocation tolerance is capped and bad latitude is unknown", () => {
  const a = { lat: 30, lng: 76, acc: 1e9 };
  assert.equal(colocated(a, { lat: 30 + 219 / M_PER_DEG, lng: 76, acc: 1e9 }).ok, true);
  assert.equal(colocated(a, { lat: 30 + 225 / M_PER_DEG, lng: 76, acc: 1e9 }).ok, false);
  assert.equal(colocated(a, { lat: "x", lng: 76 }).known, false);
  assert.equal(sanitiseLocation({ lat: 30, lng: "x" }), null);
});

test("BUG-02 a location with an unreadable longitude is 'unknown', not 'known and apart'", () => {
  assert.equal(colocated({ lat: 30, lng: 76 }, { lat: 30, lng: "x" }).known, false);
});

/* ---------- trust ---------- */
test("billable hours follow measured time, floor 0.25, ceiling agreed", () => {
  const h = (measuredMinutes, hours = 2) => billableHours({ hours, proof: { measuredMinutes } });
  assert.deepEqual([0, 5, 6, 20, 21, 500].map((m) => h(m)), [0.25, 0.25, 0.5, 0.5, 0.75, 2]);
  assert.equal(h(undefined), 2);
});

test("self report opens at exactly 14 days or one verified exchange", () => {
  const now = Date.now();
  assert.equal(canSelfReport({ createdAt: new Date(now - 14 * DAY) }, now), true);
  assert.equal(canSelfReport({ createdAt: new Date(now - 14 * DAY + 1000) }, now), false);
  assert.equal(canSelfReport({ createdAt: new Date(now), verifiedExchanges: 1 }, now), true);
  assert.equal(canSelfReport(null), false);
});

test("mirror swap: ±0.25 h within 72 h", () => {
  const txn = { provider: "a", receiver: "b", hours: 1 };
  const prior = (hours, ago) => [{ provider: "b", receiver: "a", hours, completedAt: new Date(Date.now() - ago) }];
  assert.equal(isMirrorSwap(txn, prior(1.25, DAY)), true);
  assert.equal(isMirrorSwap(txn, prior(1.5, DAY)), false);
  assert.equal(isMirrorSwap(txn, prior(1, 3 * DAY + 5000)), false);
});

test("proof level ladder", () => {
  const p = (a, b) => ({ category: "home_repair", proof: { checkIn: { at: 1, colocated: a }, checkOut: { at: 2, colocated: b } } });
  assert.equal(proofLevel({}), "none");
  assert.equal(proofLevel(p(true, false)), "qr");
  assert.equal(proofLevel(p(true, undefined)), "qr_colocated");
});

/* ---------- documents ---------- */
const bill = (o = {}) => ({ units: 100, consumerNo: "AB12345", billDate: istDate(-1), ...o });

test("bill limits", () => {
  for (const bad of [{ units: 0 }, { units: 20000 }, { units: "x" }, { days: 93 }, { days: -1 }, { billDate: istDate(-121) }])
    assert.throws(() => billEvidence(bill(bad)), JSON.stringify(bad));
  assert.equal(billEvidence(bill({ units: 19999, days: 92, billDate: istDate(-120) })).verified, true);
  assert.equal(billEvidence(bill({ days: 0 })).periodDays, 30);
  assert.equal(billEvidence(bill({ edited: true })).verified, false);
  assert.throws(() => billEvidence({ units: 5 })); // nothing to fingerprint
});

test("same bill typed differently has the same fingerprint", () => {
  assert.equal(billEvidence(bill({ consumerNo: "ab-123 45" })).evidence.fingerprint, billEvidence(bill()).evidence.fingerprint);
});

test("BUG-03 a bill dated in the future is refused", () => {
  assert.throws(() => billEvidence(bill({ billDate: istDate(30) })));
});

test("ticket date window and distance/mode checks", () => {
  const t = (o = {}, km = 10) => ticketEvidence({ ticketNo: "T1", operator: "PRTC", date: istDate(0), ...o }, { subtype: "public_transit", km });
  assert.equal(t().status, "verified");
  assert.equal(t({ date: istDate(-1) }).status, "verified");
  assert.throws(() => t({ date: istDate(-2) }));
  assert.throws(() => t({ date: istDate(1) }));
  assert.equal(t({}, 80).status, "verified");
  assert.equal(t({}, 80.1).status, "flagged");
  assert.equal(t({ mode: "rail_metro" }).status, "flagged");
  assert.throws(() => ticketEvidence({}, { subtype: "petrol_car", km: 1 }));
});

/* ---------- calculator ---------- */
const calc = (domain, subtype, payload) => calculate({ domain, subtype, payload, user: { region: "IN-PB" } });
const sane = (r, label) => {
  assert.ok(Number.isInteger(r.emissionsGrams) && r.emissionsGrams >= 0, `${label} emissions ${r.emissionsGrams}`);
  assert.ok(Number.isInteger(r.savedGrams) && r.savedGrams >= 0, `${label} saved ${r.savedGrams}`);
};

test("every transport mode, food and consumption item gives non-negative whole grams", () => {
  for (const m of TRANSPORT_MODE_KEYS)
    for (const d of [1, 1000, 2_000_000]) sane(calc("transportation", m, { distanceMetres: d, participants: 2 }), `${m} ${d}`);
  for (const k of Object.keys(FOOD)) sane(calc("food", k, { servings: 20 }), k);
  for (const k of Object.keys(CONSUMPTION)) sane(calc("consumption", k, { quantity: 50 }), k);
});

test("calculator refuses out-of-range input", () => {
  const bad = [
    ["transportation", "petrol_car", { distanceMetres: 0 }], ["transportation", "petrol_car", { distanceMetres: -1 }],
    ["transportation", "petrol_car", { distanceMetres: 2_000_001 }], ["transportation", "boat", { distanceMetres: 1 }],
    ["transportation", "shared_ride", { distanceMetres: 1000, participants: 1 }],
    ["transportation", "public_transit", { distanceMetres: 1000, startTime: "2026-01-01T10:00Z", endTime: "2026-01-01T10:00Z" }],
    ["electricity", "grid", { kwh: 0 }], ["electricity", "grid", { kwh: 201 }], ["electricity", "grid", { kwh: 1, periodDays: 93 }],
    ["food", "veg_thali", { servings: 0.49 }], ["food", "veg_thali", { servings: 20.01 }], ["food", "dragon_steak", {}],
    ["consumption", "jeans", { quantity: 0 }], ["consumption", "jeans", { quantity: 51 }], ["consumption", "yacht", {}],
    ["cooking_fuel", "lpg_cylinder", { cylinders: 0 }], ["cooking_fuel", "lpg_cylinder", { cylinders: 7 }],
    ["cooking_fuel", "lpg_cylinder", { cylinders: 1, cylinderKg: 10 }], ["cooking_fuel", "png", { scm: 151 }],
    ["nothing", "x", {}],
  ];
  for (const [d, s, p] of bad) assert.throws(() => calc(d, s, p), (e) => e.statusCode === 400 || e.status === 400, `${d} ${s} ${JSON.stringify(p)}`);
});

test("BUG-04 range messages state the real minimum", () => {
  assert.throws(() => calc("food", "veg_thali", { servings: 0.4 }), /0\.5/);
});

test("BUG-05 built-in object names are refused as items, modes and cylinder sizes", () => {
  const bad = [];
  for (const name of ["toString", "constructor", "__proto__"])
    for (const [d, s, p] of [["food", name, {}], ["consumption", name, {}], ["cooking_fuel", "lpg_cylinder", { cylinders: 1, cylinderKg: name }]]) {
      try { bad.push(`${d} ${name} accepted: ${JSON.stringify(calc(d, s, p))}`); }
      catch (e) { if ((e.statusCode || e.status) !== 400) bad.push(`${d} ${name}: ${e.message}`); }
    }
  assert.deepEqual(bad, []);
});
