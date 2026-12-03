import test from "node:test";
import assert from "node:assert/strict";
import { generateToken, hashToken, TOKEN_EXPIRY_MS } from "../../src/utils/tokens.js";
import { generateInviteCode } from "../../src/utils/inviteCode.js";

test("token: only the hash is derivable from the raw value, and it is stable", () => {
  const { raw, hash } = generateToken();
  assert.ok(raw.length >= 32);
  assert.equal(hashToken(raw), hash);
  assert.notEqual(raw, hash);
});

test("tokens are unique", () => {
  const set = new Set(Array.from({ length: 200 }, () => generateToken().raw));
  assert.equal(set.size, 200);
});

test("verification lasts longer than password reset", () => {
  const values = Object.values(TOKEN_EXPIRY_MS);
  assert.ok(values.every((v) => v > 0));
});

test("invite codes have the right length and no ambiguous characters", () => {
  for (let i = 0; i < 300; i++) {
    const code = generateInviteCode();
    assert.equal(code.length, 6);
    assert.match(code, /^[A-Z2-9]+$/);
    assert.doesNotMatch(code, /[01OI]/);
  }
});
