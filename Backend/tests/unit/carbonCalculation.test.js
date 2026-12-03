import test from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../../src/services/carbonTracking/carbonCalculationEngine.js";
import { calcSharedRide, calcElectricVehicle, calcWalkCycle, calcStandard, calcPublicTransit } from "../../src/services/carbonTracking/transport.js";

const user = { region: "IN-PB" };
const km = (n) => n * 1000;

test("petrol car: 10 km = 1700 g (170 g/km), no saving vs the solo-car baseline", () => {
  const r = calculate({ domain: "transportation", subtype: "petrol_car", payload: { distanceMetres: km(10) }, user });
  assert.equal(r.emissionsGrams, 1700);
  assert.equal(r.savedGrams, 0);
});

test("bus emits less than the solo car, and the saving is the difference", () => {
  const r = calculate({ domain: "transportation", subtype: "public_transit", payload: { distanceMetres: km(10) }, user });
  assert.equal(r.emissionsGrams, 960);
  assert.equal(r.savedGrams, 740);
});

test("EV is never zero: 10 km x 150 Wh/km x 675 g/kWh = 1013 g", () => {
  const r = calcElectricVehicle({ distanceMetres: km(10), region: "IN-PB" });
  assert.equal(r.emissionsGrams, 1013);
  assert.ok(r.emissionsGrams > 0);
  assert.equal(r.verificationStatus, "unverified"); // typed trip = self-reported; GPS upgrades it
});

test("EV with no/unknown region falls back to national mix and is flagged, not zeroed", () => {
  const r = calcElectricVehicle({ distanceMetres: km(10), region: undefined });
  assert.equal(r.emissionsGrams, 1013);
  assert.equal(r.verificationStatus, "flagged");
});

test("walk/cycle emits 0 and saves the full solo-car trip", () => {
  const r = calcWalkCycle({ distanceMetres: km(5) });
  assert.equal(r.emissionsGrams, 0);
  assert.equal(r.savedGrams, 850);
});

test("shared ride splits emissions between participants", () => {
  const two = calcSharedRide({ distanceMetres: km(10), participants: 2 });
  const four = calcSharedRide({ distanceMetres: km(10), participants: 4 });
  assert.ok(four.emissionsGrams < two.emissionsGrams);
  assert.ok(four.savedGrams > two.savedGrams);
  assert.throws(() => calcSharedRide({ distanceMetres: km(10), participants: 1 }), /at least 2/);
});

test("shared ride is only 'verified' when the code handshake succeeded", () => {
  assert.equal(calcSharedRide({ distanceMetres: km(5), participants: 2, qrVerified: true }).verificationStatus, "verified");
  assert.equal(calcSharedRide({ distanceMetres: km(5), participants: 2 }).verificationStatus, "unverified");
});

test("public transit typed times: plausible -> unverified (plausibility passed), impossible -> flagged", () => {
  const start = "2026-11-01T08:00:00Z";
  const ok = calcPublicTransit({ distanceMetres: km(20), startTime: start, endTime: "2026-11-01T09:00:00Z" }); // 20 km/h
  const bad = calcPublicTransit({ distanceMetres: km(200), startTime: start, endTime: "2026-11-01T09:00:00Z" }); // 200 km/h bus
  assert.equal(ok.verificationStatus, "unverified");
  assert.match(ok.verificationNote, /plausibility passed/);
  assert.equal(bad.verificationStatus, "flagged");
  assert.throws(() => calcPublicTransit({ distanceMetres: km(5), startTime: "2026-11-01T09:00:00Z", endTime: "2026-11-01T08:00:00Z" }), /after start/);
});

test("electricity: kWh x 675 g/kWh (CEA v22.0)", () => {
  const r = calculate({ domain: "electricity", subtype: "grid", payload: { kwh: 10 }, user });
  assert.equal(r.emissionsGrams, 6750);
});

test("food scales with servings", () => {
  const one = calculate({ domain: "food", subtype: "beef", payload: { servings: 1 }, user });
  const two = calculate({ domain: "food", subtype: "beef", payload: { servings: 2 }, user });
  assert.equal(two.emissionsGrams, one.emissionsGrams * 2);
});

test("input validation: missing / implausible / unknown values are rejected", () => {
  const bad = (args, re) => assert.throws(() => calculate({ user, ...args }), re);
  bad({ domain: "transportation", subtype: "petrol_car", payload: {} }, /distance is required/);
  bad({ domain: "transportation", subtype: "petrol_car", payload: { distanceMetres: 3_000_000 } }, /plausible/);
  bad({ domain: "transportation", subtype: "hoverboard", payload: { distanceMetres: 1000 } }, /Unknown transport mode/);
  bad({ domain: "electricity", subtype: "grid", payload: { kwh: 500 } }, /implausible/);
  bad({ domain: "electricity", subtype: "grid", payload: {} }, /Units \(kWh\)/);
  bad({ domain: "electricity", subtype: "grid", payload: { kwh: "0x10" } }, /Units \(kWh\)/);
  bad({ domain: "food", subtype: "beef", payload: { servings: 99 } }, /servings/);
  bad({ domain: "consumption", subtype: "anything", payload: { quantity: 0.0001 } }, /./);
  bad({ domain: "plasma", subtype: "x", payload: {} }, /Unknown carbon domain/);
});

test("results are always finite, non-negative integers (no NaN reaches the database)", () => {
  for (const mode of ["petrol_car", "diesel_car", "cng_car", "two_wheeler", "auto_rickshaw", "public_transit", "rail_metro", "electric_vehicle", "walk_cycle"]) {
    const r = calculate({ domain: "transportation", subtype: mode, payload: { distanceMetres: km(7.3) }, user });
    assert.ok(Number.isInteger(r.emissionsGrams) && r.emissionsGrams >= 0, mode);
    assert.ok(Number.isInteger(r.savedGrams) && r.savedGrams >= 0, mode);
  }
  assert.ok(calcStandard);
});

test("cooking gas: one 14.2 kg LPG cylinder = 42.4 kg CO2 (IPCC 2.985 kg/kg); PNG 10 SCM = 20.2 kg", () => {
  const lpg = calculate({ domain: "cooking_fuel", subtype: "lpg_cylinder", payload: { cylinders: 1, cylinderKg: "14.2" }, user });
  assert.equal(lpg.emissionsGrams, 42387);
  const ftl = calculate({ domain: "cooking_fuel", subtype: "lpg_cylinder", payload: { cylinders: 2, cylinderKg: "5" }, user });
  assert.equal(ftl.emissionsGrams, 29850);
  const png = calculate({ domain: "cooking_fuel", subtype: "png", payload: { scm: 10 }, user });
  assert.equal(png.emissionsGrams, 20200);
  assert.throws(() => calculate({ domain: "cooking_fuel", subtype: "lpg_cylinder", payload: { cylinders: 50 }, user }), /between/);
  assert.throws(() => calculate({ domain: "cooking_fuel", subtype: "lpg_cylinder", payload: { cylinders: 1, cylinderKg: "7" }, user }), /14.2, 5 or 19/);
  assert.throws(() => calculate({ domain: "cooking_fuel", subtype: "png", payload: { scm: 0 }, user }), /SCM/);
});

test("India food: dishes, diet levels, and strict validation", () => {
  const thali = calculate({ domain: "food", subtype: "veg_thali", payload: { servings: 1 }, user });
  assert.equal(thali.emissionsGrams, 928);
  const two = calculate({ domain: "food", subtype: "chicken_biryani", payload: { servings: 2 }, user });
  assert.equal(two.emissionsGrams, 2 * 1893);
  const bad = (subtype, payload, re) => assert.throws(() => calculate({ domain: "food", subtype, payload, user }), re);
  bad("veg_thali", { servings: 0 }, /servings/);
  bad("veg_thali", { servings: "abc" }, /servings/);
  bad("unicorn", { servings: 1 }, /Unknown food/);
  bad({ $ne: 1 }, { servings: 1 }, /Unknown food/);
});

test("shopping can never claim client-supplied savings", () => {
  const r = calculate({ domain: "consumption", subtype: "tshirt", payload: { quantity: 1, savedGrams: 1e12 }, user });
  assert.equal(r.savedGrams, 0);
  assert.throws(() => calculate({ domain: "consumption", subtype: "yacht", payload: { quantity: 1 }, user }), /Unknown item/);
});

test("India lens: drops tips that don't fit Indian homes and uses Indian names", async () => {
  const { indiaLens } = await import("../../src/services/insights/recommendationBridge.js");
  const out = indiaLens([
    { title: "Use Nutritional Yeast Instead of Cheese", body: "x" },
    { title: "Swap Beef for Black Beans", body: "black beans are cheap" },
    { title: "Choose Chickpeas Over Lamb", body: "lamb is high" },
    { title: "Take the Metro Instead", body: "metro" },
  ]);
  assert.deepEqual(out.map((o) => o.title), ["Swap Beef for Rajma", "Choose Chole Over Mutton", "Take the Metro Instead"]);
  assert.equal(out[0].body, "rajma are cheap");
});

test("e-rickshaw and electric scooter: grid-based, split by riders, never zero", () => {
  const er = calculate({ domain: "transportation", subtype: "e_rickshaw", payload: { distanceMetres: 10000 }, user: { region: "IN-PB" } });
  const es = calculate({ domain: "transportation", subtype: "electric_two_wheeler", payload: { distanceMetres: 10000 }, user: { region: "IN-PB" } });
  assert.equal(er.emissionsGrams, Math.round((10 * 70 / 1000) * 675 / 3)); // 158 g
  assert.equal(es.emissionsGrams, Math.round((10 * 30 / 1000) * 675)); // 203 g
  assert.ok(er.savedGrams > 0 && es.savedGrams > 0);
});

test("simultaneous suggestion requests for one user share one engine call", async () => {
  const bridge = await import("../../src/services/insights/recommendationBridge.js");
  // engine unreachable in unit tests -> the call falls back; what matters is that
  // 5 parallel calls resolve to the very same result object (one underlying call)
  const user = { _id: "507f1f77bcf86cd799439011", region: "IN-PB", createdAt: new Date() };
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => bridge.getRecommendations(user)));
  const values = results.map((r) => (r.status === "fulfilled" ? r.value : r.reason));
  assert.ok(values.every((v) => v === values[0]));
});
