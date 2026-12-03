const API = "http://localhost:5000/api/v1";
const j = async (p, opt = {}, tok) => { const r = await fetch(API + p, { ...opt, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(opt.headers || {}) } }); let b = {}; try { b = await r.json(); } catch {} return { status: r.status, body: b, headers: r.headers }; };
const ok = []; const check = (n, c, x = "") => { ok.push(c); console.log(c ? "✔" : "✘", n, x); };
(async () => {
  const login = (e, p) => j("/auth/login", { method: "POST", body: JSON.stringify({ email: e, password: p }) });
  const asha = (await login("asha@test.dev", "Str0ng!Passw0rd")).body.data.token;
  const ravi = (await login("ravi@test.dev", "Str0ng!Passw0rd")).body.data.token;
  // NoSQL injection on login
  const inj = await j("/auth/login", { method: "POST", body: JSON.stringify({ email: { $ne: null }, password: { $ne: null } }) });
  check("login rejects NoSQL operator injection", inj.status >= 400 && !inj.body?.data?.token, inj.status);
  const inj2 = await j("/auth/login", { method: "POST", body: JSON.stringify({ email: "asha@test.dev", password: { $gt: "" } }) });
  check("password operator injection rejected", inj2.status >= 400 && !inj2.body?.data?.token, inj2.status);
  // no secrets in any user-facing payload
  const me = await j("/auth/me", {}, asha);
  const dump = JSON.stringify(me.body);
  check("/auth/me hides password hash & tokens", !/password"|\$2[aby]\$|resetPassword|verificationToken|emailToken/i.test(dump), dump.slice(0, 80));
  for (const p of ["/leaderboards", "/group", "/listings", "/groups", "/transactions", "/dashboard/summary"]) {
    const r = await j(p, {}, ravi); const s = JSON.stringify(r.body);
    check(`${p}: no hashes/tokens/other people's emails`, !/\$2[aby]\$|"password"|resetPassword|verificationToken/i.test(s) && !/asha@test\.dev/.test(s), r.status);
  }
  // mass assignment through profile update
  const before = (await j("/auth/me", {}, asha)).body.data;
  const u = before.user || before;
  await j("/auth/profile", { method: "PATCH", body: JSON.stringify({ firstName: "Asha", credits: 99999, timeCredits: 99999, isAdmin: true, points: 99999, heldCredits: -50, isVerified: false, email: "evil@x.dev" }) }, asha);
  const after = (await j("/auth/me", {}, asha)).body.data; const a = after.user || after;
  check("profile update can't change credits/points/admin/email", a.credits === u.credits && a.points === u.points && a.email === u.email && (a.heldCredits ?? 0) === (u.heldCredits ?? 0), JSON.stringify({ c: a.credits, p: a.points, e: a.email }));
  // auth edges
  check("no token -> 401", (await j("/auth/me")).status === 401);
  check("forged token -> 401", (await j("/auth/me", {}, "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEyMyJ9.bad")).status === 401);
  const algNone = Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url") + "." + Buffer.from('{"id":"000000000000000000000000"}').toString("base64url") + ".";
  check("alg=none token -> 401", (await j("/auth/me", {}, algNone)).status === 401);
  check("admin route blocked for non-admin", [401, 403].includes((await j("/admin/analytics", {}, ravi)).status));
  // carbon input edges
  const bad = [
    { domain: "transportation", subtype: "petrol_car", distanceKm: -5 }, { domain: "transportation", subtype: "petrol_car", distanceKm: 1e9 },
    { domain: "transportation", subtype: "rocket", distanceKm: 5 }, { domain: "electricity", subtype: "grid_electricity", kwh: "abc" },
    { domain: "food", subtype: "veg_thali", servings: 0 }, { domain: "food", subtype: "unicorn", servings: 1 }, { domain: "food", subtype: { $ne: 1 }, servings: 1 },
    { domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 50, cylinderKg: "14.2" }, { domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "7" },
    { domain: "cooking_fuel", subtype: "png", scm: -1 }, { domain: "hacking", subtype: "x" }, {},
  ];
  for (const b of bad) { const r = await j("/carbon/activities", { method: "POST", body: JSON.stringify(b) }, ravi); check(`rejects ${JSON.stringify(b).slice(0, 70)}`, r.status === 400 || r.status === 422, r.status); }
  const huge = await fetch(API + "/carbon/activities", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ravi}` }, body: JSON.stringify({ domain: "food", subtype: "dal", servings: 1, junk: "x".repeat(2_000_000) }) });
  check("2 MB body refused", huge.status === 413 || huge.status === 400, huge.status);
  const malformed = await fetch(API + "/carbon/activities", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ravi}` }, body: "{not json" });
  check("malformed JSON -> 400 (not 500)", malformed.status === 400, malformed.status);
  // other users' records
  const mine = await j("/carbon/activities", { method: "POST", body: JSON.stringify({ domain: "food", subtype: "dal", servings: 1 }) }, asha);
  const id = mine.body?.data?.activity?._id || mine.body?.data?._id;
  const steal = await j(`/carbon/activities/${id}/reverse`, { method: "PATCH", body: JSON.stringify({ reason: "user_edit" }) }, ravi);
  check("can't undo someone else's carbon record", steal.status === 404 || steal.status === 403, steal.status);
  const badId = await j(`/carbon/activities/not-an-id/reverse`, { method: "PATCH", body: "{}" }, ravi);
  check("bad ObjectId -> 4xx not 500", badId.status >= 400 && badId.status < 500, badId.status);
  // headers
  const h = (await fetch(API + "/config")).headers;
  check("security headers (helmet)", !!h.get("x-content-type-options") && !h.get("x-powered-by"), h.get("x-powered-by"));
  check("CORS does not echo arbitrary origins", (await fetch(API + "/config", { headers: { Origin: "https://evil.example" } })).headers.get("access-control-allow-origin") !== "https://evil.example");
  console.log(`SECURITY ${ok.filter(Boolean).length}/${ok.length}`);
})();
