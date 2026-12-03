// Hammers the stack the way real use does: logging data while the AI
// suggestions refresh, many users at once, with feedback and undo mixed in.
const path = require("path");
const mongoose = require(require("path").resolve(__dirname, "../Backend/node_modules/mongoose"));
const API = "http://localhost:5000/api/v1";
const j = async (p, opt = {}, tok) => { const r = await fetch(API + p, { ...opt, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) } }); let b = {}; try { b = await r.json(); } catch {} return { status: r.status, body: b }; };
const FOODS = ["veg_thali", "south_meals", "chicken_biryani", "mutton_curry_rice", "paneer_roti", "idli_sambar", "chai", "egg_curry_rice", "dal", "beef", "khichdi", "fish_curry_rice", "macher_jhol_bhaat", "dhokla", "momos_chicken", "sarson_saag_makki", "kerala_meals"];
const acts = () => [
  { domain: "transportation", subtype: ["petrol_car", "two_wheeler", "auto_rickshaw", "public_transit", "rail_metro", "cng_car"][Math.random() * 6 | 0], distanceKm: 1 + Math.random() * 30 },
  { domain: "electricity", subtype: "grid_electricity", kwh: 1 + Math.random() * 10 },
  { domain: "food", subtype: FOODS[Math.random() * FOODS.length | 0], servings: 1 + (Math.random() * 3 | 0) },
  { domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2" },
  { domain: "cooking_fuel", subtype: "png", scm: 5 + Math.random() * 10 },
  { domain: "consumption", subtype: "clothing_item", quantity: 1 },
][Math.random() * 6 | 0];
(async () => {
  const USERS = +process.argv[2] || 6, ROUNDS = +process.argv[3] || 25;
  await mongoose.connect((process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live"));
  const toks = [];
  for (let u = 0; u < USERS; u++) {
    const email = `stress${Date.now()}_${u}@test.dev`;
    await j("/auth/register", { method: "POST", body: JSON.stringify({ firstName: "S", lastName: "U" + u, email, password: "Str0ng!Passw0rd", region: "IN-PB" }) });
    await mongoose.connection.db.collection("users").updateOne({ email }, { $set: { isVerified: true } });
    toks.push((await j("/auth/login", { method: "POST", body: JSON.stringify({ email, password: "Str0ng!Passw0rd" }) })).body.data.token);
  }
  await mongoose.disconnect();
  const stats = { log: {}, insights: {}, sources: {}, fb: {}, rev: {}, slowest: 0 };
  const inc = (o, k) => (o[k] = (o[k] || 0) + 1);
  const t0 = Date.now();
  await Promise.all(toks.map(async (tok) => {
    for (let r = 0; r < ROUNDS; r++) {
      const a = acts();
      // fire the log and two insight refreshes at the same moment (what the UI does)
      const s = Date.now();
      const [lg, i1, i2] = await Promise.all([
        j("/carbon/activities", { method: "POST", body: JSON.stringify(a) }, tok),
        j("/insights", {}, tok), j("/insights", {}, tok)]);
      stats.slowest = Math.max(stats.slowest, Date.now() - s);
      inc(stats.log, lg.status === 201 || lg.status === 200 ? "ok" : `${lg.status} ${a.domain}/${a.subtype} ${lg.body.message}`);
      for (const i of [i1, i2]) { inc(stats.insights, i.status); inc(stats.sources, i.body?.data?.source); }
      const rec = i1.body?.data?.insights?.find((x) => x.recommendationId);
      if (rec && r % 3 === 0) { const f = await j("/insights/feedback", { method: "POST", body: JSON.stringify({ recommendationId: rec.recommendationId, eventType: r % 2 ? "accepted" : "dismissed" }) }, tok); inc(stats.fb, f.status); }
      const id = lg.body?.data?.activity?._id || lg.body?.data?._id;
      if (id && r % 7 === 0) { const v = await j(`/carbon/activities/${id}/reverse`, { method: "PATCH", body: JSON.stringify({ reason: "user_edit" }) }, tok); inc(stats.rev, v.status); }
    }
  }));
  stats.seconds = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(JSON.stringify(stats, null, 1));
})();
