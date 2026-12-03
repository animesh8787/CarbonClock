// USER ACCEPTANCE: real personas doing what they'd actually do, in the browser.
const { chromium, devices } = require("playwright");
const path = require("path");
const mongoose = require(require("path").resolve(__dirname, "../Backend/node_modules/mongoose"));
const APP = "http://localhost:4173", API = "http://localhost:5000/api/v1";
const res = []; const check = (n, c, x = "") => { res.push(c); console.log(c ? "✔" : "✘", n, x); };
const mkUser = async (first, region) => {
  const email = `${first.toLowerCase()}.${Date.now()}@test.dev`;
  await fetch(API + "/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ firstName: first, lastName: "U", email, password: "Str0ng!Passw0rd", region }) });
  await mongoose.connection.db.collection("users").updateOne({ email }, { $set: { isVerified: true } });
  return email;
};
const signIn = async (p, email) => { await p.goto(APP + "/login"); await p.fill('input[type="email"]', email); await p.fill('input[type="password"]', "Str0ng!Passw0rd"); await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/); };
(async () => {
  await mongoose.connect((process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live"));
  const b = await chromium.launch(); const errs = [];

  // Persona 1: Priya, vegetarian student from Chennai, on her phone
  const priya = await mkUser("Priya", "IN-TN");
  const pc = await b.newContext({ ...devices["Pixel 7"] }); const p = await pc.newPage(); p.on("pageerror", (e) => errs.push("priya " + e.message));
  await signIn(p, priya);
  await p.goto(APP + "/calculator?d=food"); await p.waitForTimeout(1000);
  check("Priya: food opens on South Indian cuisine (from her state)", await p.locator(".seg-btn.is-active", { hasText: "South" }).count() === 1);
  await p.click(".diet-chip--vegetarian");
  const optTexts = await p.locator("#f-item option").allTextContents();
  check("Priya: Veg filter hides every non-veg dish", optTexts.length > 20 && !optTexts.some((t) => /chicken|mutton|fish|prawn|beef|pork|egg/i.test(t)), `${optTexts.length} options`);
  await p.locator(".fp-card", { hasText: "Sambar rice" }).first().click();
  await p.click(".stepper--lg button[aria-label='More servings']");
  check("Priya: quick card + stepper set 'Sambar rice ×2'", (await p.inputValue("#f-item")) === "sambar_rice" && (await p.inputValue("#f-serv")) === "2");
  await p.click("button.btn--primary:has-text('Log activity')");
  await p.waitForSelector(".logged-burst", { timeout: 6000 }).catch(() => {});
  check("Priya: logging shows the success burst", await p.locator(".logged-burst").count() === 1);
  await p.waitForTimeout(800);
  check("Priya: 'Logged today' meter updated", Number((await p.locator(".today-meter-head strong").innerText()).replace(/[^\d.]/g, "")) > 0.5);
  await p.fill(".fp-search input", "dhokla");
  check("Priya: search finds a Gujarati dish from another region", (await p.locator("#f-item option").allTextContents()).some((t) => /dhokla/i.test(t)));
  await p.goto(APP + "/calculator?d=electricity"); await p.waitForTimeout(700);
  await p.click(".estimator-toggle");
  await p.click("li:has-text('AC (1.5 ton)') button[aria-label^='More']"); await p.click("li:has-text('AC (1.5 ton)') button[aria-label^='More']");
  await p.click(".estimator-foot .btn");
  const kwh = await p.inputValue("input[type=number]");
  check("Priya: appliance estimator fills the kWh field", Number(kwh) > 1, `${kwh} kWh`);

  // Persona 2: Arjun, non-veg from Kolkata, on a laptop: logs, checks dashboard charts
  const arjun = await mkUser("Arjun", "IN-WB");
  const lc = await b.newContext({ viewport: { width: 1366, height: 900 } }); const a = await lc.newPage(); a.on("pageerror", (e) => errs.push("arjun " + e.message));
  await signIn(a, arjun);
  await a.goto(APP + "/calculator?d=food"); await a.waitForTimeout(900);
  check("Arjun: East cuisine by default; macher jhol offered", (await a.locator(".seg-btn.is-active").first().innerText()).includes("East") && (await a.locator(".fp-card", { hasText: "Macher jhol" }).count()) === 1);
  await a.selectOption("#f-item", "kosha_mangsho"); await a.waitForTimeout(300);
  const swap = await a.locator("button.swap-hint").innerText().catch(() => "");
  check("Arjun: a lower-carbon Bengali/all-India swap is suggested for mutton", /swap/i.test(swap) && !/fried rice/i.test(swap), swap.replace(/\s+/g, " ").slice(0, 90));
  await a.click("button.btn--primary:has-text('Log activity')"); await a.waitForTimeout(1200);
  await a.goto(APP + "/dashboard"); await a.waitForTimeout(1800);
  check("Arjun: trend chart shows his log, stacked by category", await a.locator(".trend-card .bar-fill").count() >= 1);
  await a.click(".trend-card .seg-btn:has-text('30 days')"); await a.waitForTimeout(400);
  check("Arjun: 30-day view shows today's bar", await a.locator(".trend-card .bar-fill").count() >= 1);
  await a.locator(".trend-card .bar").last().hover(); await a.waitForTimeout(250);
  check("Arjun: hovering a bar shows the exact value", /kg/.test(await a.locator(".trend-tip").innerText()));
  await a.click(".trend-card .seg-btn:has-text('CO₂ saved')"); await a.waitForTimeout(300);
  check("Arjun: switching to 'CO₂ saved' re-renders (no crash)", await a.locator(".trend-card").count() === 1);
  check("Arjun: circle comparison card present with ranking", await a.locator(".compare-card .rank-bars li").count() >= 1);

  // Persona 3: Admin reviews risk desk and audit log
  const ac = await b.newContext({ viewport: { width: 1366, height: 900 } }); const ad = await ac.newPage(); ad.on("pageerror", (e) => errs.push("admin " + e.message));
  await signIn(ad, "asha@test.dev");
  await ad.goto(APP + "/admin"); await ad.waitForTimeout(1800);
  const adminText = await ad.locator("body").innerText();
  const isAdmin = /risk signals/i.test(adminText);
  check("Admin page: risk desk + audit log render for admins (or access is refused for non-admins)", isAdmin ? /audit log/i.test(adminText) : /not allowed|admin/i.test(adminText));

  // Persona 4: Hindi user
  const hc = await b.newContext({ ...devices["Pixel 7"] }); const h = await hc.newPage(); h.on("pageerror", (e) => errs.push("hindi " + e.message));
  await h.goto(APP + "/login"); await h.evaluate(() => localStorage.setItem("cc_lang", "hi")); await signIn(h, priya);
  await h.goto(APP + "/calculator?d=food"); await h.waitForTimeout(900);
  check("Hindi: food picker labels in Hindi", /आपका भोजन/.test(await h.locator("body").innerText()));
  check("No page errors across all personas", errs.length === 0, errs.join(" | "));
  console.log(`UAT ${res.filter(Boolean).length}/${res.length}`);
  await b.close(); await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
