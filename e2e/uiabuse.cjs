// UI ABUSE SUITE: what clumsy or curious users do in the browser - double
// clicks, Back after sign-out, a broken saved login, going offline, maximum-
// length names, unknown pages, script-like text - checked in real Chromium.
const path = require("path"), fs = require("fs");
const { chromium } = require("playwright");
const mongoose = require(path.resolve(__dirname, "../Backend/node_modules/mongoose"));
const APP = process.env.APP || "http://localhost:4173", API = process.env.API || "http://localhost:5000/api/v1";
const DB = process.env.DB_URI || "mongodb://127.0.0.1:27017/cc_live";
const rows = [];
const check = (id, req, c, ev = "") => { rows.push({ id, req, pass: !!c, ev: String(ev) }); console.log(c ? "✔" : "✘", id.padEnd(4), req, ev !== "" ? `— ${ev}` : ""); };
const j = async (method, p, body, tok) => { const r = await fetch(API + p, { method, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); let b = {}; try { b = await r.json(); } catch {} return { s: r.status, d: b.data, m: b.message }; };
const stamp = Date.now();

(async () => {
  await mongoose.connect(DB);
  const db = mongoose.connection.db;
  // Seeded demo users (same circle). Sign-ups from one network are capped at
  // 40 an hour, so this suite doesn't create accounts.
  const PW = process.env.DEMO_PASSWORD || "Demo-Seed-2026!";
  const mk = async (email) => {
    const l = await j("POST", "/auth/login", { email, password: PW });
    if (!l.d?.token) throw new Error(`login ${email}: ${l.s} ${l.m}`);
    return { email, tok: l.d.token, user: l.d.user, id: l.d.user.id };
  };
  const U = await mk("ravi.demo@carbonclock.in"), V = await mk("meena.demo@carbonclock.in");
  const vBefore = await db.collection("users").findOne({ _id: new mongoose.Types.ObjectId(V.id) }, { projection: { firstName: 1, lastName: 1 } });
  const offered = await j("POST", "/listings", { title: `Guitar basics ${stamp % 1000}`, category: "tutoring_in_person", estimatedHours: 1 }, V.tok);

  const b = await chromium.launch();
  const ctxFor = async (u, opts = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 860 }, reducedMotion: "reduce", ...opts });
    await ctx.addInitScript(([t, usr]) => { try { if (!sessionStorage.getItem("__seeded")) { localStorage.setItem("stbct_token", t); localStorage.setItem("stbct_user", JSON.stringify(usr)); sessionStorage.setItem("__seeded", "1"); } } catch {} }, [u.tok, u.user]);
    return ctx;
  };
  const errors = [];
  const watch = (p, who) => p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  const ctx = await ctxFor(U); const p = await ctx.newPage(); watch(p, "uma");
  const close = () => p.evaluate(() => document.querySelectorAll(".celebrate .btn").forEach((x) => x.click()));

  // U1 double-click Log
  await p.goto(APP + "/calculator"); await p.waitForTimeout(1500); await close();
  await p.getByRole("button", { name: /^Bus$/ }).first().click().catch(() => {});
  await p.fill("#t-km", "7.3");
  await p.locator("form.panel button.btn--primary.btn--full").first().dblclick(); await p.waitForTimeout(2500);
  const logged = await db.collection("carbonactivities").countDocuments({ user: new mongoose.Types.ObjectId(U.id), "inputs.distanceMetres": 7300, createdAt: { $gte: new Date(Date.now() - 60000) } });
  check("U1", "Double-clicking 'Log' saves one entry", logged === 1, `${logged} entries`);

  // U2 double-click Post service
  await p.goto(APP + "/marketplace?tab=post"); await p.waitForTimeout(1500);
  const title = `Chess coaching ${stamp % 1000}`;
  await p.fill("#l-title", title); await p.selectOption("#l-cat", "tutoring_in_person"); await p.fill("#l-hours", "1");
  await p.locator("form button.btn--primary").last().dblclick(); await p.waitForTimeout(2500);
  const posted = await db.collection("servicelistings").countDocuments({ title });
  check("U2", "Double-clicking 'Post service' creates one listing", posted === 1, `${posted} listings`);

  // U3 double-click Send request
  await p.goto(APP + "/marketplace"); await p.waitForTimeout(1800);
  const tile = p.locator("article.tile", { hasText: offered.d.title }).first();
  await tile.scrollIntoViewIfNeeded().catch(() => {});
  await tile.getByRole("button", { name: /Request/i }).click().catch(() => {}); await p.waitForTimeout(1000);
  const send = p.getByRole("button", { name: /Send request/ });
  const dialogShown = await send.count();
  if (dialogShown) { await send.dblclick(); await p.waitForTimeout(2500); }
  const reqs = await db.collection("transactions").countDocuments({ listing: new mongoose.Types.ObjectId(offered.d._id), receiver: new mongoose.Types.ObjectId(U.id), status: { $ne: "CANCELLED" } });
  check("U3", "Double-clicking 'Send request' sends one request", reqs === 1, `${reqs} requests${dialogShown ? "" : " (request dialog not found)"}`);

  // U4 XSS in listing title shown to a friend
  await j("POST", "/listings", { title: `<img src=x onerror="window.__xss=1">`, description: `<script>window.__xss=2</script>`, category: "tutoring_in_person", estimatedHours: 1 }, V.tok);
  await p.goto(APP + "/marketplace"); await p.waitForTimeout(1800);
  const xss = await p.evaluate(() => window.__xss);
  const shownAsText = await p.getByText('<img src=x onerror="window.__xss=1">').count();
  check("U4", "Script-like listing text is shown as text and never runs", xss === undefined && shownAsText >= 1, `ran: ${xss}, shown as text: ${shownAsText}`);

  // U5 offline then online
  await p.goto(APP + "/calculator"); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /^Bus$/ }).first().click().catch(() => {});
  await p.fill("#t-km", "4.4");
  await ctx.setOffline(true);
  await p.locator("form.panel button.btn--primary.btn--full").first().click(); await p.waitForTimeout(2500);
  const offlineMsg = await p.locator("[role=status], [role=alert], .toast, .offline-banner, .form-error, .alert").filter({ hasText: /offline|network|connection|internet|reach|try again|saved/i }).count();
  const stillThere = await p.locator("#t-km").count();
  await ctx.setOffline(false); await p.waitForTimeout(1500);
  await p.locator("form.panel button.btn--primary.btn--full").first().click(); await p.waitForTimeout(2500);
  const after = await db.collection("carbonactivities").countDocuments({ user: new mongoose.Types.ObjectId(U.id), "inputs.distanceMetres": 4400, createdAt: { $gte: new Date(Date.now() - 120000) } });
  check("U5", "Going offline mid-log shows a message, keeps the form, and logging works once back online", offlineMsg >= 1 && stillThere === 1 && after >= 1 && after <= 2, `message ${offlineMsg}, form kept ${stillThere}, saved ${after}`);

  // U6 sign out, then Back
  await p.goto(APP + "/dashboard"); await p.waitForTimeout(1500); await close();
  await p.locator(".nav-logout").click(); await p.waitForTimeout(1500);
  await p.goBack(); await p.waitForTimeout(1500);
  const leaked = await p.locator(".dash-hero, .dash-name").count();
  check("U6", "After signing out, Back doesn't show the dashboard", leaked === 0 && !/dashboard/.test(new URL(p.url()).pathname.replace("/login", "")), `url ${new URL(p.url()).pathname}, dashboard visible: ${leaked}`);
  const tokenLeft = await p.evaluate(() => localStorage.getItem("stbct_token"));
  check("U7", "Signing out clears the saved login from the browser", !tokenLeft, `${tokenLeft ? "token still stored" : "cleared"}`);

  // U8 broken / expired saved login
  const c2 = await b.newContext({ viewport: { width: 1366, height: 860 } });
  await c2.addInitScript(() => { localStorage.setItem("stbct_token", "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IngifQ.broken"); localStorage.setItem("stbct_user", "{not json"); });
  const p2 = await c2.newPage(); watch(p2, "broken");
  await p2.goto(APP + "/dashboard"); await p2.waitForTimeout(2500);
  const onLogin = /login|signin|^\/$/.test(new URL(p2.url()).pathname) || (await p2.locator("input[type=password]").count()) > 0;
  const blank = (await p2.evaluate(() => document.body.innerText.trim().length)) < 20;
  check("U8", "A broken saved login sends you to sign in (no blank page, no crash)", onLogin && !blank, `url ${new URL(p2.url()).pathname}, blank ${blank}`);
  await c2.close();

  // U9 unknown page
  const c3 = await ctxFor(V); const p3 = await c3.newPage(); watch(p3, "vikram");
  await p3.goto(APP + "/this-page-does-not-exist"); await p3.waitForTimeout(1800);
  const p3blank = (await p3.evaluate(() => document.body.innerText.trim().length)) < 20;
  check("U9", "An unknown address lands on a real page, not a blank one", !p3blank, new URL(p3.url()).pathname);

  // U10 maximum-length names don't break the layout
  const longFirst = "Venkatanarasimharajuvaripeta".padEnd(50, "a"), longLast = "Lakshminarayanaswamy".padEnd(50, "b");
  await db.collection("users").updateOne({ _id: new mongoose.Types.ObjectId(V.id) }, { $set: { firstName: longFirst, lastName: longLast } });
  const overflow = [];
  for (const w of [390, 1366]) {
    await p3.setViewportSize({ width: w, height: 860 });
    for (const u of ["dashboard", "profile", "circles", "leaderboard"]) {
      await p3.goto(APP + "/" + u); await p3.waitForTimeout(1500);
      await p3.evaluate(() => document.querySelectorAll(".celebrate .btn").forEach((x) => x.click()));
      const sx = await p3.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const topbar = await p3.evaluate(() => { const t = document.querySelector(".app-topbar"); if (!t) return 0; const r = t.getBoundingClientRect(); return [...t.querySelectorAll("*")].filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.right > r.right + 1 || q.left < r.left - 1); }).length; });
      if (sx > 1 || topbar) overflow.push(`${w}/${u}: page +${sx}px, topbar ${topbar}`);
    }
  }
  check("U10", "50-character first and last names never push anything off screen", overflow.length === 0, overflow.join("; ") || "none");

  // U11 rapid tab switching and many quick navigations
  await p3.setViewportSize({ width: 1366, height: 860 });
  for (let i = 0; i < 3; i++) for (const t of ["", "?tab=help", "?tab=post", "?tab=activity", "?tab=credits"]) { await p3.goto(APP + "/marketplace" + t); await p3.waitForTimeout(150); }
  await p3.waitForTimeout(1500);
  check("U11", "Fast tab-hopping leaves the page working", (await p3.locator(".tab-row .tab").count()) > 0);

  await db.collection("users").updateOne({ _id: vBefore._id }, { $set: { firstName: vBefore.firstName, lastName: vBefore.lastName } });
  check("U12", "No page crashed (no uncaught errors) during all of the above", errors.length === 0, errors.slice(0, 3).join(" | ") || "none");
  await b.close();
  const pass = rows.filter((r) => r.pass).length;
  fs.writeFileSync(path.resolve(process.cwd(), "uiabuse_result.json"), JSON.stringify(rows, null, 1));
  console.log(`UIABUSE ${pass}/${rows.length}`);
  await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
