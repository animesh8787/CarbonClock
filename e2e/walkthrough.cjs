// Full product walkthrough: a brand-new user (Priya, Delhi) from typing the address
// to every tab, with real inputs; friends Ravi/Meena (demo accounts) on other devices.
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");
const S = process.env.WALK_DIR || path.join(require("os").tmpdir(), "carbonclock-walkthrough");
const mongoose = require(path.resolve(__dirname, "../Backend/node_modules/mongoose"));
const APP = "http://localhost:4173";
const OUT = path.join(S, "walk/shots");
fs.mkdirSync(OUT, { recursive: true });
const DEMO_PW = "Demo-Seed-2026!";
const EMAIL = `priya.sharma.${Date.now().toString(36)}@example.com`;
const PW = "Green&Delhi2026";
const shots = []; const fails = [];
let n = 0;
const shot = async (p, title, caption, opts = {}) => {
  n += 1;
  const file = `${String(n).padStart(2, "0")}_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40)}.jpg`;
  await p.waitForTimeout(opts.wait ?? 700);
  // a milestone celebration may pop up on the dashboard; close it unless it is the subject of this screen
  if (!/celebration/i.test(title) && await p.locator(".celebrate").count()) {
    await p.locator(".celebrate button").click().catch(() => {}); await p.waitForTimeout(500);
  }
  await p.screenshot({ path: path.join(OUT, file), type: "jpeg", quality: 82, fullPage: !!opts.full });
  shots.push({ file, title, caption, device: opts.device || "Laptop 1366×768" });
  console.log("📸", file);
};
const step = async (name, fn) => { try { await fn(); } catch (e) { fails.push(`${name}: ${e.message.split("\n")[0]}`); console.log("✘", name, e.message.split("\n")[0]); } };
const login = async (p, email, pw) => {
  await p.goto(APP + "/login"); await p.fill('input[type="email"]', email); await p.fill('input[type="password"]', pw);
  await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/, { timeout: 15000 }); await p.waitForTimeout(1200);
};
const dismissToasts = async (p) => { await p.evaluate(() => document.querySelectorAll("[role=status]").forEach(() => {})); await p.waitForTimeout(300); };

(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/cc_live");
  const db = mongoose.connection.db;
  const b = await chromium.launch();
  const laptop = { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2, geolocation: { latitude: 28.6139, longitude: 77.209 }, permissions: ["geolocation"] };
  const ctxP = await b.newContext(laptop);
  const p = await ctxP.newPage();

  /* ---------- 1. Typing the address: landing page ---------- */
  await step("landing", async () => {
    await p.goto(APP + "/"); await p.waitForTimeout(2500);
    await shot(p, "Landing page", "A new visitor types the address and lands on the landing page. The top bar offers Start Tracking (sign up) and Sign in.", { wait: 1500 });
    await p.mouse.wheel(0, 900); await shot(p, "Landing features", "Scrolling down: what CarbonClock does (time bank + carbon tracking + rewards).", { wait: 1500 });
    await p.mouse.wheel(0, 1100); await shot(p, "Landing stats", "Stats section: 1 hour = equal value, 5 tracked domains, eco rewards.", { wait: 1500 });
  });

  /* ---------- 2. Sign up ---------- */
  await step("signup", async () => {
    await p.goto(APP + "/SignUp"); await p.waitForTimeout(1500);
    await shot(p, "Sign up", "Sign up: name, email, a strong password and the state (used for regional cuisine and the grid label).");
    await p.fill("#firstName", "Priya"); await p.fill("#lastName", "Sharma"); await p.fill("#email", EMAIL); await p.fill("#password", PW);
    await p.selectOption("#region", "IN-DL").catch(() => {});
    await shot(p, "Sign up filled", "Filled in. The password meter shows every rule is met.");
    await p.click("button.submit-button"); await p.waitForURL(/check-email/, { timeout: 15000 });
    await shot(p, "Check your email", "No session yet: the account must be verified by email first. (On this local test server no email service is connected, so the page shows its fallback note and the link is written to the server log; with Resend configured the email arrives.)", { wait: 1200 });
  });

  /* ---------- 3. Verify email (link from the email) ---------- */
  await step("verify", async () => {
    let link = null;
    for (let i = 0; i < 20 && !link; i++) {
      const log = fs.readFileSync(path.join(S, "work/Backend/live.log"), "utf8");
      const m = log.match(new RegExp(`Verification link for ${EMAIL.replace(/[.+]/g, "\\$&")}: (\\S+)`));
      link = m && m[1].replace("http://localhost:5173", APP);
      if (!link) await p.waitForTimeout(500);
    }
    if (!link) throw new Error("verification link not found in server log");
    await p.goto(link); await p.waitForTimeout(800);
    await shot(p, "Email verified", "Opening the link from the email verifies the account and signs Priya in.", { wait: 300 });
    await p.waitForURL(/dashboard/, { timeout: 10000 }); await p.waitForTimeout(2500);
    await shot(p, "First dashboard", "Priya's first dashboard: 50 starting credits, an empty-state guide to the calculator and the Time Bank.");
  });

  /* ---------- 4. Carbon calculator: every domain ---------- */
  const logBtn = () => p.locator("form.panel button.btn--primary.btn--full").first();
  await step("transport", async () => {
    await p.goto(APP + "/calculator"); await p.waitForTimeout(1500);
    await p.getByRole("button", { name: /^Bus$/ }).first().click().catch(() => {});
    await p.fill("#t-km", "12");
    await shot(p, "Calculator transport", "Carbon calculator, Transport: Bus, 12 km. The live estimate and the saving versus driving update as she types; the source is cited.");
    await logBtn().click(); await p.waitForTimeout(1200); await p.evaluate(() => scrollTo(0, 0));
    await shot(p, "Logged transport", "Logged: a confirmation, the success burst on the estimate card, and the 'Logged today' meter against the Indian average of 5.5 kg.", { wait: 300 });
  });
  await step("ticket", async () => {
    await p.getByRole("button", { name: /Rail|Metro/ }).first().click();
    await p.waitForTimeout(500);
    const chooser = p.waitForEvent("filechooser");
    await p.locator(".doc-scan-btn").first().click();
    (await chooser).setFiles(path.join(S, "ocrtest/ticket_dmrc.jpg"));
    await p.waitForSelector("text=/Use these values|इन मानों/", { timeout: 60000 });
    await shot(p, "Ticket scan", "Scan ticket: a DMRC ticket photo is read on the phone (OCR runs on the device; the photo is never uploaded). Operator, date, fare and ticket number are filled in.");
    await p.getByRole("button", { name: /Use these values/ }).click(); await p.waitForTimeout(600);
    await p.fill("#t-km", "9"); await logBtn().click(); await p.waitForTimeout(1500);
    await shot(p, "Ticket verified trip", "Metro trip logged with the ticket attached: marked 'verified by ticket'. Each ticket can be used once, by anyone.", { wait: 300 });
  });
  await step("electricity", async () => {
    await p.goto(APP + "/calculator?d=electricity"); await p.waitForTimeout(1200);
    await p.locator(".estimator-toggle").click(); await p.waitForTimeout(300);
    for (const name of ["Air conditioner", "Ceiling fan", "LED"]) {
      const more = p.getByRole("button", { name: new RegExp(`More ${name}`, "i") }).first();
      for (let i = 0; i < 3; i++) await more.click().catch(() => {});
    }
    await shot(p, "Appliance estimator", "Electricity: don't know your units? The appliance estimator (BEE star-rated wattages) works out kWh from what you use.");
    await p.getByRole("button", { name: /^Use/ }).first().click().catch(() => {});
    await p.fill("#e-kwh", "6"); await logBtn().click(); await p.waitForTimeout(1500);
  });
  await step("bill", async () => {
    const chooser = p.waitForEvent("filechooser");
    await p.locator(".doc-scan-btn").first().click();
    (await chooser).setFiles(path.join(S, "ocrtest/bill_bses.jpg"));
    await p.waitForSelector("text=/Use these values/", { timeout: 60000 });
    await shot(p, "Bill scan", "Scan electricity bill: units, billing days, consumer number, bill date and DISCOM are read on the phone and cross-checked with the meter readings.");
    await p.getByRole("button", { name: /Use these values/ }).click(); await p.waitForTimeout(2000);
    await shot(p, "Bill logged", "Bill logged as verified (values read from the photo, unedited). The same bill can never be logged twice.", { wait: 300 });
  });
  await step("cooking", async () => {
    await p.goto(APP + "/calculator?d=cooking_fuel"); await p.waitForTimeout(1200);
    await shot(p, "Cooking gas", "Cooking gas: LPG cylinders (14.2 / 5 / 19 kg) or piped gas in SCM. One 14.2 kg cylinder = 42.39 kg CO₂ (IPCC).");
    await logBtn().click(); await p.waitForTimeout(1200);
  });
  await step("food", async () => {
    await p.goto(APP + "/calculator?d=food"); await p.waitForTimeout(1500);
    await p.getByRole("radio", { name: /Veg$/ }).first().click().catch(() => {});
    await p.waitForTimeout(500);
    await shot(p, "Food picker", "Food: Priya's region (Delhi → North) opens first. Diet filter (Vegan · Veg · Egg · Non-veg · Jain), search, quick picks, and a lower-carbon swap in the same cuisine.");
    await p.locator(".fp-card").first().click().catch(() => {});
    await logBtn().click(); await p.waitForTimeout(1200);
    await p.getByRole("radio", { name: /^All$/ }).first().click().catch(() => {});
    await p.fill('.fp-search input', "mutton"); await p.waitForTimeout(700);
    await p.locator(".swap-hint").scrollIntoViewIfNeeded().catch(() => {});
    await shot(p, "Food swap", "Choosing a non-veg dish shows a lower-carbon swap within the same cuisine and how much it saves; tapping it applies the swap.");
    await logBtn().click(); await p.waitForTimeout(1200);
  });
  await step("shopping", async () => {
    await p.goto(APP + "/calculator?d=consumption"); await p.waitForTimeout(1200);
    await shot(p, "Shopping", "Shopping: clothing, electronics, home & kitchen, everyday items. Savings are never accepted from the phone.");
    await logBtn().click(); await p.waitForTimeout(1200);
  });
  await step("usuals", async () => {
    await p.goto(APP + "/calculator"); await p.waitForTimeout(1200);
    await p.getByRole("button", { name: /^Bus$/ }).first().click().catch(() => {});
    await p.fill("#t-km", "12"); await logBtn().click(); await p.waitForTimeout(1800);
    await p.reload(); await p.waitForTimeout(2000);
    await shot(p, "Your usuals", "'Your usuals': things she logs often (the 12 km bus ride) become one-tap chips with Undo. Same checks as manual entry.");
    await p.locator(".quick-chip").first().click(); await p.waitForTimeout(900);
    await shot(p, "Usual logged with undo", "One tap logged it again; the toast offers Undo.", { wait: 200 });
    await p.locator(".row-list").first().scrollIntoViewIfNeeded();
    await shot(p, "Recent activity", "Recent activity with how each entry was verified (ticket, bill, self-reported) and an Undo button.", { wait: 800 });
  });
  await step("history", async () => {
    // A week of Priya's earlier days (the app accepts entries up to 7 days back)
    const tok = await p.evaluate(() => localStorage.getItem("stbct_token"));
    // noon India time, d calendar days ago (IST), so the run gives the same streak at any hour
    const day = (d) => `${new Date(Date.now() + 19800000 - d * 86400000).toISOString().slice(0, 10)}T06:30:00.000Z`;
    const items = [
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ domain: "transportation", subtype: d % 2 ? "rail_metro" : "public_transit", distanceKm: 10 + d, occurredAt: day(d) })),
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ domain: "electricity", subtype: "grid_electricity", kwh: 4 + (d % 3), occurredAt: day(d) })),
      ...[1, 2, 3, 4, 5, 6].map((d) => ({ domain: "food", subtype: d % 3 ? "veg_thali" : "rajma_chawal", servings: 1, occurredAt: day(d) })),
      { domain: "transportation", subtype: "petrol_car", distanceKm: 18, occurredAt: day(3) },
    ];
    for (const it of items) await p.evaluate(async ([it, tok]) => fetch("http://localhost:5000/api/v1/carbon/activities", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` }, body: JSON.stringify(it) }), [it, tok]);
  });
  await step("hindi", async () => {
    await p.goto(APP + "/calculator?d=food"); await p.waitForTimeout(1200);
    await p.evaluate(() => { try { localStorage.setItem("cc_lang", "hi"); } catch {} });
    await p.getByRole("button", { name: /हिं|हिन्दी|HI/ }).first().click().catch(() => {});
    await p.reload(); await p.waitForTimeout(1500);
    await shot(p, "Hindi", "The whole app switches to Hindi (English is the default): tabs, buttons, food picker, charts.");
    await p.getByRole("button", { name: /^EN$/ }).first().click().catch(() => {});
    await p.evaluate(() => { try { localStorage.setItem("cc_lang", "en"); } catch {} });
  });
  await step("dashboard data", async () => {
    await p.goto(APP + "/dashboard"); await p.waitForTimeout(3000);
    if (await p.locator(".celebrate").count()) {
      await shot(p, "Streak celebration", "A week of logging crosses the 7-day mark: a one-time celebration with light confetti. It appears once per milestone (new level, first exchange, 7/30/100-day streak) and never for a level going down.");
      await p.locator(".celebrate button").click(); await p.waitForTimeout(600);
    }
    await shot(p, "Dashboard with data", "Dashboard after a week of logging: credits, CO₂ saved, trees, points, and 'What do you want to do today?' quick actions.");
    await p.locator(".trend-card").scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
    await p.getByRole("tab", { name: /30 days/ }).click().catch(() => {});
    const bars = p.locator(".trend-plot .bar"); const c = await bars.count();
    if (c) await bars.nth(c - 1).hover();
    await shot(p, "Your carbon story", "'Your carbon story': her own daily emissions for 30 days, with a labelled average line, total, average and change versus the previous day. Hovering shows the exact value.");
    await p.locator(".trend-card .seg-btn", { hasText: /saved/i }).first().click(); await p.waitForTimeout(900);
    await shot(p, "CO2 saved chart", "Switching to CO₂ saved: savings from metro, bus and verified trips versus driving.");
  });

  /* ---------- 5. Circles ---------- */
  const demoCircle = await db.collection("friendgroups").findOne({ name: "Hostel C — Demo" });
  await step("circles", async () => {
    await p.goto(APP + "/circles"); await p.waitForTimeout(1500);
    await shot(p, "Circles", "Circles: every new user owns one circle with a 6-character code. Friends join by typing it; leaderboards unlock at 5 members.");
    await p.locator('input[placeholder="K7QM2P"]').fill(demoCircle.inviteCode);
    await shot(p, "Join with code", `Priya types her friends' code (${demoCircle.inviteCode}) to join 'Hostel C — Demo'.`, { wait: 300 });
    await p.getByRole("button", { name: /^Join$/ }).click(); await p.waitForTimeout(1800);
    await shot(p, "Joined circle", "Joined. It becomes her active circle; members and the invite code are shown.");
  });
  await step("compare", async () => {
    await p.goto(APP + "/dashboard"); await p.waitForTimeout(2500);
    await p.locator(".compare-card").scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
    for (const chip of await p.locator(".compare-card .legend-chip.is-off").all()) await chip.click().catch(() => {});
    await shot(p, "You vs your circle", "'You vs your circle': Priya's line, the circle average and each friend she switches on, plus a ranking. Only members of her own circle are ever shown.");
  });

  /* ---------- 6. Time Bank with friends on other devices ---------- */
  const ctxR = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2, geolocation: { latitude: 28.61405, longitude: 77.20915 }, permissions: ["geolocation"] });
  const r = await ctxR.newPage();
  await step("ravi login", async () => { await login(r, "ravi.demo@carbonclock.in", DEMO_PW); });
  await step("browse", async () => {
    await p.goto(APP + "/marketplace"); await p.waitForTimeout(2500);
    await shot(p, "Time Bank browse", "Time Bank: services offered in her circle, 'Matched for you' suggestions, reliability chips, and her credits on the right. 1 hour = 10 credits.");
    const tile = p.locator(".tile", { hasText: /cycle repair/i }).first();
    await tile.getByRole("button").last().click(); await p.waitForTimeout(600);
    await shot(p, "Request a service", "Requesting 'Cycle repair' from Ravi: she pays only for time measured between the two QR scans.", { wait: 300 });
    await p.locator(".modal-panel button.btn--primary").click(); await p.waitForTimeout(1500);
  });
  await step("ravi accept", async () => {
    await r.goto(APP + "/marketplace?tab=activity"); await r.waitForTimeout(2000);
    await shot(r, "Provider accepts", "Ravi (on his own device) sees the request and accepts. Priya's 10 credits are then reserved (escrow).", { device: "Ravi's laptop" });
    await r.locator(".txn-row", { hasText: /cycle repair/i }).getByRole("button", { name: /Accept/ }).first().click(); await r.waitForTimeout(1500);
  });
  let startCode = null;
  await step("start session", async () => {
    await r.reload(); await r.waitForTimeout(1500);
    await r.locator(".txn-row", { hasText: /cycle repair/i }).getByRole("button", { name: /Start session/ }).first().click();
    await r.waitForSelector(".proof-code", { timeout: 15000 });
    await shot(r, "Start QR", "Ravi taps 'Start session': his phone shows a QR that changes every 30 seconds, with the 6-character code under it.", { device: "Ravi's laptop" });
  });
  await step("scan start", async () => {
    await p.goto(APP + "/marketplace?tab=activity"); await p.waitForTimeout(1800);
    await p.locator(".txn-row", { hasText: /cycle repair/i }).getByRole("button", { name: /Scan start QR/ }).first().click(); await p.waitForTimeout(800);
    await p.getByRole("button", { name: /Scan start QR|Scan/ }).last().click().catch(() => {});
    await p.waitForTimeout(800);
    await p.getByRole("button", { name: /Type the code instead/ }).click().catch(() => {});
    startCode = (await r.locator(".proof-code").first().innerText()).trim(); // read live: codes rotate every 30 s
    await p.fill("#scan-code", startCode);
    await shot(p, "Scan start code", "Priya scans Ravi's QR with her own phone (here: typing the code, as you would without a camera). Her location is compared with his.");
    await p.getByRole("button", { name: /Verify code/ }).click(); await p.waitForTimeout(2000);
    await shot(p, "Session in progress", "Session started: both phones were together; the clock is running.");
  });
  await step("end session", async () => {
    const t = await db.collection("transactions").findOne({ title: { $exists: false }, status: "IN_PROGRESS" }, { sort: { updatedAt: -1 } });
    if (t) await db.collection("transactions").updateOne({ _id: t._id }, { $set: { "proof.checkIn.at": new Date(Date.now() - 55 * 60000) } });
    await r.keyboard.press("Escape").catch(() => {});
    await r.goto(APP + "/marketplace?tab=activity"); await r.waitForTimeout(1500);
    await r.locator(".txn-row", { hasText: /cycle repair/i }).getByRole("button", { name: /End session/ }).first().click();
    await r.waitForSelector(".proof-code", { timeout: 15000 });
    await shot(r, "End QR", "About an hour later Ravi shows the END QR.", { device: "Ravi's laptop" });
    await p.goto(APP + "/marketplace?tab=activity"); await p.waitForTimeout(1500);
    await p.locator(".txn-row", { hasText: /cycle repair/i }).getByRole("button", { name: /Scan end QR/ }).first().click(); await p.waitForTimeout(800);
    await p.getByRole("button", { name: /Scan end QR|Scan/ }).last().click().catch(() => {});
    await p.waitForTimeout(600);
    await p.getByRole("button", { name: /Type the code instead/ }).click().catch(() => {});
    const endCode = (await r.locator(".proof-code").first().innerText()).trim();
    await p.fill("#scan-code", endCode); await p.getByRole("button", { name: /Verify code/ }).click(); await p.waitForTimeout(2200);
    await shot(p, "Confirm and rate", "Priya scans the end code; the measured time is billed. She confirms and rates the service.");
    await p.locator(".modal-panel button.btn--primary").last().click().catch(() => {}); await p.waitForTimeout(2200);
    await p.keyboard.press("Escape").catch(() => {});
    await p.goto(APP + "/marketplace?tab=activity"); await p.waitForTimeout(1800);
    await shot(p, "Exchange completed", "Completed: 'QR + location verified', credits paid for the measured hour, points awarded, and a carbon record created automatically for repair work.");
    await p.goto(APP + "/marketplace?tab=credits"); await p.waitForTimeout(1800);
    await shot(p, "Credit statement", "Passbook-style credit statement: welcome credits, reserved, paid. Every line reconciles to the balance.");
  });
  await step("offer", async () => {
    await p.goto(APP + "/marketplace?tab=post"); await p.waitForTimeout(1500);
    await p.fill("#l-title", "Spoken English practice"); await p.selectOption("#l-cat", "tutoring_remote").catch(() => {});
    await p.fill("#l-desc", "30–60 min conversation practice for interviews"); await p.fill("#l-hours", "1");
    await shot(p, "Offer a service", "Offering her own time: 'Spoken English practice' (online), visible to her circle.");
    await p.locator("form button.btn--primary").last().click(); await p.waitForTimeout(1500);
  });
  const ctxM = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
  const m = await ctxM.newPage();
  await step("ask for help", async () => {
    await p.goto(APP + "/marketplace?tab=help"); await p.waitForTimeout(1500);
    await p.fill("#h-title", "Help setting up Excel for my project"); await p.selectOption("#h-cat", "digital_help"); await p.fill("#h-hours", "1");
    await p.fill("#h-desc", "Pivot tables + charts, before Friday");
    await shot(p, "Ask for help", "Ask for help (from the team's design board): what she needs, the category, hours and a deadline. The first friend who taps 'I can help' gets it.");
    await p.locator(".help-form button.btn--primary").click(); await p.waitForTimeout(1500);
    await p.getByText(/Your requests/i).first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(p, "Help posted", "Posted. Her request waits for a helper; credits are reserved only when someone takes it.");
    await login(m, "meena.demo@carbonclock.in", DEMO_PW);
    await m.goto(APP + "/marketplace?tab=help"); await m.waitForTimeout(2000);
    await shot(m, "Friend sees request", "Meena, on her device, sees Priya's request with the deadline and taps 'I can help'.", { device: "Meena's laptop" });
    await m.locator(".help-tile", { hasText: /excel/i }).getByRole("button", { name: "I can help" }).click(); await m.waitForTimeout(2000);
  });
  await step("meeting + overdue", async () => {
    await p.goto(APP + "/marketplace?tab=activity"); await p.waitForTimeout(1800);
    await shot(p, "Help taken, online room", "Taken by Meena. It's an online service, so a private meeting room link appears; the start/end codes are read out on the call.");
    await db.collection("transactions").updateMany({ title: "Help setting up Excel for my project", status: { $in: ["ACCEPTED", "REQUESTED", "IN_PROGRESS"] } }, { $set: { scheduledFor: new Date(Date.now() - 3600000) } });
    await p.reload(); await p.waitForTimeout(1800);
    await p.locator(".overdue-box").scrollIntoViewIfNeeded().catch(() => {});
    await shot(p, "Deadline passed prompt", "The deadline passed: 'Is the work done?' — It's done / Give more time (+1 or +3 days) / Not done – cancel.");
    await p.locator(".overdue-box").getByRole("button", { name: /\+1 day/ }).click(); await p.waitForTimeout(1500);
    const row = p.locator(".txn-row", { hasText: /excel/i }).first();
    await row.locator("summary").click(); await row.getByRole("button", { name: "Cancel exchange" }).click(); await p.waitForTimeout(500);
    await p.getByRole("button", { name: "Found another way" }).click().catch(() => {});
    await shot(p, "Cancel with reason", "Cancelling asks for a reason, which is shown to the other person. Reserved credits go straight back.");
    await p.getByRole("button", { name: "Keep it" }).click();
  });

  /* ---------- 7. AI, leaderboard, profile ---------- */
  await step("ai", async () => {
    await p.goto(APP + "/insights"); await p.waitForTimeout(3500);
    await shot(p, "AI insights", "AI Insights: live suggestions from the LinUCB engine, priced with the same Indian factors and tuned to her own logs. 'I'll try this' and 'Not for me' teach it.");
  });
  await step("leaderboard", async () => {
    await p.goto(APP + "/leaderboard"); await p.waitForTimeout(2200);
    await shot(p, "Leaderboard", "Circle leaderboard and weekly challenges; points are weighted by evidence.");
  });
  await step("profile", async () => {
    await p.goto(APP + "/profile"); await p.waitForTimeout(1500);
    await shot(p, "Profile", "Profile: avatar, language, state/UT (regional grid label), EV owner flag.");
    await p.mouse.wheel(0, 900); await shot(p, "Security", "Security: 'Sign out of all devices' ends every session (a password reset does the same).", { wait: 700 });
  });

  /* ---------- 8. Routing behaviour ---------- */
  await step("routing", async () => {
    await p.goto(APP + "/"); await p.waitForTimeout(1500);
    await shot(p, "Signed-in opens site", `Signed in and typing the address again: she goes straight to her dashboard (URL: ${new URL(p.url()).pathname}). The landing page stays available at /home.`);
    await p.goto(APP + "/login"); await p.waitForTimeout(1200);
    shots[shots.length - 1].caption += ` Opening /login while signed in also lands on ${new URL(p.url()).pathname}.`;
  });

  /* ---------- 9. Longer history: demo account ---------- */
  await step("demo charts", async () => {
    await m.goto(APP + "/dashboard"); await m.waitForTimeout(2500);
    await m.locator(".trend-card").scrollIntoViewIfNeeded(); await m.waitForTimeout(800);
    await m.getByRole("tab", { name: /12 months/ }).click().catch(() => {});
    await m.waitForTimeout(600);
    const bars = m.locator(".trend-plot .bar"); const c = await bars.count(); if (c) await bars.nth(c - 2).hover();
    await shot(m, "12-month chart by category", "With ~10 weeks of history (demo account): emissions per month stacked by category (transport, electricity, cooking gas, food, shopping); each legend chip toggles a category.", { device: "Meena's laptop (demo history)" });
  });

  /* ---------- 10. Admin ---------- */
  const ctxA = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
  const a = await ctxA.newPage();
  await step("admin", async () => {
    await login(a, "asha@test.dev", "Str0ng!Passw0rd");
    await a.goto(APP + "/admin"); await a.waitForTimeout(3000);
    await shot(a, "Admin analytics", "Admin (only verified emails listed on the server): usage analytics; demo accounts are excluded.", { device: "Admin laptop" });
    await a.getByText(/Time Bank risk signals/i).first().scrollIntoViewIfNeeded();
    await shot(a, "Risk desk", "Risk desk: flagged pairs and reasons, users with repeated flags, open disputes; suspend 1 day–90 days or until lifted; every action in the audit log.", { device: "Admin laptop" });
  });

  /* ---------- 11. Phone ---------- */
  const ph = await b.newContext({ ...devices["Pixel 7"], geolocation: { latitude: 28.6139, longitude: 77.209 }, permissions: ["geolocation"] });
  const q = await ph.newPage();
  await step("phone", async () => {
    await q.goto(APP + "/"); await q.waitForTimeout(2500);
    await shot(q, "Phone landing", "On a phone: the landing page.", { device: "Pixel 7" });
    await login(q, EMAIL, PW);
    await shot(q, "Phone dashboard", "Phone dashboard with the bottom bar (Home · Log · Scan · Time Bank · More).", { device: "Pixel 7", wait: 1500 });
    await q.goto(APP + "/calculator"); await q.waitForTimeout(2000);
    await shot(q, "Phone calculator", "Phone calculator: domain tabs and the swipeable 'Your usuals' row.", { device: "Pixel 7" });
    await q.locator(".trip-panel, [class*=trip]").first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(q, "Phone GPS trip", "Track a trip with GPS: Start when you set off, Stop when you arrive; the server recomputes distance and checks the speed fits the mode.", { device: "Pixel 7" });
    await q.goto(APP + "/marketplace?tab=help"); await q.waitForTimeout(2000);
    await shot(q, "Phone ask for help", "Phone: Ask for help.", { device: "Pixel 7" });
    await q.getByRole("button", { name: /More/ }).last().click().catch(() => {}); await q.waitForTimeout(800);
    await shot(q, "Phone more menu", "The 'More' sheet: AI Insights, Circles, Leaderboard, Profile, language, main site, sign out.", { device: "Pixel 7" });
  });

  /* ---------- 12. Sign out ---------- */
  await step("signout", async () => {
    await p.goto(APP + "/dashboard"); await p.waitForTimeout(1200);
    await p.locator(".nav-logout").click().catch(() => {}); await p.waitForTimeout(1500);
    await shot(p, "Signed out", `Signing out goes to the sign-in page (${new URL(p.url()).pathname}) and clears her personal data (tips, trips, profile) from the device.`);
    await p.goto(APP + "/login"); await p.waitForTimeout(1200);
    await shot(p, "Sign in", "Signing in again: email and password (10 tries per 15 minutes per account). 'Forgot password?' sends a 1-hour reset link.");
  });

  fs.writeFileSync(path.join(S, "walk/shots.json"), JSON.stringify({ email: EMAIL, shots, fails }, null, 2));
  console.log(`DONE ${shots.length} shots, ${fails.length} failed steps`); fails.forEach((f) => console.log("  -", f));
  await b.close(); await mongoose.disconnect();
})();
