// Board flow in a real browser: Asha (phone) asks for help, Ravi (laptop) takes it,
// the deadline passes, Asha gets "is the work done?", extends, then Ravi drops out
// with a reason and the request goes back on the board. Plus the dashboard quick actions.
const { chromium, devices } = require("playwright");
const path = require("path");
const mongoose = require(process.env.MONGOOSE_PATH || path.resolve(__dirname, "../Backend/node_modules/mongoose"));
const APP = process.env.APP_URL || "http://localhost:4173";
const MONGO = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live";
const PW = process.env.DEMO_PASSWORD || "Demo-Seed-2026!";
const ok = []; const check = (n, c, x = "") => { ok.push(!!c); console.log(c ? "✔" : "✘", n, x); };
const login = async (p, email) => {
  await p.goto(APP + "/login"); await p.fill('input[type="email"]', email); await p.fill('input[type="password"]', PW);
  await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
};
(async () => {
  await mongoose.connect(MONGO);
  const db = mongoose.connection.db;
  // clean slate for the demo pair
  const [asha, ravi] = await Promise.all(["asha.demo@carbonclock.in", "ravi.demo@carbonclock.in"].map((e) => db.collection("users").findOne({ email: e })));
  await db.collection("helprequests").deleteMany({ owner: { $in: [asha._id, ravi._id] } });
  await db.collection("transactions").updateMany({ status: { $in: ["REQUESTED", "ACCEPTED", "IN_PROGRESS", "EXECUTED"] }, $or: [{ receiver: asha._id }, { provider: asha._id }] }, { $set: { status: "CANCELLED", "escrow.state": "released" } });
  await db.collection("users").updateMany({ _id: { $in: [asha._id, ravi._id] } }, { $set: { heldCredits: 0, credits: 50 } });

  const b = await chromium.launch();
  const pa = await (await b.newContext(devices["Pixel 7"])).newPage();
  const pr = await (await b.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  const errs = []; for (const p of [pa, pr]) p.on("pageerror", (e) => errs.push(e.message));
  await login(pa, "asha.demo@carbonclock.in"); await login(pr, "ravi.demo@carbonclock.in");

  // dashboard quick actions (design board)
  await pa.waitForTimeout(1500);
  check("dashboard: 'What do you want to do today?' quick actions", (await pa.locator(".qa-btn").count()) === 4);
  await pa.locator(".qa-btn", { hasText: "Ask for help" }).click();
  await pa.waitForURL(/tab=help/);
  await pa.waitForSelector(".help-form", { timeout: 8000 }).catch(() => {});
  check("quick action opens the Ask-for-help tab", (await pa.locator(".help-form").count()) === 1);

  // Asha posts a need
  await pa.fill("#h-title", "Help carrying a cupboard upstairs");
  await pa.selectOption("#h-cat", "general_assistance");
  await pa.fill("#h-hours", "1");
  await pa.locator(".help-form button.btn--primary").click();
  await pa.waitForTimeout(1500);
  check("Asha's request appears under 'Your requests'", (await pa.getByText("Help carrying a cupboard upstairs").count()) >= 1);

  // Ravi sees it and takes it
  await pr.goto(APP + "/marketplace?tab=help"); await pr.waitForTimeout(2000);
  const tile = pr.locator(".help-tile", { hasText: "Help carrying a cupboard upstairs" });
  check("Ravi sees it with a deadline", (await tile.count()) === 1 && /due in/i.test(await tile.innerText()));
  await tile.getByRole("button", { name: "I can help" }).click();
  await pr.waitForURL(/tab=activity/, { timeout: 8000 }).catch(() => {});
  await pr.waitForTimeout(1500);
  const row = pr.locator(".txn-row", { hasText: "Help carrying a cupboard upstairs" }).first();
  check("it becomes an exchange in Ravi's 'My exchanges'", (await row.count()) === 1 && /ready to start/i.test(await row.innerText()));
  const held = (await db.collection("users").findOne({ _id: asha._id })).heldCredits;
  check("Asha's credits are reserved (escrow)", held === 10, `held=${held}`);

  // Deadline passes -> Asha is asked "is the work done?" and extends
  await db.collection("transactions").updateOne({ title: "Help carrying a cupboard upstairs", status: "ACCEPTED" }, { $set: { scheduledFor: new Date(Date.now() - 60000) } });
  await pa.goto(APP + "/marketplace?tab=activity"); await pa.waitForTimeout(2000);
  const box = pa.locator(".overdue-box");
  check("overdue: Asha sees 'is the work done?' with Done / Extend / Cancel", (await box.count()) === 1 && /done/i.test(await box.innerText()));
  await box.getByRole("button", { name: /\+1 day/ }).click(); await pa.waitForTimeout(1500);
  check("extend clears the prompt and shows the new due time", (await pa.locator(".overdue-box").count()) === 0 && (await pa.getByText(/Due .*extended 1×/i).count()) === 1);

  // Ravi drops out with a reason -> request reopens, reliability records it
  await pr.reload(); await pr.waitForTimeout(1500);
  const r2 = pr.locator(".txn-row", { hasText: "Help carrying a cupboard upstairs" }).first();
  await r2.locator("summary").click();
  await r2.getByRole("button", { name: "Cancel exchange" }).click();
  await pr.getByRole("button", { name: "Can't make it in time" }).click();
  await pr.locator(".modal-panel button.btn--danger").click(); await pr.waitForTimeout(1500);
  const ravDoc = await db.collection("users").findOne({ _id: ravi._id });
  check("drop-out recorded for reliability, no credit penalty", ravDoc.dropouts >= 1 && ravDoc.credits === 50, `dropouts=${ravDoc.dropouts} credits=${ravDoc.credits}`);
  await pa.goto(APP + "/marketplace?tab=help"); await pa.waitForTimeout(1500);
  check("Asha's request is back to 'Waiting for a helper' and her credits are free",
    /waiting for a helper/i.test(await pa.locator(".row", { hasText: "Help carrying a cupboard upstairs" }).innerText()) && (await db.collection("users").findOne({ _id: asha._id })).heldCredits === 0);
  check("phone: no sideways scroll on the help tab", (await pa.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  check("no page errors", errs.length === 0, errs.join(" | "));
  await b.close(); await mongoose.disconnect();
  console.log(`HELPFLOW ${ok.filter(Boolean).length}/${ok.length}`);
})().catch(async (e) => { console.error("FAILED", e.message); await mongoose.disconnect().catch(() => {}); process.exit(1); });
