import test from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter } from "../../src/middleware/rateLimit.js";

const hit = (mw, req) => new Promise((resolve) => {
  const res = { status: (c) => ({ json: () => resolve(c) }) };
  mw(req, res, () => resolve(200));
});

test("limiters do not share counters (feedback can't use up sign-in attempts)", async () => {
  const a = createRateLimiter({ windowMs: 60000, max: 2 });
  const b = createRateLimiter({ windowMs: 60000, max: 2 });
  const req = { ip: "1.1.1.1", body: {} };
  assert.equal(await hit(a, req), 200);
  assert.equal(await hit(a, req), 200);
  assert.equal(await hit(a, req), 429);
  assert.equal(await hit(b, req), 200); // separate namespace
});

test("per-account keys: one campus IP, many students", async () => {
  const login = createRateLimiter({ windowMs: 60000, max: 2, keyBy: (r, ip) => `${ip}|${r.body.email}` });
  for (let i = 0; i < 50; i++) assert.equal(await hit(login, { ip: "10.0.0.1", body: { email: `s${i}@thapar.edu` } }), 200);
  const one = { ip: "10.0.0.1", body: { email: "victim@thapar.edu" } };
  await hit(login, one); await hit(login, one);
  assert.equal(await hit(login, one), 429); // guessing one account is still blocked
});
