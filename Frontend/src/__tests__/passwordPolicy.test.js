import { describe, it, expect } from "vitest";
import { validatePassword, passwordStrength } from "../utils/passwordPolicy";

describe("frontend password policy (mirrors the server)", () => {
  it("accepts a strong password", () => expect(validatePassword("Tr33s&Rivers!").valid).toBe(true));

  it.each([
    ["Short1!", "length"],
    ["alllowercase1!", "upper"],
    ["ALLUPPERCASE1!", "lower"],
    ["NoNumbersHere!", "number"],
    ["NoSymbols12345", "symbol"],
  ])("rejects %s (missing %s)", (pw, rule) => {
    const r = validatePassword(pw);
    expect(r.valid).toBe(false);
    expect(r.failed).toContain(rule);
  });

  it("blocks common passwords", () => expect(validatePassword("Password123!").valid).toBe(false));
  it("strength is bounded 0..4", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("Abcdefg1!xyzxyzxyz")).toBeLessThanOrEqual(4);
  });
});
