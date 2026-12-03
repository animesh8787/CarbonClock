import test from "node:test";
import assert from "node:assert/strict";
import * as f from "../../src/services/carbonTracking/emissionFactorService.js";
import { TRANSPORT_MODE_KEYS } from "../../src/config/constants.js";
import { TRANSPORT, ELECTRIC_VEHICLE, FOOD, FOOD_PER_KG, CONSUMPTION, GRID_FACTORS, DEFAULT_GRID_REGION } from "../../src/data/scientificEmissionFactors.js";

test("published anchor values have not drifted", () => {
  assert.equal(f.transportFactor("petrol_car"), 170); // DEFRA/DESNZ 2025
  assert.equal(f.transportFactor("diesel_car"), 168);
  assert.equal(f.transportFactor("public_transit"), 96);
  assert.equal(f.gridFactor("IN-NATIONAL"), 675); // CEA v22.0 WAEF, FY 2025-26
  assert.equal(f.evEnergyWhPerKm(), 150);
});

test("every transport mode in the UI has a factor", () => {
  // EV is deliberately NOT a fixed g/km mode: it is energy-per-km x regional grid factor.
  for (const mode of TRANSPORT_MODE_KEYS.filter((m) => m !== "electric_vehicle"))
    assert.ok(TRANSPORT[mode], `missing factor for ${mode}`);
  assert.ok(ELECTRIC_VEHICLE.whPerKm > 0);
});

test("all 36 states/UTs resolve to a grid factor, and unknown regions fall back safely", () => {
  const states = Object.keys(GRID_FACTORS).filter((k) => k.startsWith("IN-") && k !== DEFAULT_GRID_REGION);
  assert.ok(states.length >= 36, `only ${states.length} states mapped`);
  for (const s of states) assert.equal(f.gridFactor(s), 675);
  assert.equal(f.isKnownRegion("IN-PB"), true);
  assert.equal(f.isKnownRegion("MARS"), false);
  assert.equal(f.gridFactor("MARS"), f.gridFactor(DEFAULT_GRID_REGION));
});

test("food ordering matches the science for India: mutton > carabeef > pork > chicken > egg > dal", () => {
  const g = (k) => f.foodFactorGramsPerServing(k);
  // Indian beef is buffalo / dairy-herd meat (33 kg/kg), so goat mutton ranks above it
  assert.ok(g("mutton") > g("beef"));
  assert.ok(g("beef") > g("pork"));
  assert.ok(g("pork") > g("chicken"));
  assert.ok(g("chicken") > g("eggs"));
  assert.ok(g("eggs") > g("dal"));
});

test("food factor = kgCO2e/kg x serving mass, or the sum of a dish's raw-ingredient recipe", () => {
  for (const [key, e] of Object.entries(FOOD)) {
    const expected = e.recipe
      ? Math.round(e.recipe.reduce((s, [k, grams]) => s + FOOD_PER_KG[k].kgCo2ePerKg * grams, 0))
      : Math.round(e.perKg.kgCo2ePerKg * e.servingGrams);
    assert.equal(f.foodFactorGramsPerServing(key), expected, key);
  }
});

test("Indian meals: every dish's recipe uses known ingredients; thali ranking is sensible", () => {
  for (const [key, e] of Object.entries(FOOD)) {
    if (e.recipe) for (const [k] of e.recipe) assert.ok(FOOD_PER_KG[k], `${key}: unknown ingredient ${k}`);
    assert.ok(["vegan", "vegetarian", "eggetarian", "non_veg"].includes(e.diet), `${key}: diet`);
  }
  const g = (k) => f.foodFactorGramsPerServing(k);
  assert.ok(g("mutton_curry_rice") > g("chicken_biryani"));
  assert.ok(g("chicken_biryani") > g("veg_thali"));
  assert.ok(g("veg_thali") > g("dal_roti_sabzi"));
  assert.equal(g("veg_thali"), 928); // 80 g atta, 60 g rice, 40 g dal, 150 g sabzi, 100 g curd, 10 g oil
});

test("Jain-marked items contain no meat, egg, onion or potato", () => {
  for (const [key, e] of Object.entries(FOOD)) {
    if (!e.jain) continue;
    assert.ok(["vegan", "vegetarian"].includes(e.diet), key);
    const parts = e.recipe ? e.recipe.map(([k]) => k) : [];
    assert.ok(!parts.some((k) => /onions|potatoes|root_veg|eggs|poultry|mutton|fish|pork|beef/.test(k)), key);
  }
});

test("every food and consumption entry cites a source", () => {
  for (const e of Object.values(FOOD)) assert.ok(e.recipe ? e.recipe.every(([k]) => FOOD_PER_KG[k].source.length > 5) : e.perKg.source?.length > 5);
  for (const [k, e] of Object.entries(CONSUMPTION)) assert.ok(e.source?.length > 3, k);
});

test("unknown keys throw instead of silently returning 0", () => {
  assert.throws(() => f.transportFactor("teleporter"), /Unknown transport mode/);
  assert.throws(() => f.foodFactorGramsPerServing("unobtainium"), /Unknown food type/);
  assert.throws(() => f.consumptionFactor("nope"), /Unknown consumption type/);
});

test("regional dishes: every diet label is at least as strict as its ingredients require", () => {
  const LV = { vegan: 0, vegetarian: 1, eggetarian: 2, non_veg: 3 };
  for (const [key, e] of Object.entries(FOOD)) {
    if (!e.recipe) continue;
    const parts = e.recipe.map(([k]) => k);
    let need = 0;
    if (parts.some((k) => /milk|paneer|cheese/.test(k))) need = 1;
    if (parts.includes("eggs")) need = 2;
    if (parts.some((k) => /poultry|mutton|fish|pork|beef|prawns/.test(k))) need = 3;
    assert.ok(LV[e.diet] >= need, `${key} is labelled ${e.diet} but contains ${parts.join(", ")}`);
  }
});

test("regional catalogue: 150+ dishes, every cuisine has choices for every diet, every state maps to a cuisine", async () => {
  const { CUISINES, STATE_CUISINE, GRID_FACTORS } = await import("../../src/data/scientificEmissionFactors.js");
  const items = Object.values(FOOD).filter((e) => !e.legacy);
  assert.ok(items.length >= 150, `${items.length}`);
  for (const c of CUISINES.filter((x) => x.key !== "all")) {
    const mine = items.filter((e) => e.regions.includes(c.key) || e.regions.includes("all"));
    for (const d of ["vegan", "vegetarian", "non_veg"]) assert.ok(mine.some((e) => e.diet === d), `${c.key} has no ${d} option`);
  }
  for (const code of Object.keys(GRID_FACTORS).filter((k) => k !== "IN-NATIONAL")) assert.ok(STATE_CUISINE[code], `${code} has no cuisine`);
});
