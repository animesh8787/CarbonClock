import { test } from "node:test";
import assert from "node:assert/strict";
import { _isUnsafeForTests as unsafe } from "../../src/middleware/sanitize.js";

test("operator injection is detected at any depth", () => {
  assert.equal(unsafe({ email: { $ne: null } }), true);
  assert.equal(unsafe({ a: [{ b: { $gt: "" } }] }), true);
  assert.equal(unsafe({ "profile.isAdmin": true }), true);
  assert.equal(unsafe(JSON.parse('{"__proto__": {"isAdmin": true}}')), true);
});

test("ordinary bodies pass", () => {
  assert.equal(unsafe({ email: "a@b.in", password: "x$y.z" }), false); // $ and . inside VALUES are fine
  assert.equal(unsafe({ domain: "food", subtype: "veg_thali", servings: 2 }), false);
  assert.equal(unsafe(undefined), false);
});

test("keyed lock runs same-key work one at a time, different keys in parallel", async () => {
  const { withKeyLock } = await import("../../src/utils/keyedLock.js");
  let running = 0, maxSame = 0; const order = [];
  const job = (k, i) => withKeyLock(k, async () => { running++; maxSame = Math.max(maxSame, running); await new Promise((r) => setTimeout(r, 5)); order.push(i); running--; });
  await Promise.all([job("a", 1), job("a", 2), job("a", 3)]);
  assert.equal(maxSame, 1);
  assert.deepEqual(order, [1, 2, 3]);
  await assert.rejects(withKeyLock("b", async () => { throw new Error("boom"); }), /boom/);
  assert.equal(await withKeyLock("b", async () => 7), 7); // lock released after an error
});

test("strictNumber accepts plain numbers only", async () => {
  const { strictNumber } = await import("../../src/utils/units.js");
  for (const ok of [[12, 12], ["4.5", 4.5], [" 7 ", 7], [0, 0]]) assert.equal(strictNumber(ok[0]), ok[1]);
  for (const bad of ["12abc", "0x10", "1e400", "∞", "", "-3", "1,5", "Infinity", null, undefined, {}, [], NaN, Infinity, "१२"]) {
    assert.ok(Number.isNaN(strictNumber(bad)), `${String(bad)} should be refused`);
  }
});

test("error handler: plain messages for bad JSON / huge bodies; hides 500 details in production", async () => {
  const { default: errorHandler } = await import("../../src/middleware/errorHandler.js");
  const run = (err) => { let out; const res = { status(c) { out = { c }; return this; }, json(b) { out.b = b; } }; errorHandler(err, {}, res, () => {}); return out; };
  assert.deepEqual(run(Object.assign(new SyntaxError("Unexpected token } in JSON at position 1"), { type: "entity.parse.failed", statusCode: 400 })), { c: 400, b: { success: false, message: "The request body is not valid JSON" } });
  assert.equal(run({ type: "entity.too.large", statusCode: 413, message: "request entity too large" }).c, 413);
  const prev = process.env.NODE_ENV; process.env.NODE_ENV = "production";
  const orig = console.error; console.error = () => {};
  const r = run(new Error("MongoServerError: E11000 secret internals at node_modules/..."));
  console.error = orig; process.env.NODE_ENV = prev;
  assert.equal(r.c, 500);
  assert.equal(/Mongo|node_modules/.test(r.b.message), false);
});

test("the demo seed can never run by itself: nothing in the server imports it", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = [...walk("src"), "server.js"].filter((f) => f.endsWith(".js"));
  for (const f of files) assert.equal(/seedDemo|scripts\//.test(fs.readFileSync(f, "utf8")), false, `${f} references the demo seed`);
});
