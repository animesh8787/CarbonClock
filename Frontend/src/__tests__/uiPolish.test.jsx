// Logic behind the 28 Nov UI pass (points 1-5): pure helpers only.
import { describe, it, expect } from "vitest";
import { amountOf } from "../components/CreditStatement";
import { tierProgress, tierRank } from "../utils/tiers";
import { nextMilestone } from "../components/Celebration";
import { equivalents, greetingKey } from "../components/DashHero";
import { sectionOf, SECTIONS } from "../components/SectionClock";

describe("credit statement amounts (point 1)", () => {
  it("a payment shows what was paid from the reservation, not '0'", () => {
    expect(amountOf({ kind: "pay", delta: 0, heldDelta: -10 })).toMatchObject({ text: "−10", cls: "is-out" });
  });
  it("a payment that used less time shows the part returned", () => {
    const a = amountOf({ kind: "pay", delta: 5, heldDelta: -20 });
    expect(a.text).toBe("−15");
    expect(a.note).toMatch(/5 returned/);
  });
  it("ordinary entries keep their sign", () => {
    expect(amountOf({ kind: "earn", delta: 10 }).text).toBe("+10");
    expect(amountOf({ kind: "hold", delta: -10, heldDelta: 10 }).text).toBe("−10");
    expect(amountOf({ kind: "adjust", delta: 0 }).text).toBe("0");
  });
});

describe("level ladder (point 2)", () => {
  it("points to the next level", () => {
    expect(tierProgress(50)).toMatchObject({ toGo: 50, pct: 50, index: 0 });
    expect(tierProgress(100).cur.key).toBe("eco_starter");
    expect(tierProgress(5000)).toMatchObject({ next: null, pct: 100 });
    expect(tierRank("climate_hero")).toBeGreaterThan(tierRank("seedling"));
  });
});

describe("celebrations (point 5)", () => {
  const base = { tierKey: "seedling", tierRank: 0, exchanges: 0, streak: 3, streakBest: 3 };
  it("the first visit only records a baseline", () => {
    expect(nextMilestone(null, { ...base, tierKey: "planet_saver", tierRank: 4 })).toBeNull();
  });
  it("level up, first exchange and streak marks each fire once", () => {
    expect(nextMilestone(base, { ...base, tierKey: "eco_starter", tierRank: 1, tierLabel: "Eco Starter" })).toEqual({ kind: "tier", tier: "Eco Starter" });
    expect(nextMilestone(base, { ...base, exchanges: 1 })).toEqual({ kind: "firstEx" });
    expect(nextMilestone(base, { ...base, streak: 31 })).toEqual({ kind: "streak", n: 30 });
    expect(nextMilestone({ ...base, streakBest: 31 }, { ...base, streak: 31 })).toBeNull();
  });
  it("a level going down (points revoked) is not celebrated", () => {
    expect(nextMilestone({ ...base, tierKey: "eco_starter", tierRank: 1 }, base)).toBeNull();
  });
});

describe("dashboard welcome (point 5)", () => {
  it("greets by India time, not the device clock", () => {
    expect(greetingKey(new Date("2026-11-28T03:00:00Z"))).toBe("dash.morning");   // 08:30 IST
    expect(greetingKey(new Date("2026-11-28T13:00:00Z"))).toBe("dash.evening");   // 18:30 IST
    expect(greetingKey(new Date("2026-11-28T19:00:00Z"))).toBe("dash.night");     // 00:30 IST
  });
  it("everyday comparisons use the app's own factors and hide at zero", () => {
    expect(equivalents(0)).toEqual([]);
    const [km, days, lpg] = equivalents(42.39);
    expect(km.n).toBe(249);      // 42.39 kg / 170 g per km (DEFRA 2024, same as the server)
    expect(days.n).toBe(7.7);    // / 5.5 kg a day
    expect(lpg.n).toBe(1);       // one 14.2 kg cylinder
  });
});

describe("section clock (point 3)", () => {
  it("maps every app route to a section with its own hour", () => {
    expect(sectionOf("/marketplace?tab=help")).toBe("timebank");
    expect(sectionOf("/insights")).toBe("insights");
    expect(sectionOf("/somewhere-else")).toBe("dashboard");
    const hours = Object.values(SECTIONS).map((s) => s.hour);
    expect(new Set(hours).size).toBe(hours.length);
  });
});
