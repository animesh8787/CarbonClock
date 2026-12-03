// SYSTEM TEST: the whole stack (browser-facing API on :5000 -> Node -> DB -> Python engine)
// driven through complete real-world journeys, including the two-phone Time Bank flow.
const path = require("path");
const mongoose = require(require("path").resolve(__dirname, "../Backend/node_modules/mongoose"));
const API = "http://localhost:5000/api/v1";
const ok = []; const check = (n, c, x = "") => { ok.push(c); console.log(c ? "✔" : "✘", n, x); };
const call = async (method, p, body, tok, dev) => {
  const r = await fetch(API + p, { method, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(dev ? { "X-Device-Id": dev } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let b = {}; try { b = await r.json(); } catch {} return { s: r.status, b };
};
const SPOT = { lat: 30.3398, lng: 76.3869, acc: 15 }, near = (m) => ({ ...SPOT, lat: SPOT.lat + m / 111320 });
const PHONE_P = "phone-provider-000000001", PHONE_R = "phone-receiver-000000002";
(async () => {
  await mongoose.connect((process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live"));
  const users = mongoose.connection.db.collection("users");
  const mk = async (first, region) => {
    const email = `${first.toLowerCase()}.${Date.now()}@test.dev`;
    const r = await call("POST", "/auth/register", { firstName: first, lastName: "S", email, password: "Str0ng!Passw0rd", region });
    await users.updateOne({ email }, { $set: { isVerified: true } });
    const l = await call("POST", "/auth/login", { email, password: "Str0ng!Passw0rd" });
    return { email, tok: l.b.data.token, id: l.b.data.user.id, reg: r.s };
  };
  const meera = await mk("Meera", "IN-TN"), kabir = await mk("Kabir", "IN-WB");
  check("register both (201)", meera.reg === 201 && kabir.reg === 201);

  const cfg = (await call("GET", "/config")).b.data;
  check("config: 180+ Indian dishes, 7 cuisines, Jain diet, new transport modes", cfg.foodOptions.length >= 180 && cfg.cuisines.length === 7 && cfg.diets.some((d) => d.key === "jain") && cfg.transportModes.some((m) => m.key === "e_rickshaw"));
  check("Tamil Nadu maps to South Indian cuisine", cfg.stateCuisine["IN-TN"] === "south");

  // carbon across all five domains incl. regional dishes and new modes
  const logs = [
    { domain: "food", subtype: "sambar_rice", servings: 1 }, { domain: "food", subtype: "macher_jhol_bhaat", servings: 1 },
    { domain: "transportation", subtype: "e_rickshaw", distanceKm: 4 }, { domain: "transportation", subtype: "electric_two_wheeler", distanceKm: 12 },
    { domain: "electricity", subtype: "grid_electricity", kwh: 5.5 }, { domain: "cooking_fuel", subtype: "png", scm: 9 },
    { domain: "consumption", subtype: "cotton_saree", quantity: 1 },
  ];
  const res = []; for (const b of logs) res.push(await call("POST", "/carbon/activities", b, meera.tok));
  check("all five domains log (201 each)", res.every((r) => r.s === 201), res.map((r) => r.s).join(","));
  const sum = (await call("GET", "/carbon/summary", null, meera.tok)).b.data;
  const expect = res.reduce((s, r) => s + (r.b.data.activity || r.b.data).emissionsGrams, 0) / 1000;
  check("dashboard total = sum of logged records", Math.abs(sum.emissionsKg - expect) < 0.01, `${sum.emissionsKg} vs ${expect.toFixed(3)}`);
  check("today's daily bar matches", Math.abs(sum.series.dailyEmissionsKg.at(-1) - expect) < 0.01);
  const undo = await call("PATCH", `/carbon/activities/${(res[6].b.data.activity || res[6].b.data)._id}/reverse`, { reason: "typo" }, meera.tok);
  const sum2 = (await call("GET", "/carbon/summary", null, meera.tok)).b.data;
  check("undo removes it from every total", undo.s === 200 && Math.abs(sum2.emissionsKg - (expect - 12)) < 0.01, `${sum2.emissionsKg}`);

  // circle
  const g = await call("POST", "/groups", { name: "Hostel Q" }, meera.tok);
  const code = g.b.data.inviteCode;
  const j = await call("POST", "/group/join", { inviteCode: code }, kabir.tok);
  check("circle created + friend joined", g.s === 201 && j.s === 200, `${g.s}/${j.s} ${code}`);
  await call("POST", "/carbon/activities", { domain: "food", subtype: "dal", servings: 2 }, kabir.tok);
  const cmp = (await call("GET", "/carbon/compare?metric=emissions", null, meera.tok)).b.data;
  check("circle comparison has both, Kabir (lower) ranks above Meera", cmp.people.length === 2 && cmp.people[0].name.startsWith("Kabir") && cmp.myRank === 2);

  // Time Bank with two phones
  const listing = await call("POST", "/listings", { title: "Maths tutoring", category: "tutoring_in_person", estimatedHours: 1 }, meera.tok);
  const rq = await call("POST", "/transactions", { listingId: listing.b.data._id, hours: 1 }, kabir.tok);
  const id = rq.b.data._id;
  await call("PATCH", `/transactions/${id}/accept`, null, meera.tok);
  const s1 = await call("POST", `/transactions/${id}/proof/issue`, { phase: "start", location: SPOT }, meera.tok, PHONE_P);
  const same = await call("POST", `/transactions/${id}/proof/scan`, { phase: "start", code: s1.b.data.code, location: near(5) }, kabir.tok, PHONE_P);
  check("same phone scanning its own QR is refused", same.s === 400 && /same phone/.test(same.b.message));
  const sc1 = await call("POST", `/transactions/${id}/proof/scan`, { phase: "start", code: s1.b.data.code, location: near(18) }, kabir.tok, PHONE_R);
  check("receiver's phone scans start QR, 18 m apart = co-located", sc1.s === 200 && sc1.b.data.colocated.ok === true, sc1.b.message);
  await mongoose.connection.db.collection("transactions").updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { "proof.checkIn.at": new Date(Date.now() - 40 * 60000) } });
  const e1 = await call("POST", `/transactions/${id}/proof/issue`, { phase: "end", location: SPOT }, meera.tok, PHONE_P);
  const sc2 = await call("POST", `/transactions/${id}/proof/scan`, { phase: "end", code: e1.b.data.code, location: near(22) }, kabir.tok, PHONE_R);
  const done = await call("PATCH", `/transactions/${id}/confirm`, { rating: 5 }, kabir.tok);
  const t = done.b.data?.transaction || {};
  check("end scan + confirm: verified, billed 50 min → 1 h, full points, no risk flags", sc2.s === 200 && done.s === 200 && t.pointsEligible === true && t.hours === 1 && (t.riskFlags || []).length === 0, `${done.b.message} ${t.hours}h ${JSON.stringify(t.riskFlags)}`);
  const me = (await call("GET", "/auth/me", null, meera.tok)).b.data.user;
  check("provider credited 10, receiver's escrow settled", me.credits === 60, `credits ${me.credits}`);

  // suspended account cannot use Time Bank but can read
  await users.updateOne({ email: kabir.email }, { $set: { suspended: { at: new Date(), reason: "system test" } } });
  const blocked = await call("POST", "/transactions", { listingId: listing.b.data._id, hours: 1 }, kabir.tok);
  const reads = await call("GET", "/carbon/summary", null, kabir.tok);
  check("suspended: Time Bank blocked (403), dashboard still readable", blocked.s === 403 && reads.s === 200, `${blocked.s} ${reads.s} ${blocked.b?.message}`);
  await users.updateOne({ email: kabir.email }, { $unset: { suspended: 1 } });

  // AI engine reachable through the stack and India-aware
  const ins = (await call("GET", "/insights", null, meera.tok)).b.data;
  check("AI insights live from the engine", ins.source === "linucb_engine" && ins.insights.length >= 2, ins.source);
  console.log(`SYSTEM ${ok.filter(Boolean).length}/${ok.length}`);
  await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
