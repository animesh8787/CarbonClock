// BETA / MONKEY TEST: what real, careless or curious users do - random taps
// everywhere and hostile text in every input - on phone and laptop. Passes only
// if nothing crashes, no error page appears and no console error is thrown.
const { chromium, devices } = require("playwright");
const APP = "http://localhost:4173";
const JUNK = ["<script>alert(1)</script>", "'; DROP TABLE users; --", "{\"$ne\":null}", "-1", "0", "1e309", "99999999999", "१२३", "😀🔥", "   ", "../../etc/passwd", "%00", "NaN", "12abc", "0x10", "ẞ̶͖̓", "a".repeat(500)];
const SKIP = /sign out|log out|logout|delete|leave circle|leave|remove|cancel request|dispute|suspend|reset/i;
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
(async () => {
  const b = await chromium.launch(); const summary = [];
  for (const [dev, opt] of [["phone", devices["Pixel 7"]], ["laptop", { viewport: { width: 1366, height: 900 } }]]) {
    const c = await b.newContext(opt); const p = await c.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push("PAGE " + e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR|fonts.g|status of 4\d\d/.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 120)); });
    p.on("dialog", (d) => { errs.push("DIALOG " + d.message()); d.dismiss(); }); // an alert() would mean injected script ran
    await p.goto(APP + "/login"); await p.fill('input[type="email"]', "ravi@test.dev"); await p.fill('input[type="password"]', "Str0ng!Passw0rd"); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
    let actions = 0, crashes = 0;
    for (const path of ["/calculator", "/calculator?d=electricity", "/calculator?d=food", "/calculator?d=cooking_fuel", "/calculator?d=consumption", "/marketplace?tab=post", "/marketplace", "/circles", "/profile", "/insights", "/dashboard", "/leaderboard", "/contact"]) {
      await p.goto(APP + path); await p.waitForTimeout(700);
      // 1) hostile text into every visible text/number input, then submit the nearest form
      const inputs = p.locator("input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]), textarea:visible");
      const n = await inputs.count();
      for (let i = 0; i < n; i++) {
        const v = JUNK[Math.floor(rnd() * JUNK.length)];
        await inputs.nth(i).fill(v, { timeout: 1500 }).catch(() => {}); actions++;
      }
      const submit = p.locator("form:visible button[type=submit]:visible, form:visible button:not([type]):visible").first();
      if (await submit.count()) { const t = (await submit.innerText().catch(() => "")) || ""; if (!SKIP.test(t)) { await submit.click({ timeout: 1500 }).catch(() => {}); actions++; await p.waitForTimeout(500); } }
      // 2) 12 random taps on safe buttons / chips / tabs
      for (let k = 0; k < 12; k++) {
        const btns = p.locator("main button:visible, main [role=tab]:visible, main [role=radio]:visible");
        const m = await btns.count(); if (!m) break;
        const el = btns.nth(Math.floor(rnd() * m));
        const t = (await el.innerText().catch(() => "")) || (await el.getAttribute("aria-label").catch(() => "")) || "";
        if (SKIP.test(t)) continue;
        await el.click({ timeout: 1500 }).catch(() => {}); actions++; await p.waitForTimeout(120);
        if (p.url().startsWith(APP) && !p.url().includes(path.split("?")[0])) await p.goto(APP + path).catch(() => {});
      }
      await p.keyboard.press("Escape").catch(() => {});
      if (/Something went wrong|कुछ गलत/.test(await p.locator("body").innerText().catch(() => ""))) { crashes++; errs.push(`ERROR PAGE on ${path}`); }
    }
    // 3) rapid double-submit of a real log (should create exactly one, or be refused as a duplicate)
    await p.goto(APP + "/calculator?d=food"); await p.waitForTimeout(700);
    const logBtn = p.locator("button.btn--primary:has-text('Log activity')");
    await Promise.all([logBtn.click().catch(() => {}), logBtn.click().catch(() => {}), logBtn.click().catch(() => {})]); actions += 3;
    await p.waitForTimeout(1200);
    const token = await p.evaluate(() => localStorage.getItem("stbct_token"));
    const hist = await p.evaluate(async (t) => (await (await fetch("http://localhost:5000/api/v1/carbon/activities?limit=10", { headers: { Authorization: `Bearer ${t}` } })).json()).data, token);
    const recent = hist.filter((a) => Date.now() - new Date(a.createdAt).getTime() < 4000);
    const ok = errs.length === 0 && crashes === 0 && recent.length <= 1;
    summary.push(ok);
    console.log(`${ok ? "✔" : "✘"} ${dev}: ${actions} random/hostile actions, ${crashes} error pages, triple-tap Log created ${recent.length} record(s)${errs.length ? "\n   " + [...new Set(errs)].slice(0, 6).join("\n   ") : ""}`);
    await c.close();
  }
  console.log(`BETA ${summary.filter(Boolean).length}/${summary.length}`); await b.close();
})();
