import test from "node:test";
import assert from "node:assert/strict";
import { validatePassword, passwordStrength } from "../../src/utils/passwordPolicy.js";

test("accepts a strong password", () => {
  assert.equal(validatePassword("Tr33s&Rivers!").valid, true);
});

test("rejects each missing character class with a helpful message", () => {
  const cases = {
    "Short1!": "length",
    "alllowercase1!": "upper",
    "ALLUPPERCASE1!": "lower",
    "NoNumbersHere!": "number",
    "NoSymbols12345": "symbol",
  };
  for (const [pw, rule] of Object.entries(cases)) {
    const r = validatePassword(pw);
    assert.equal(r.valid, false, pw);
    assert.ok(r.failed.includes(rule), `${pw} should fail "${rule}", got ${r.failed}`);
    assert.match(r.message, /Password needs/);
  }
});

test("rejects empty / undefined input without throwing", () => {
  assert.equal(validatePassword("").valid, false);
  assert.equal(validatePassword().valid, false);
});

test("blocks common passwords that satisfy the character rules", () => {
  const r = validatePassword("Password123!");
  assert.equal(r.valid, false);
  assert.deepEqual(r.failed, ["common"]);
});

test("strength meter is monotonic 0..4", () => {
  assert.equal(passwordStrength(""), 0);
  const a = passwordStrength("abc");
  const b = passwordStrength("Abcdefg1");
  const c = passwordStrength("Abcdefg1!xyzxyzxyz");
  assert.ok(a <= b && b <= c);
  assert.ok(c <= 4);
});
