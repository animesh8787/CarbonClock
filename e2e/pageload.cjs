// LAUNCH: real page-load timing on a phone over throttled Indian 4G
// (4 Mbps down, 1 Mbps up, 80 ms RTT, 4x slower CPU), cold cache.
const { chromium, devices } = require("playwright");
const APP = "http://localhost:4173";
const res = []; const check = (n, v, budget) => { const ok = v <= budget; res.push(ok); console.log(`${ok ? "✔" : "✘"} ${n.padEnd(44)} ${String(Math.round(v)).padStart(5)} ms (budget ${budget})`); };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices["Pixel 7"] }); const p = await c.newPage();
  const cdp = await c.newCDPSession(p);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 80, downloadThroughput: 4e6 / 8, uploadThroughput: 1e6 / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await p.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()); // blocked in this sandbox anyway
  const paint = async () => p.evaluate(() => new Promise((resolve) => {
    const hit = performance.getEntriesByName("first-contentful-paint")[0];
    if (hit) return resolve(hit.startTime);
    new PerformanceObserver((l) => { const e = l.getEntries().find((x) => x.name === "first-contentful-paint"); if (e) resolve(e.startTime); }).observe({ type: "paint", buffered: true });
    setTimeout(() => resolve(NaN), 5000);
  }));
  let t = Date.now(); await p.goto(APP + "/login", { waitUntil: "domcontentloaded" }); await p.waitForSelector('input[type="email"]');
  check("Sign-in page: first contentful paint", await paint(), 2500);
  check("Sign-in page: form usable", Date.now() - t, 3000);
  await p.fill('input[type="email"]', "ravi@test.dev"); await p.fill('input[type="password"]', "Str0ng!Passw0rd");
  t = Date.now(); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/); await p.waitForSelector(".stats-grid, .card", { timeout: 20000 });
  check("Sign in → dashboard with numbers", Date.now() - t, 4000);
  t = Date.now(); await p.goto(APP + "/calculator", { waitUntil: "domcontentloaded" }); await p.waitForSelector(".calc-mode-btn", { timeout: 20000 });
  check("Calculator ready (cold navigation)", Date.now() - t, 3500);
  // measure inside the page (Playwright's own click waits for animations to settle)
  const foodMs = await p.evaluate(() => new Promise((resolve) => {
    const t0 = performance.now();
    document.querySelector(".tab-row .tab:nth-child(4)").click();
    const tick = () => (document.querySelector(".fp-search") && document.querySelectorAll("#f-item option").length > 20
      ? requestAnimationFrame(() => resolve(performance.now() - t0)) : requestAnimationFrame(tick));
    tick();
  }));
  check("Food tab with 180 dishes rendered (4x slow CPU)", foodMs, 800);
  t = Date.now(); await p.goto(APP + "/marketplace", { waitUntil: "domcontentloaded" }); await p.waitForSelector(".bank-main, .row-list, .empty-state", { timeout: 20000 });
  check("Time Bank ready (cold navigation)", Date.now() - t, 3500);
  const cls = await p.evaluate(() => new Promise((r) => { let v = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) v += e.value; }).observe({ type: "layout-shift", buffered: true }); setTimeout(() => r(v), 500); }));
  console.log(`${cls < 0.1 ? "✔" : "✘"} Layout shift (CLS) on Time Bank`.padEnd(46), cls.toFixed(3), "(budget 0.1)"); res.push(cls < 0.1);
  console.log(`PAGELOAD ${res.filter(Boolean).length}/${res.length}`); await b.close();
})();
