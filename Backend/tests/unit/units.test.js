import test from "node:test";
import assert from "node:assert/strict";
import { kmToMetres, metresToKm, gramsToKg, kgToGrams, hoursToCredits, creditsToHours, haversineMetres } from "../../src/utils/units.js";
import { CREDITS_PER_HOUR } from "../../src/config/constants.js";

test("1 hour = 10 credits (the business rule in the proposal)", () => {
  assert.equal(CREDITS_PER_HOUR, 10);
  assert.equal(hoursToCredits(1, CREDITS_PER_HOUR), 10);
  assert.equal(hoursToCredits(2.5, CREDITS_PER_HOUR), 25);
  assert.equal(creditsToHours(30, CREDITS_PER_HOUR), 3);
});

test("distance and mass conversions round-trip", () => {
  assert.equal(kmToMetres(12.5), 12500);
  assert.equal(metresToKm(12500), 12.5);
  assert.equal(kgToGrams(1.234), 1234);
  assert.equal(gramsToKg(1234), 1.234);
});

test("haversine: Patiala -> Chandigarh is roughly 60 km as the crow flies", () => {
  const patiala = { lat: 30.3398, lng: 76.3869 };
  const chandigarh = { lat: 30.7333, lng: 76.7794 };
  const km = metresToKm(haversineMetres(patiala, chandigarh));
  assert.ok(km > 50 && km < 70, `got ${km}`);
});
