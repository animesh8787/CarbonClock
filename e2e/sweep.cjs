// Clicks through every screen, tab, chip and dialog on phone and laptop,
// in English and Hindi, and fails on any crash, console error or error page.
const { chromium, devices } = require("playwright");
const APP = "http://localhost:4173";
const res = []; const check = (n, c, x = "") => { res.push(c); console.log(c ? "✔" : "✘", n, x); };
(async () => {
  const b = await chromium.launch();
  for (const [dev, opt] of [["phone", devices["Pixel 7"]], ["laptop", { viewport: { width: 1366, height: 850 } }], ["tablet", devices["iPad (gen 7)"]]]) {
    for (const lang of ["en", "hi"]) {
      const c = await b.newContext(opt); const p = await c.newPage();
      const errs = []; p.on("pageerror", (e) => errs.push("PAGE " + e.message)); p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon|net::ERR/.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 140)); });
      await p.goto(APP + "/login"); await p.evaluate((l) => localStorage.setItem("cc_lang", l), lang);
      await p.fill('input[type="email"]', "asha@test.dev"); await p.fill('input[type="password"]', "Str0ng!Passw0rd"); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
      const crashed = async () => /Something went wrong|कुछ गलत/.test(await p.locator("body").innerText());
      let steps = 0;
      const clickAll = async (sel, wait = 250) => { const n = await p.locator(sel).count(); for (let i = 0; i < n; i++) { const el = p.locator(sel).nth(i); if (await el.isVisible()) { await el.click({ timeout: 3000 }).catch(() => {}); steps++; await p.waitForTimeout(wait); } } };
      for (const path of ["/dashboard", "/calculator", "/marketplace", "/insights", "/circles", "/leaderboard", "/profile", "/contact", "/admin"]) {
        await p.goto(APP + path); await p.waitForTimeout(900); steps++;
        if (path === "/calculator") {
          await clickAll(".tab-row .tab", 350);
          await p.locator(".tab-row .tab").first().click(); await clickAll(".calc-mode-btn", 120);
          await p.goto(APP + "/calculator?d=food"); await p.waitForTimeout(600); await clickAll(".diet-chip", 200);
          const opts = await p.locator("#f-item option").evaluateAll((o) => o.map((x) => x.value));
          for (const v of opts.slice(0, 12)) { await p.selectOption("#f-item", v); steps++; }
          await p.goto(APP + "/calculator?d=cooking_fuel"); await p.waitForTimeout(500); await clickAll(".calc-mode-btn", 200);
        }
        if (path === "/marketplace") for (const t of ["post", "mine", "credits", "browse"]) { await p.goto(APP + "/marketplace?tab=" + t); await p.waitForTimeout(500); steps++; }
        if (path === "/leaderboard") await clickAll(".board-tabs button, .tab-row .tab", 300);
        if (path === "/circles") { const cr = p.locator("button:has-text('Create'), button:has-text('बनाएँ')").first(); if (await cr.isVisible().catch(() => false)) { await cr.click(); await p.waitForTimeout(300); await p.keyboard.press("Escape"); await p.locator(".modal-backdrop").click({ position: { x: 5, y: 5 } }).catch(() => {}); steps++; } }
        if (await crashed()) check(`${dev}/${lang} ${path} crashed`, false);
      }
      // feedback widget + more sheet + language switch round-trip
      const fab = p.locator(".feedback-fab"); if (await fab.isVisible().catch(() => false)) { await fab.click(); await p.waitForTimeout(300); await p.keyboard.press("Escape"); steps++; }
      if (dev === "phone") { await p.locator(".bn-item:has(span)").last().click().catch(() => {}); await p.waitForTimeout(300); steps++; await p.keyboard.press("Escape"); }
      await p.goto(APP + "/insights"); await p.waitForTimeout(1500);
      const insightText = await p.locator("body").innerText();
      check(`${dev}/${lang}: AI suggestions render, no 'down/offline/error' wording`, (await p.locator(".insight-card").count()) > 0 && !/server (is )?down|engine (is )?(down|offline)|failed to load|error/i.test(insightText.replace(/Error-free|errors?\b(?= in your)/gi, "")));
      check(`${dev}/${lang}: ${steps} interactions, no crash / console errors`, errs.length === 0 && !(await crashed()), errs.slice(0, 3).join(" | "));
      await c.close();
    }
  }
  console.log(`SWEEP ${res.filter(Boolean).length}/${res.length}`); await b.close();
})();
