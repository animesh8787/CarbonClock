const { chromium, devices } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const mongoose = require(require("path").resolve(__dirname, "../Backend/node_modules/mongoose"));
const EMAIL = `ravi${Date.now()}@test.dev`;
const APP = "http://localhost:4173", API = "http://localhost:5000/api/v1";
const ENG = "" + (process.env.ENGINE_DIR || require("path").resolve(__dirname, "../engine")) + "";
const ok = []; const check = (n, c, x = "") => { ok.push(c); console.log(c ? "✔" : "✘", n, x); };
const j = async (p, opt = {}, tok) => (await fetch(API + p, { ...opt, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) } })).json();
const killEngine = () => { try { execSync("pkill -f engine_server.py"); } catch {} };
const startEngine = () => execSync(`cd ${ENG} && (ENGINE_SHARED_SECRET=engine-test-secret NODE_BACKEND_URL=http://127.0.0.1:5001 PORT=8421 setsid nohup python3 engine_server.py > engine2.log 2>&1 &)`);
const titles = (d) => (d.insights || []).map((i) => i.title.slice(0, 34));
(async () => {
  // fresh user every run so "dynamic" is measured from a clean profile
  await j("/auth/register", { method: "POST", body: JSON.stringify({ firstName: "Ravi", lastName: "Kumar", email: EMAIL, password: "Str0ng!Passw0rd", region: "IN-PB" }) });
  await mongoose.connect((process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live"));
  await mongoose.connection.db.collection("users").updateOne({ email: EMAIL }, { $set: { isVerified: true } });
  await mongoose.disconnect();
  const tok = (await j("/auth/login", { method: "POST", body: JSON.stringify({ email: EMAIL, password: "Str0ng!Passw0rd" }) })).data.token;
  let d = (await j("/insights", {}, tok)).data;
  check("engine up: live LinUCB suggestions", d.source === "linucb_engine" && d.insights.length >= 2, `${d.source} ${d.insights.length}`);
  for (let i = 0; i < 3; i++) await j("/carbon/activities", { method: "POST", body: JSON.stringify({ domain: "transportation", subtype: "petrol_car", distanceKm: 20 }) }, tok);
  await j("/carbon/activities", { method: "POST", body: JSON.stringify({ domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2" }) }, tok);
  const d2 = (await j("/insights", {}, tok)).data;
  check("dynamic: list changes after logging car trips + LPG", JSON.stringify(titles(d)) !== JSON.stringify(titles(d2)), JSON.stringify(titles(d2)));

  killEngine(); await new Promise((r) => setTimeout(r, 1500));
  const t0 = Date.now(); const d3 = (await j("/insights", {}, tok)).data;
  check("engine DOWN: still answers (cached personal set + rule tips)", ["linucb_cached", "rule_based_fallback"].includes(d3.source) && d3.insights.length >= 2, `${d3.source} ${d3.insights.length} items in ${Date.now() - t0} ms`);
  check("engine DOWN: car-trip rule tip appears (old 'private_car' bug fixed)", d3.insights.some((i) => /bus or metro/i.test(i.title)), JSON.stringify(titles(d3)));
  check("engine DOWN: LPG tip appears", d3.insights.some((i) => /LPG/.test(i.title)));
  const rid = d2.insights.find((i) => i.recommendationId)?.recommendationId;
  const fb = await j("/insights/feedback", { method: "POST", body: JSON.stringify({ recommendationId: rid, eventType: "dismissed" }) }, tok);
  check("engine DOWN: 'Not for me' is accepted and queued, not an error", fb.success && fb.data.queued, fb.message);

  // UI while engine is down
  const b = await chromium.launch(); const c = await b.newContext(devices["Pixel 7"]); const p = await c.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(APP + "/login"); await p.fill('input[type="email"]', EMAIL); await p.fill('input[type="password"]', "Str0ng!Passw0rd"); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
  await p.goto(APP + "/insights"); await p.waitForTimeout(2500);
  let body = await p.locator("main").innerText();
  check("UI with engine down: suggestions shown, no error wording", (await p.locator(".insight-card").count()) >= 2 && !/server is down|offline - start|Something went wrong|engine_server/i.test(body), body.replace(/\s+/g, " ").slice(0, 140));
  await p.screenshot({ path: "AI_down.png" });

  startEngine(); await new Promise((r) => setTimeout(r, 4000));
  const d4 = (await j("/insights", {}, tok)).data;
  check("engine BACK: live suggestions again", d4.source === "linucb_engine", d4.source);
  await p.waitForTimeout(12000); // the page reconnects by itself
  body = await p.locator("main").innerText();
  check("UI reconnected by itself (no reload needed)", /LinUCB|learning from your real activity/i.test(body), body.replace(/\s+/g, " ").slice(0, 110));
  await p.screenshot({ path: "AI_back.png" });

  // server completely unreachable -> device cache
  await c.route("**/api/v1/insights", (r) => r.abort());
  await p.reload(); await p.waitForTimeout(6000);
  body = await p.locator("main").innerText();
  check("API unreachable: device-saved suggestions, calm message", (await p.locator(".insight-card").count()) >= 2 && /saved on this device|offline/i.test(body), body.replace(/\s+/g, " ").slice(0, 120));
  await c.unroute("**/api/v1/insights");

  // concurrency: 25 parallel insight calls
  const rs = await Promise.all(Array.from({ length: 25 }, () => fetch(API + "/insights", { headers: { Authorization: `Bearer ${tok}` } })));
  check("25 parallel requests: all 200", rs.every((r) => r.status === 200), rs.map((r) => r.status).filter((s) => s !== 200).join(","));
  check("no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  console.log(`AI SUMMARY ${ok.filter(Boolean).length}/${ok.length}`);
  await b.close();
})().catch((e) => { console.error("CRASH", e.message); process.exit(1); });
