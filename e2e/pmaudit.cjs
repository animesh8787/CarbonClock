// PM AUDIT: for every screen on phone and laptop -
//  * every API call made while the screen loads (duplicates = wasted latency)
//  * horizontal overflow (anything wider than the screen)
//  * elements spilling out of their card, console errors, failed requests
const { chromium, devices } = require("playwright");
const APP = "http://localhost:4173";
const PAGES = ["/dashboard", "/calculator", "/calculator?d=electricity", "/calculator?d=cooking_fuel", "/calculator?d=food", "/calculator?d=consumption", "/marketplace", "/marketplace?tab=help", "/marketplace?tab=post", "/marketplace?tab=mine", "/marketplace?tab=credits", "/insights", "/circles", "/leaderboard", "/profile", "/contact", "/admin"];
(async () => {
  const b = await chromium.launch(); const issues = [];
  for (const [dev, opt] of [["phone", devices["Pixel 7"]], ["laptop", { viewport: { width: 1366, height: 900 } }], ["small-phone", { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const c = await b.newContext(opt); const p = await c.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|net::ERR_FAILED|ERR_TUNNEL|ERR_CONNECTION/.test(m.text())) errs.push(m.text().slice(0, 140)); });
    let calls = []; p.on("request", (r) => { const u = r.url(); if (u.includes("/api/v1/")) calls.push(`${r.method()} ${u.split("/api/v1")[1].split("?")[0]}`); });
    const failed = []; p.on("response", (r) => { if (r.url().includes("/api/v1/") && r.status() >= 500) failed.push(`${r.status()} ${r.url().split("/api/v1")[1]}`); });
    await p.goto(APP + "/login"); await p.fill('input[type="email"]', "asha.demo@carbonclock.in"); await p.fill('input[type="password"]', process.env.DEMO_PASSWORD || "Demo-Seed-2026!"); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/); await p.waitForTimeout(1500);
    for (const path of PAGES) {
      calls = []; errs.length = 0;
      await p.goto(APP + path, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(2200);
      const dup = Object.entries(calls.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {})).filter(([, n]) => n > 1);
      const layout = await p.evaluate(() => {
        const W = document.documentElement.clientWidth; const out = [];
        if (document.documentElement.scrollWidth > W + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${W})`);
        for (const el of document.querySelectorAll("main *")) {
          const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).position === "fixed") continue;
          if (r.right > W + 2 && !el.closest(".tab-row, .seg, .table-scroll, [data-scroll-x], svg, .board-tabs, .chip-row, .bn")) { out.push(`<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 40)}"> sticks out ${Math.round(r.right - W)}px`); if (out.length > 4) break; }
        }
        return out;
      });
      const line = [];
      if (dup.length) line.push("DUPLICATE API: " + dup.map(([k, n]) => `${k}×${n}`).join(", "));
      if (layout.length) line.push("LAYOUT: " + [...new Set(layout)].slice(0, 3).join(" | "));
      if (errs.length) line.push("CONSOLE: " + [...new Set(errs)].slice(0, 2).join(" | "));
      if (line.length) issues.push(`${dev} ${path}: ${line.join("  ·  ")}`);
      console.log(`${line.length ? "✘" : "✔"} ${dev.padEnd(11)} ${path.padEnd(28)} ${calls.length} API calls${line.length ? "\n     " + line.join("\n     ") : ""}`);
    }
    if (failed.length) issues.push(`${dev}: 5xx ${failed.join(", ")}`);
    await c.close();
  }
  console.log(`\nAUDIT ISSUES ${issues.length}`); await b.close();
})();
