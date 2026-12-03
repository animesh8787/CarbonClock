// Round-5 hardening: inputs and races that used to slip through.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot, shutdown, auth } from "./helpers.js";

let api;
before(async () => { ({ api } = await boot()); }, { timeout: 180000 });
after(async () => { await shutdown(); });

const signUp = async (first, email) => {
  await api.post("/api/v1/auth/register").send({ firstName: first, lastName: "K", email, password: "Str0ng!Passw0rd" });
  const { default: User } = await import("../../src/models/User.js");
  await User.updateOne({ email }, { $set: { isVerified: true } });
  const login = await api.post("/api/v1/auth/login").send({ email, password: "Str0ng!Passw0rd" });
  return login.body.data.token;
};

test("operator injection in the body is a clean 400, never a 500 or a login", async () => {
  for (const body of [{ email: { $ne: null }, password: { $ne: null } }, { email: "x@y.in", password: { $gt: "" } }]) {
    const r = await api.post("/api/v1/auth/login").send(body);
    assert.equal(r.status, 400);
    assert.equal(r.body.data?.token, undefined);
  }
});

test("double-tapping Undo writes exactly one reversal", async () => {
  const tok = await signUp("Undo", "undo.race@test.dev");
  const a = await api.post("/api/v1/carbon/activities").set(auth(tok)).send({ domain: "food", subtype: "mutton_curry_rice", servings: 1 });
  assert.equal(a.status, 201, a.body.message);
  const id = a.body.data.activity?._id || a.body.data._id;
  const results = await Promise.all(Array.from({ length: 5 }, () =>
    api.patch(`/api/v1/carbon/activities/${id}/reverse`).set(auth(tok)).send({ reason: "user_edit" })));
  assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join(","));
  const { default: CarbonActivity } = await import("../../src/models/CarbonActivity.js");
  assert.equal(await CarbonActivity.countDocuments({ reverses: id }), 1);
});

test("India food items log with the right numbers; bad items are 400 not 500", async () => {
  const tok = await signUp("Food", "food.items@test.dev");
  const thali = await api.post("/api/v1/carbon/activities").set(auth(tok)).send({ domain: "food", subtype: "veg_thali", servings: 2 });
  assert.equal(thali.status, 201);
  assert.equal((thali.body.data.activity || thali.body.data).emissionsGrams, 1856);
  for (const body of [{ domain: "food", subtype: "unicorn", servings: 1 }, { domain: "food", subtype: "veg_thali", servings: 0 },
    { domain: "consumption", subtype: "yacht", quantity: 1 }]) {
    const r = await api.post("/api/v1/carbon/activities").set(auth(tok)).send(body);
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  const cfg = (await api.get("/api/v1/config")).body.data;
  assert.ok(cfg.diets.some((d) => d.key === "jain"));
  assert.ok(cfg.foodOptions.every((o) => ["vegan", "vegetarian", "eggetarian", "non_veg"].includes(o.diet)));
});

test("shopping entries can't smuggle in a 'CO2 saved' figure", async () => {
  const tok = await signUp("Shop", "shop.saved@test.dev");
  const r = await api.post("/api/v1/carbon/activities").set(auth(tok)).send({ domain: "consumption", subtype: "tshirt", quantity: 1, savedGrams: 999999999 });
  assert.equal(r.status, 201);
  assert.equal((r.body.data.activity || r.body.data).savedGrams, 0);
});
