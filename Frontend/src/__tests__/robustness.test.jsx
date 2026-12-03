import { describe, it, expect, beforeEach } from "vitest";
import { pickUsuals, payloadFrom, labelOf } from "../components/QuickLog";
import { isChunkError } from "../utils/lazyRetry";
import { clearSessionData } from "../utils/session";

const row = (over = {}) => ({
  _id: Math.random().toString(36).slice(2), domain: "food", subtype: "veg_thali", source: "manual",
  verificationMethod: "self_reported", inputs: { servings: 1 }, occurredAt: new Date().toISOString(), ...over,
});

describe("Your usuals (one-tap repeat logging)", () => {
  it("offers only things logged at least twice, most frequent first", () => {
    const h = [
      row(), row(), row(),
      row({ domain: "transportation", subtype: "rail_metro", inputs: { distanceMetres: 12000 } }),
      row({ domain: "transportation", subtype: "rail_metro", inputs: { distanceMetres: 12000 } }),
      row({ subtype: "chai", inputs: { servings: 2 } }), // once only
    ];
    const u = pickUsuals(h);
    expect(u.map((x) => x.payload.subtype)).toEqual(["veg_thali", "rail_metro"]);
    expect(u[1].payload).toEqual({ domain: "transportation", subtype: "rail_metro", distanceKm: 12 });
  });

  it("never repeats anything backed by proof, undone, or from the Time Bank", () => {
    const proofed = ["bill_ocr", "ticket_ocr", "gps_trace", "qr", "qr_gps", "qr_colocated"].flatMap((m) => [row({ verificationMethod: m }), row({ verificationMethod: m })]);
    const other = [
      row({ reversedBy: "x" }), row({ reversedBy: "y" }),
      row({ isReversal: true }), row({ isReversal: true }),
      row({ source: "time_bank_linked" }), row({ source: "time_bank_linked" }),
      row({ evidence: { fingerprint: "f1" } }), row({ evidence: { fingerprint: "f1" } }),
      row({ domain: "transportation", subtype: "shared_ride", inputs: { distanceMetres: 9000 } }),
      row({ domain: "transportation", subtype: "shared_ride", inputs: { distanceMetres: 9000 } }),
    ];
    expect(pickUsuals([...proofed, ...other])).toEqual([]);
  });

  it("rebuilds exactly the payload the API expects for every domain", () => {
    expect(payloadFrom(row({ domain: "electricity", subtype: "grid_electricity", inputs: { kwh: 4.5 } }))).toEqual({ domain: "electricity", subtype: "grid_electricity", kwh: 4.5 });
    expect(payloadFrom(row({ domain: "cooking_fuel", subtype: "png", inputs: { scm: 2.5 } }))).toEqual({ domain: "cooking_fuel", subtype: "png", scm: 2.5 });
    expect(payloadFrom(row({ domain: "cooking_fuel", subtype: "lpg_cylinder", inputs: { cylinders: 1, cylinderKg: "14.2" } })))
      .toEqual({ domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2" });
    expect(payloadFrom(row({ domain: "consumption", subtype: "tshirt", inputs: { quantity: 2 } }))).toEqual({ domain: "consumption", subtype: "tshirt", quantity: 2 });
    expect(payloadFrom(row({ domain: "transportation", subtype: "petrol_car", inputs: {} }))).toBeNull();
  });

  it("shows readable names from the catalogue, never raw keys", () => {
    const cfg = { foodOptions: [{ key: "veg_thali", label: "Veg thali" }] };
    expect(labelOf(cfg, { subtype: "veg_thali" })).toBe("Veg thali");
    expect(labelOf({}, { subtype: "lpg_cylinder" })).toBe("LPG cylinder");
    expect(labelOf({}, { subtype: "some_new_item" })).toBe("some new item");
  });
});

describe("Resilience helpers", () => {
  it("recognises the 'old code after a new deploy' errors of every browser", () => {
    expect(isChunkError(new Error("Failed to fetch dynamically imported module: /assets/Dashboard-abc.js"))).toBe(true);
    expect(isChunkError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkError(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
  });

  beforeEach(() => localStorage.clear());
  it("sign-out removes everything personal but keeps the phone's install id and language", () => {
    for (const k of ["stbct_token", "stbct_user", "cc_insights_last", "cc_trip_calc", "cc_device", "cc_lang"]) localStorage.setItem(k, "x");
    clearSessionData();
    expect(Object.keys({ ...localStorage }).sort()).toEqual(["cc_device", "cc_lang"]);
  });
});
