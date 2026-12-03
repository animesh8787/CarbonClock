const { chromium, devices } = require("playwright");
const APP = process.env.APP_URL || "http://localhost:4173", API = process.env.API_URL || "http://localhost:5000/api/v1", PW = process.env.DEMO_PASSWORD || "Demo-Seed-2026!";
const results = []; const check = (n, ok, d = "") => { results.push(ok); console.log(`${ok ? "✔" : "✘"} ${n} ${d}`); };
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [["phone", devices["Pixel 7"]], ["laptop", { viewport: { width: 1440, height: 900 } }]]) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage();
    const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && !/ERR_TUNNEL_CONNECTION_FAILED|ERR_FAILED|fonts\.g|unpkg|cdnjs/.test(m.text() + (m.location()?.url || "")) && errs.push(m.text() + " @ " + (m.location()?.url || "")));
    const posts = []; p.on("request", (r) => r.method() === "POST" && r.url().includes("/carbon/activities") && posts.push(r.postDataJSON()));
    await p.goto(APP + "/login"); await p.fill('input[type="email"]', "ravi.demo@carbonclock.in"); await p.fill('input[type="password"]', PW);
    await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
    await p.goto(APP + "/calculator"); await p.waitForSelector(".quick-chip", { timeout: 15000 }).catch(() => {});
    const chips = await p.$$eval(".quick-chip", (els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
    check(`${name}: usuals strip shows`, chips.length >= 2, JSON.stringify(chips));
    await p.screenshot({ path: `quick_${name}.png`, fullPage: false });
    const before = await p.$$eval(".row-list .row", (r) => r.length);
    // double tap fast: must log once
    // two taps in the same instant (faster than any re-render)
    await p.evaluate(() => { const c = document.querySelector(".quick-chip"); c.click(); c.click(); });
    await p.waitForSelector(".toast-undo", { timeout: 8000 });
    await p.waitForTimeout(1200);
    check(`${name}: double tap sends one log`, posts.length === 1, `posts=${posts.length}`);
    check(`${name}: log carries a one-time ref`, /^[A-Za-z0-9-]{8,64}$/.test(posts[0]?.clientRef || ""));
    const title = await p.locator(".row-list .row .row-title").first().innerText();
    check(`${name}: history shows a readable name`, !/_/.test(title), title);
    await p.screenshot({ path: `quick_${name}_toast.png` });
    await p.locator(".toast-undo button").first().click();
    await p.waitForTimeout(1500);
    const undone = await p.locator(".row-list .row").first().innerText();
    const rev = await p.evaluate(async (api) => (await fetch(api + "/carbon/activities?limit=3", { headers: { Authorization: "Bearer " + localStorage.getItem("stbct_token") } }).then((r) => r.json())).data, API);
    check(`${name}: toast Undo reverses it`, Boolean(rev[0]?.reversedBy), rev[0]?.subtype);
    const ow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`${name}: no sideways scroll`, ow <= 0, `overflow=${ow}`);
    check(`${name}: no console errors`, errs.length === 0, errs.join(" | ").slice(0, 300));
    await ctx.close();
  }
  await b.close();
  console.log(`QUICKLOG ${results.filter(Boolean).length}/${results.length}`);
})();
