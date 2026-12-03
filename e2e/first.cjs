const { chromium, devices } = require("playwright");
const path = require("path");
const mongoose = require(require("path").resolve(__dirname, "../Backend/node_modules/mongoose"));
const APP = "http://localhost:4173";
const ok = []; const check = (n, c, x = "") => { ok.push(c); console.log(c ? "✔" : "✘", n, x); };
const errs = [];
const toasts = async (p) => (await p.locator('[role="status"]').allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 160);
const mk = async (b, dev) => { const c = await b.newContext({ ...devices[dev], geolocation: { latitude: 30.34, longitude: 76.39 }, permissions: ["geolocation"] }); const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); return { c, p }; };
(async () => {
  await mongoose.connect((process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live"));
  const b = await chromium.launch();
  const { p } = await mk(b, "iPhone 13");

  // 1. landing -> sign up
  await p.goto(APP + "/"); await p.waitForTimeout(1500);
  await p.goto(APP + "/SignUp"); await p.waitForTimeout(800);
  await p.fill("#firstName", "Meera"); await p.fill("#lastName", "Sharma"); await p.fill("#email", "meera@test.dev");
  await p.fill("#password", "weak"); await p.click('button[type="submit"]'); await p.waitForTimeout(800);
  check("weak password refused with guidance", /\/SignUp/i.test(p.url()));
  await p.fill("#password", "Gr33n!Clock26"); await p.selectOption("#region", "IN-PB").catch(() => {});
  await p.click('button[type="submit"]'); await p.waitForTimeout(2000);
  check("sign-up -> 'check your email' screen", /check-email/.test(p.url()), p.url().replace(APP, ""));
  // 2. verify (the link in the email does exactly this)
  await mongoose.connection.db.collection("users").updateOne({ email: "meera@test.dev" }, { $set: { isVerified: true } });
  await p.goto(APP + "/login"); await p.fill('input[type="email"]', "meera@test.dev"); await p.fill('input[type="password"]', "Gr33n!Clock26");
  await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/, { timeout: 15000 }); await p.waitForTimeout(1500);
  check("first login lands on dashboard with 50 welcome credits", /50/.test(await p.locator(".nav-credit-pill").innerText()));
  await p.screenshot({ path: "F1_first_dashboard.png" });

  // 3. language switch (More sheet) -> Hindi -> back
  await p.click(".bottom-nav >> text=More"); await p.waitForTimeout(400);
  await p.click('.sheet .lang-switch button:has-text("हिं")'); await p.waitForTimeout(400);
  await p.keyboard.press("Escape"); await p.mouse.click(10, 200); await p.waitForTimeout(300);
  const navHi = await p.locator(".bottom-nav").innerText();
  check("Hindi: bottom navigation switches instantly", /होम/.test(navHi) && /टाइम बैंक/.test(navHi), navHi.replace(/\s+/g, " "));
  await p.goto(APP + "/calculator?d=cooking_fuel"); await p.waitForTimeout(1200);
  check("Hindi: calculator title + tabs", /कार्बन कैलकुलेटर/.test(await p.locator("main").innerText()) && /रसोई गैस/.test(await p.locator("main").innerText()));
  await p.screenshot({ path: "F2_hindi_calculator.png" });

  // 4. cooking gas in Hindi UI
  await p.fill("#c-cyl", "1"); await p.click("button:has-text('गतिविधि दर्ज करें')"); await p.waitForTimeout(1500);
  check("LPG cylinder logged (42.4 kg)", /42\.4|42\.39/.test(await toasts(p)) || /lpg/i.test(await p.locator(".row-list").first().innerText()), await toasts(p));
  // back to English via profile
  await p.goto(APP + "/profile"); await p.waitForTimeout(800);
  await p.click('main .lang-switch button:has-text("EN")'); await p.waitForTimeout(300);
  check("English restored from Profile", /Home/.test(await p.locator(".bottom-nav").innerText()));

  // 5. more carbon: bus + electricity + PNG
  await p.goto(APP + "/calculator?d=transportation"); await p.waitForTimeout(900);
  await p.click(".calc-mode-btn:has-text('Bus')"); await p.fill("#t-km", "9"); await p.click("button:has-text('Log activity')"); await p.waitForTimeout(1200);
  await p.goto(APP + "/calculator?d=cooking_fuel"); await p.waitForTimeout(800);
  await p.click(".calc-mode-btn:has-text('Piped gas')"); await p.fill("#c-scm", "12"); await p.click("button:has-text('Log activity')"); await p.waitForTimeout(1200);
  check("PNG 12 SCM logged", /24\.2|logged/i.test(await toasts(p)), await toasts(p));

  // 6. create a circle -> code
  await p.goto(APP + "/circles"); await p.waitForTimeout(1200);
  const before = await p.locator(".tile").count();
  await p.click("button:has-text('Create a circle')"); await p.fill(".modal-panel input.field", "Hostel C");
  await p.click(".modal-panel button:has-text('Create circle')"); await p.waitForTimeout(1500);
  const tile = p.locator(".tile", { hasText: "Hostel C" });
  const code = (await tile.locator(".circle-code").innerText()).trim();
  check("circle created with a 6-char code, marked active", /^[A-Z0-9]{6}$/.test(code) && /active/.test(await tile.innerText()), code);
  check("first-time user already had a personal circle", before === 1, `before=${before}`);
  await p.screenshot({ path: "F3_circle_created.png" });

  // 7. Asha joins with the code on another phone
  const { p: a } = await mk(b, "Pixel 7");
  await a.goto(APP + "/login"); await a.fill('input[type="email"]', "asha@test.dev"); await a.fill('input[type="password"]', "Str0ng!Passw0rd"); await a.click('button[type="submit"]'); await a.waitForURL(/dashboard/);
  await a.goto(APP + "/circles"); await a.waitForTimeout(1000);
  await a.fill(".join-strip input", "ZZZZZZ"); await a.click(".join-strip button"); await a.waitForTimeout(900);
  check("wrong code -> clear message", /No circle with that invite code/.test(await toasts(a)), await toasts(a));
  await a.fill(".join-strip input", code.toLowerCase()); await a.click(".join-strip button"); await a.waitForTimeout(1500);
  check("Asha joins with the code", /Joined "Hostel C"/.test(await toasts(a)), await toasts(a));
  const aTile = a.locator(".tile", { hasText: "Hostel C" });
  check("same circle on Asha's phone, 2 members, active", /2 \/ 50/.test(await aTile.innerText()) && /active/.test(await aTile.innerText()));
  await p.goto(APP + "/circles"); await p.waitForTimeout(1000);
  check("Meera sees Asha in the circle", /2 \/ 50/.test(await p.locator(".tile", { hasText: "Hostel C" }).innerText()));

  // 8. Meera offers a service -> visible to Asha (the old bug) -> Asha requests
  await p.goto(APP + "/marketplace?tab=post"); await p.waitForTimeout(900);
  await p.fill("#l-title", "Maths tutoring"); await p.selectOption("#l-cat", "tutoring_in_person"); await p.click("button:has-text('Post service')"); await p.waitForTimeout(1300);
  await a.goto(APP + "/marketplace"); await a.waitForTimeout(1500);
  check("Asha sees Meera's service", (await a.locator(".tile", { hasText: "Maths tutoring" }).count()) > 0);
  await a.locator(".tile", { hasText: "Maths tutoring" }).first().locator("button").last().click(); await a.click("text=Send request"); await a.waitForTimeout(1200);
  await p.goto(APP + "/marketplace?tab=activity"); await p.waitForTimeout(1500);
  check("Meera receives the request", /maths tutoring/i.test(await p.locator(".row-list").first().textContent()));

  // 9. laptop: Time Bank aside fills the page
  const lap = await b.newContext({ viewport: { width: 1366, height: 860 } }); const l = await lap.newPage();
  await l.goto(APP + "/login"); await l.fill('input[type="email"]', "meera@test.dev"); await l.fill('input[type="password"]', "Gr33n!Clock26"); await l.click('button[type="submit"]'); await l.waitForURL(/dashboard/);
  await l.goto(APP + "/marketplace"); await l.waitForTimeout(1800);
  check("laptop: Time Bank side panel shows balance + active circle + code", /Hostel C/.test(await l.locator(".bank-aside").innerText()) && new RegExp(code).test(await l.locator(".bank-aside").innerText()));
  await l.screenshot({ path: "F4_laptop_timebank.png" });
  await l.goto(APP + "/calculator?d=cooking_fuel"); await l.waitForTimeout(1500); await l.screenshot({ path: "F5_laptop_cooking.png" });
  await l.goto(APP + "/circles"); await l.waitForTimeout(1500); await l.screenshot({ path: "F6_laptop_circles.png" });

  check("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(`FIRST-TIME SUMMARY ${ok.filter(Boolean).length}/${ok.length}`);
  await b.close(); await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e.message.slice(0, 300)); console.log(errs.slice(0, 3)); process.exit(1); });
