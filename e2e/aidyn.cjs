// AI DYNAMIC: suggestions refresh on every update (one call per log, no duplicates),
// the calculator shows fallback tips during an outage and reconnects ON ITS OWN,
// and a plain page refresh always asks the engine again.
const { chromium, devices } = require("playwright");
const { execSync } = require("child_process");
const path = require("path");
const ENG = process.env.ENGINE_DIR || path.resolve(__dirname, "../engine");
const res = []; const check = (n, c, x = "") => { res.push(c); console.log(c ? "✔" : "✘", n, x ? `— ${x}` : ""); };
const startEngine = () => execSync(`cd ${ENG} && (ENGINE_SHARED_SECRET=engine-test-secret NODE_BACKEND_URL=http://127.0.0.1:5001 PORT=8421 setsid nohup python3 engine_server.py > engine_aidyn.log 2>&1 &)`);
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ ...devices["Pixel 7"] }); const p = await c.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  const seen = []; p.on("response", async (r) => { if (r.url().includes("/api/v1/insights") && r.request().method() === "GET") { try { seen.push((await r.json()).data.source); } catch { seen.push("?"); } } });
  await p.goto("http://localhost:4173/login"); await p.fill('input[type="email"]', "ravi.demo@carbonclock.in"); await p.fill('input[type="password"]', process.env.DEMO_PASSWORD || "Demo-Seed-2026!"); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
  await p.goto("http://localhost:4173/calculator?d=food"); await p.waitForTimeout(2500);
  check("calculator opens with LIVE engine suggestions", seen.at(-1) === "linucb_engine", seen.join(","));
  const before = await p.locator(".insight-card, .insight").allInnerTexts().catch(() => []);
  seen.length = 0;
  await p.selectOption("#f-item", "hyderabadi_mutton_biryani"); await p.click("button.btn--primary:has-text('Log activity')");
  await p.waitForTimeout(2500);
  check("one log → exactly one fresh suggestions call (no duplicates)", seen.length === 1 && seen[0] === "linucb_engine", seen.join(","));
  // outage
  execSync("pkill -f \"^python3 engine_server\" || true"); await p.waitForTimeout(1000);
  seen.length = 0;
  await p.selectOption("#f-item", "chai"); await p.click("button.btn--primary:has-text('Log activity')"); await p.waitForTimeout(2500);
  const txt = await p.locator("body").innerText();
  check("engine down: still shows suggestions, no error wording", seen.length >= 1 && seen.at(-1) !== "linucb_engine" && !/server (is )?down|failed|error/i.test(txt), seen.join(","));
  startEngine(); 
  const t0 = Date.now();
  while (Date.now() - t0 < 45000 && seen.at(-1) !== "linucb_engine") await p.waitForTimeout(1000);
  check("engine back: calculator reconnects ON ITS OWN (no reload, no new log)", seen.at(-1) === "linucb_engine", `${Math.round((Date.now() - t0) / 1000)} s · ${seen.join(",")}`);
  seen.length = 0;
  await p.reload(); await p.waitForTimeout(2500);
  check("plain refresh asks the engine again → live", seen.at(-1) === "linucb_engine", seen.join(","));
  await p.goto("http://localhost:4173/insights"); await p.waitForTimeout(2500);
  check("AI Insights page shows the live engine badge/wording", /LinUCB|live/i.test(await p.locator(".page-sub").innerText()));
  check("no page errors", errs.length === 0, errs.join(" | "));
  console.log(`AIDYN ${res.filter(Boolean).length}/${res.length}`); await b.close();
})();
