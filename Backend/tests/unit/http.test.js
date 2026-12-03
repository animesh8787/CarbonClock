// HTTP-level checks that need NO database: routing, auth guards, security
// headers, CORS and the /config contract the frontend depends on.
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

process.env.JWT_SECRET = "test-secret";
process.env.ENGINE_SHARED_SECRET = "engine-test-secret";
process.env.CLIENT_URL = "http://localhost:5173,https://app.example.com";
const { default: app } = await import("../../src/app.js");

test("health check", async () => {
  const res = await request(app).get("/api/v1/health");
  assert.equal(res.status, 200); // 200 in dev even with no DB; 503 in production so the host restarts it
  assert.equal(res.body.db, "disconnected"); // no database in unit tests
  assert.equal(typeof res.body.uptimeSeconds, "number");
});

test("security headers are set (helmet) and the stack is not advertised", async () => {
  const res = await request(app).get("/api/v1/health");
  assert.equal(res.headers["x-powered-by"], undefined);
  assert.equal(res.headers["x-content-type-options"], "nosniff");
});

test("/config serves the single source of truth the UI renders from", async () => {
  const { body } = await request(app).get("/api/v1/config");
  const d = body.data;
  assert.equal(d.creditsPerHour, 10);
  assert.ok(d.serviceCategories.length >= 7);
  assert.ok(d.transportModes.some((m) => m.key === "electric_vehicle"));
  assert.ok(d.foodOptions.length >= 18);
  assert.ok(d.consumptionOptions.length >= 13);
  assert.ok(d.gridRegions.length >= 36);
});

test("every private endpoint rejects anonymous requests with 401", async () => {
  const privateRoutes = [
    ["get", "/api/v1/auth/me"], ["get", "/api/v1/carbon/summary"], ["get", "/api/v1/carbon/activities"],
    ["post", "/api/v1/carbon/activities"], ["get", "/api/v1/listings"], ["get", "/api/v1/listings/matches"],
    ["post", "/api/v1/listings"], ["get", "/api/v1/transactions"], ["get", "/api/v1/leaderboards"],
    ["get", "/api/v1/insights"], ["post", "/api/v1/insights/feedback"], ["get", "/api/v1/challenges"],
    ["post", "/api/v1/feedback"], ["get", "/api/v1/admin/analytics"], ["get", "/api/v1/admin/feedback"],
    ["post", "/api/v1/group/join"], ["post", "/api/v1/groups"],
  ];
  for (const [method, url] of privateRoutes) {
    const res = await request(app)[method](url).send({});
    assert.equal(res.status, 401, `${method.toUpperCase()} ${url} returned ${res.status}`);
  }
});

test("a forged / garbage token is rejected", async () => {
  const res = await request(app).get("/api/v1/auth/me").set("Authorization", "Bearer not.a.jwt");
  assert.equal(res.status, 401);
});

test("health reports 503 in production when the database is down", async () => {
  process.env.NODE_ENV = "production";
  const res = await request(app).get("/api/v1/health");
  process.env.NODE_ENV = "test";
  assert.equal(res.status, 503);
});

test("the engine callback endpoint requires the shared secret", async () => {
  const none = await request(app).post("/api/v1/recommendations/preview").send({});
  const wrong = await request(app).post("/api/v1/recommendations/preview").set("X-Engine-Secret", "nope").send({});
  assert.ok([401, 403].includes(none.status));
  assert.ok([401, 403].includes(wrong.status));
});

test("engine state snapshots: secret required, payload validated", async () => {
  const none = await request(app).put("/api/v1/engine/state").send({ blob: "QUJD", signature: "a".repeat(64) });
  assert.equal(none.status, 401);
  const get = await request(app).get("/api/v1/engine/state");
  assert.equal(get.status, 401);

  const h = { "X-Engine-Secret": "engine-test-secret" };
  const bad1 = await request(app).put("/api/v1/engine/state").set(h).send({});
  const bad2 = await request(app).put("/api/v1/engine/state").set(h).send({ blob: "not base64 !!", signature: "a".repeat(64) });
  const bad3 = await request(app).put("/api/v1/engine/state").set(h).send({ blob: "QUJD", signature: "short" });
  for (const r of [bad1, bad2, bad3]) assert.equal(r.status, 400);
});

test("CORS: configured origins allowed, unknown origins refused", async () => {
  const ok = await request(app).get("/api/v1/health").set("Origin", "https://app.example.com");
  assert.equal(ok.headers["access-control-allow-origin"], "https://app.example.com");
  const bad = await request(app).get("/api/v1/health").set("Origin", "https://evil.example");
  assert.notEqual(bad.headers["access-control-allow-origin"], "https://evil.example");
});

test("unknown API routes return JSON 404, not an HTML stack trace", async () => {
  const res = await request(app).get("/api/v1/definitely-not-here");
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
});
