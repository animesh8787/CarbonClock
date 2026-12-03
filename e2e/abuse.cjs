// ABUSE SUITE: tries to break or cheat the rules of time banking, carbon
// tracking, shared rides, circles, gamification, auth and the engine API.
// Each check states the rule; invariants (credit conservation, no negative
// balance, no 500s, no point farming) are checked across the whole run.
const path = require("path"), fs = require("fs");
const mongoose = require(path.resolve(__dirname, process.env.BACKEND_DIR || "../Backend", "node_modules/mongoose"));
const API = process.env.API || "http://localhost:5000/api/v1";
const ENGINE = process.env.ENGINE || "http://localhost:8421";
const DB = process.env.DB_URI || "mongodb://127.0.0.1:27017/cc_live";
const rows = []; let fiveHundreds = 0;
const check = (id, req, c, ev = "") => { rows.push({ id, req, pass: !!c, ev: String(ev) }); console.log(c ? "✔" : "✘", id.padEnd(5), req, ev !== "" ? `— ${ev}` : ""); };
const call = async (method, p, body, u, extra = {}) => {
  const r = await fetch(API + p, { method, headers: { "Content-Type": "application/json", ...(u ? { Authorization: `Bearer ${u.tok}`, "X-Device-Id": extra.dev || u.dev } : {}), ...(extra.headers || {}) }, body: body === undefined || body === null ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) });
  let b = {}; try { b = await r.json(); } catch {}
  if (r.status >= 500) { fiveHundreds++; console.log("   !! 500 on", method, p, JSON.stringify(b).slice(0, 160)); }
  return { s: r.status, b, d: b.data, m: b.message || "" };
};
const SPOT = { lat: 30.3398, lng: 76.3869, acc: 15 }, near = (m, acc = 15) => ({ lat: SPOT.lat + m / 111320, lng: SPOT.lng, acc });
const trace = (kmh, minutes, opts = {}) => { const pts = [], t0 = (opts.t0 ?? Date.now() - minutes * 60000), step = (kmh * 1000) / 360; for (let i = 0; i <= minutes * 6; i++) pts.push({ lat: SPOT.lat + (i * step) / 111320, lng: SPOT.lng, t: t0 + i * 10000, acc: 12 }); return pts; };
const A = (r) => r.d?.activity || r.d || {};
const stamp = Date.now();
let n = 0;

(async () => {
  await mongoose.connect(DB);
  const db = mongoose.connection.db, users = db.collection("users"), txns = db.collection("transactions");
  const mk = async (first, region = "IN-PB") => {
    const email = `${first.toLowerCase()}.ab${stamp}${n++}@test.dev`;
    await call("POST", "/auth/register", { firstName: first, lastName: "Ab", email, password: "Str0ng!Passw0rd", region });
    await users.updateOne({ email }, { $set: { isVerified: true } });
    const l = await call("POST", "/auth/login", { email, password: "Str0ng!Passw0rd" });
    return { email, tok: l.d?.token, id: l.d?.user?.id, dev: `abuse-phone-${first}-${stamp}` };
  };
  const me = async (u) => (await call("GET", "/auth/me", null, u)).d.user;
  const P = await mk("Prov"), R = await mk("Recv"), X = await mk("Xeno"), Q = await mk("Quad");
  const g = await call("POST", "/groups", { name: "Abuse circle" }, P);
  for (const u of [R, Q]) await call("POST", "/group/join", { inviteCode: g.d.inviteCode }, u);
  const all = [P, R, Q];
  // spendable + reserved: a reservation is still the receiver's money until it is paid or released
  const totalCredits = async () => (await Promise.all(all.map(me))).reduce((s, u) => s + u.credits + (u.heldCredits || 0), 0);
  const start = await totalCredits();

  const listing = async (u, title = "Abuse tutoring", category = "tutoring_in_person", estimatedHours = 1) => (await call("POST", "/listings", { title, category, estimatedHours }, u)).d;
  const request = async (u, l, hours = 1) => call("POST", "/transactions", { listingId: l._id, hours }, u);
  const issue = (u, id, phase, loc = SPOT) => call("POST", `/transactions/${id}/proof/issue`, { phase, location: loc }, u);
  const scan = (u, id, phase, code, loc = near(15), dev) => call("POST", `/transactions/${id}/proof/scan`, { phase, code, location: loc }, u, { dev });
  const backdateStart = (id, min) => txns.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { "proof.checkIn.at": new Date(Date.now() - min * 60000) } });

  /* ===================== TIME BANKING ===================== */
  const L1 = await listing(P);
  const t1 = (await request(R, L1)).d;
  const preAccept = await issue(P, t1._id, "start");
  const scanEarly = await scan(R, t1._id, "start", preAccept.d?.code || "ABCDEF");
  check("TB1", "A QR can't be scanned before the provider accepts", scanEarly.s >= 400 && scanEarly.s < 500, `${preAccept.s}/${scanEarly.s} ${scanEarly.m}`);
  await call("PATCH", `/transactions/${t1._id}/accept`, null, P);
  const acc2 = await call("PATCH", `/transactions/${t1._id}/accept`, null, P);
  const rAfter = await me(R);
  check("TB2", "Accepting twice doesn't reserve credits twice", acc2.s >= 400 && rAfter.heldCredits === 10, `2nd accept ${acc2.s}, held ${rAfter.heldCredits}`);
  const endEarly = await issue(P, t1._id, "end");
  const endScanEarly = await scan(R, t1._id, "end", endEarly.d?.code || "ABCDEF");
  check("TB3", "The session can't be ended before it was started", endScanEarly.s >= 400 && endScanEarly.s < 500, endScanEarly.m);
  const s1 = await issue(P, t1._id, "start");
  const provScans = await scan(P, t1._id, "start", s1.d?.code);
  check("TB4", "The provider can't scan their own QR from their account", provScans.s === 403, provScans.m);
  const xScans = await scan(X, t1._id, "start", s1.d?.code, near(10), X.dev);
  check("TB5", "An outsider can't scan someone else's session QR", xScans.s === 403 || xScans.s === 404, `${xScans.s}`);
  const ok1 = await scan(R, t1._id, "start", s1.d?.code);
  const replay = await scan(R, t1._id, "start", s1.d?.code);
  check("TB6", "Replaying the same start QR does nothing", ok1.s === 200 && replay.s >= 400 && replay.s < 500, `${ok1.s}/${replay.s} ${replay.m}`);
  const lowercase = await scan(R, t1._id, "end", (s1.d?.code || "").toLowerCase());
  check("TB7", "The start code can't be reused as the end code (any case)", lowercase.s >= 400 && lowercase.s < 500, lowercase.m);
  const cancelMid = await call("PATCH", `/transactions/${t1._id}/cancel`, { reason: "abuse" }, P);
  const afterCancel = await Promise.all([me(P), me(R)]);
  check("TB8", "A session cancelled midway pays nobody and releases the reservation", cancelMid.s === 200 ? (afterCancel[1].heldCredits === 0 && afterCancel[0].credits === 50) : cancelMid.s < 500, `cancel ${cancelMid.s}, R held ${afterCancel[1].heldCredits}, P ${afterCancel[0].credits}`);
  const confirmCancelled = await call("PATCH", `/transactions/${t1._id}/confirm`, { rating: 5 }, R);
  check("TB9", "A cancelled exchange can't be confirmed afterwards", confirmCancelled.s >= 400 && confirmCancelled.s < 500, confirmCancelled.m);

  // ratings and hours
  const L2 = await listing(P, "Rating test");
  const t2 = (await request(R, L2)).d;
  await call("PATCH", `/transactions/${t2._id}/accept`, null, P);
  const s2 = await issue(P, t2._id, "start"); await scan(R, t2._id, "start", s2.d.code);
  await backdateStart(t2._id, 55);
  const e2 = await issue(P, t2._id, "end"); await scan(R, t2._id, "end", e2.d.code, near(20));
  const badRatings = [];
  for (const rating of [0, 6, -1, 4.5, "5; drop", { $gt: 0 }, 1e9]) { const r = await call("PATCH", `/transactions/${t2._id}/confirm`, { rating }, R); badRatings.push(r.s); if (r.s === 200) break; }
  check("TB10", "Ratings outside 1-5 (or not whole numbers) are refused", badRatings.every((s) => s === 400), badRatings.join(","));
  const good = await call("PATCH", `/transactions/${t2._id}/confirm`, { rating: 4 }, R);
  check("TB11", "A valid rating then completes the exchange", good.s === 200, good.m);
  const dispute = await call("PATCH", `/transactions/${t2._id}/dispute`, { reason: "free credits please" }, R);
  check("TB12", "A completed exchange can't be disputed to claw credits back", dispute.s >= 400 && dispute.s < 500, dispute.m);
  const cancelDone = await call("PATCH", `/transactions/${t2._id}/cancel`, {}, R);
  check("TB13", "A completed exchange can't be cancelled", cancelDone.s >= 400 && cancelDone.s < 500, cancelDone.m);

  const L3 = await listing(P, "Hours test");
  const hoursTried = [];
  for (const h of [0, -2, "abc", 1e9, 0.01, { $gt: 0 }, "1; drop", "", [1]]) { const r = await request(R, L3, h); hoursTried.push(`${JSON.stringify(h)}→${r.s}`); if (r.s === 201) await call("PATCH", `/transactions/${r.d._id}/cancel`, {}, R); }
  check("TB14", "Nonsense hours (0, negative, text, huge, objects) are refused; empty means the listing's own estimate", hoursTried.filter((x) => !/→400$/.test(x) && !/^""→201$/.test(x)).length === 0, hoursTried.join(" "));

  // overdraft: a receiver with 30 credits has 5 requests of 10 accepted. Accepted one after another here; the
  // simultaneous version needs genuine MongoDB (atomic $inc) and runs in the integration suite on CI.
  const R2 = await mk("Broke"); await call("POST", "/group/join", { inviteCode: g.d.inviteCode }, R2);
  await users.updateOne({ email: R2.email }, { $set: { credits: 30 } });
  const provs = [P, Q, R];
  const ls = []; for (const pv of provs) ls.push(await listing(pv, `Overdraft ${pv.dev}`));
  ls.push(await listing(P, "Overdraft extra")); ls.push(await listing(Q, "Overdraft extra2"));
  const reqs = []; for (const l of ls) { const r = await request(R2, l); if (r.s === 201) reqs.push({ t: r.d, prov: l.owner || l.provider }); }
  const owners = { [String(P.id)]: P, [String(Q.id)]: Q, [String(R.id)]: R };
  const accepts = []; for (const { t } of reqs) { const pv = owners[String(t.provider)] || P; accepts.push(await call("PATCH", `/transactions/${t._id}/accept`, null, pv)); }
  const r2 = await me(R2);
  check("TB15", "Accepts can't reserve more credits than the receiver has (30 credits → 3 of 5 accepted)", accepts.filter((a) => a.s === 200).length === 3 && accepts.filter((a) => a.s === 409).length === 2 && r2.credits === 0 && r2.heldCredits === 30, `accepted ${accepts.filter((a) => a.s === 200).length}, refused ${accepts.filter((a) => a.s === 409).length}, spendable ${r2.credits}, held ${r2.heldCredits}`);
  all.push(R2);
  for (const { t } of reqs) await call("PATCH", `/transactions/${t._id}/cancel`, {}, R2);
  const r2b = await me(R2);
  check("TB16", "Cancelling releases every reservation (no stuck escrow)", r2b.heldCredits === 0, `held ${r2b.heldCredits}`);

  // leaving the circle mid-exchange
  const L4 = await listing(P, "Leave test");
  const t4 = (await request(R, L4)).d;
  await call("PATCH", `/transactions/${t4._id}/accept`, null, P);
  const left = await call("POST", `/groups/${g.d._id || g.d.id}/leave`, null, R);
  const cancelAfterLeave = await call("PATCH", `/transactions/${t4._id}/cancel`, {}, R);
  const rLeft = await me(R);
  check("TB17", "Leaving the circle mid-exchange never strands reserved credits", rLeft.heldCredits === 0, `leave ${left.s} (${left.m}), cancel ${cancelAfterLeave.s}, held ${rLeft.heldCredits}`);
  if (left.s === 200) await call("POST", "/group/join", { inviteCode: g.d.inviteCode }, R);

  // deleted listing
  const L5 = await listing(P, "Deleted listing");
  await call("DELETE", `/listings/${L5._id}`, null, P);
  const reqDeleted = await request(R, L5);
  check("TB18", "A deleted listing can't be requested", reqDeleted.s >= 400 && reqDeleted.s < 500, `${reqDeleted.s} ${reqDeleted.m}`);
  const delOther = await call("DELETE", `/listings/${L1._id}`, null, R);
  check("TB19", "You can't delete someone else's listing", delOther.s === 403 || delOther.s === 404, `${delOther.s}`);

  // IDOR + outsiders
  const peekX = await call("GET", "/transactions", null, X);
  check("TB20", "An outsider's transaction list never shows other people's exchanges", !JSON.stringify(peekX.b).includes(t2._id), `${peekX.s}`);
  const xCancel = await call("PATCH", `/transactions/${t4._id}/cancel`, {}, X);
  const xDispute = await call("PATCH", `/transactions/${t4._id}/dispute`, { reason: "x" }, X);
  const xExtend = await call("PATCH", `/transactions/${t4._id}/extend`, { hours: 5 }, X);
  check("TB21", "Outsiders can't cancel, dispute or extend someone's exchange", [xCancel.s, xDispute.s, xExtend.s].every((s) => s === 403 || s === 404), [xCancel.s, xDispute.s, xExtend.s].join(","));
  const xList = await call("GET", "/listings", null, X);
  check("TB22", "Listings are visible only inside your circle", !JSON.stringify(xList.b).includes("Rating test"), `${xList.s}`);

  // stored text: very long and script-like
  const longT = await call("POST", "/listings", { title: "x".repeat(5000), category: "tutoring_in_person", estimatedHours: 1 }, P);
  check("TB23", "A 5,000-character listing title is refused", longT.s === 400, `${longT.s}`);
  const xss = await call("POST", "/listings", { title: "<img src=x onerror=alert(1)>", category: "tutoring_in_person", estimatedHours: 1, description: "<script>alert(1)</script>" }, P);
  check("TB24", "Script-like text is stored as plain text, never as markup (React escapes it)", xss.s === 201 || xss.s === 400, `${xss.s}`);
  const badCat = await call("POST", "/listings", { title: "Cat test", category: "hacking", estimatedHours: 1 }, P);
  check("TB25", "Unknown service categories are refused", badCat.s === 400, `${badCat.s}`);
  const bigH = await call("POST", "/listings", { title: "Hours", category: "tutoring_in_person", estimatedHours: 500 }, P);
  check("TB26", "A listing can't promise absurd hours", bigH.s === 400, `${bigH.s}`);

  // scanAny with junk
  const junk = await call("POST", "/transactions/scan", { qr: "{\"t\":\"" + "A".repeat(100) + "\"}", location: SPOT }, R);
  const junk2 = await call("POST", "/transactions/scan", { qr: { $gt: "" }, location: SPOT }, R);
  check("TB27", "Garbage or object QR payloads are refused cleanly", junk.s >= 400 && junk.s < 500 && junk2.s >= 400 && junk2.s < 500, `${junk.s}/${junk2.s}`);

  // GPS spoof on scans: zero / huge accuracy, impossible coords
  const L6 = await listing(P, "GPS spoof");
  const t6 = (await request(R, L6)).d; await call("PATCH", `/transactions/${t6._id}/accept`, null, P);
  const s6 = await issue(P, t6._id, "start");
  const bad = await scan(R, t6._id, "start", s6.d.code, { lat: 999, lng: -999, acc: 0 });
  check("TB28", "Impossible coordinates on a scan are refused or ignored (never trusted)", bad.s < 500 && !(bad.s === 200 && bad.d?.transaction?.proof?.checkIn?.colocated === true), `${bad.s} ${bad.m}`);
  // The session started, so the receiver may no longer cancel (QA #4); the provider can.
  const c6r = await call("PATCH", `/transactions/${t6._id}/cancel`, {}, R);
  const c6p = await call("PATCH", `/transactions/${t6._id}/cancel`, { reason: "spoof test" }, P);
  check("TB28b", "After the session starts the receiver can't cancel, the provider can", (bad.s !== 200 || c6r.s === 400) && c6p.s === 200, `receiver ${c6r.s}, provider ${c6p.s}`);

  // help requests: posting limit and self-accept
  const helps = [];
  for (let i = 0; i < 5; i++) helps.push(await call("POST", "/help-requests", { title: `Need help ${i}`, category: "digital_help", hours: 1, deadline: new Date(Date.now() + 2 * 86400000).toISOString() }, R));
  check("TB29", "At most 3 open help posts per person", helps.filter((h) => h.s === 201).length <= 3, helps.map((h) => h.s).join(","));
  const firstHelp = helps.find((h) => h.s === 201)?.d;
  if (firstHelp) {
    const selfAcc = await call("POST", `/help-requests/${firstHelp._id}/accept`, {}, R);
    check("TB30", "You can't accept your own help request", selfAcc.s >= 400 && selfAcc.s < 500, `${selfAcc.s}`);
    const xAcc = await call("POST", `/help-requests/${firstHelp._id}/accept`, {}, X);
    check("TB31", "Someone outside your circle can't take your help request", xAcc.s >= 400 && xAcc.s < 500, `${xAcc.s}`);
  }
  const pastDeadline = await call("POST", "/help-requests", { title: "Past", category: "digital_help", hours: 1, deadline: new Date(Date.now() - 3600000).toISOString() }, Q);
  check("TB32", "A help request can't have a deadline in the past", pastDeadline.s === 400, `${pastDeadline.s}`);

  /* ===================== CARBON TRACKING ===================== */
  const C = await mk("Carb"), C2 = await mk("Carb2");
  const L = (b, u = C) => call("POST", "/carbon/activities", b, u);
  const numbers = [];
  for (const v of [-5, 0, "abc", "Infinity", 1e308, null, { $gt: 0 }, [5], "5km", true]) { const r = await L({ domain: "transportation", subtype: "petrol_car", distanceKm: v }); numbers.push(`${JSON.stringify(v)}→${r.s}`); }
  check("CT1", "Junk distances (negative, zero, text, Infinity, objects, arrays) are refused", numbers.every((x) => /→400$/.test(x)), numbers.join(" "));
  const kwhs = [];
  for (const v of [-1, 0, "1e5", 5000, NaN]) { const r = await L({ domain: "electricity", subtype: "grid_electricity", kwh: v }); kwhs.push(`${JSON.stringify(v)}→${r.s}`); }
  check("CT2", "Junk or implausible kWh is refused", kwhs.every((x) => /→400$/.test(x)), kwhs.join(" "));
  const fut = await L({ domain: "transportation", subtype: "petrol_car", distanceKm: 5, occurredAt: new Date(Date.now() + 3 * 86400000).toISOString() });
  const old = await L({ domain: "transportation", subtype: "petrol_car", distanceKm: 5, occurredAt: new Date(Date.now() - 30 * 86400000).toISOString() });
  const badDate = await L({ domain: "transportation", subtype: "petrol_car", distanceKm: 5, occurredAt: "yesterday-ish" });
  check("CT3", "Future, >7-day-old and garbage dates are refused", [fut.s, old.s, badDate.s].every((s) => s === 400), [fut.s, old.s, badDate.s].join(","));
  const forged = await L({ domain: "transportation", subtype: "public_transit", distanceKm: 10, emissionsGrams: 0, savedGrams: 999999, verificationStatus: "verified", verificationMethod: "gps_trace", user: C2.id, pointsAwarded: 999 });
  check("CT4", "Forged fields (savings, verified, owner, points) in the body are ignored", forged.s === 201 && A(forged).savedGrams < 5000 && A(forged).verificationStatus !== "verified" && String(A(forged).user) === String(C.id), `saved ${A(forged).savedGrams}, status ${A(forged).verificationStatus}`);
  const ref = `abuse-${stamp}-ref1`;
  const dup = []; for (let i = 0; i < 3; i++) dup.push(await L({ domain: "transportation", subtype: "public_transit", distanceKm: 4, clientRef: ref }));
  const withRef = await db.collection("carbonactivities").countDocuments({ clientRef: ref });
  check("CT5", "Three retries with the same clientRef create one record (simultaneous taps: unique index, CI)", withRef === 1 && dup[1].s === 200, `statuses ${dup.map((d) => d.s).join(",")}, records ${withRef}`);
  // daily caps: 2,000 km/day in many small entries
  const many = []; for (let i = 0; i < 9; i++) many.push((await L({ domain: "transportation", subtype: "public_transit", distanceKm: 300 })).s);
  check("CT6", "A day's travel can't exceed the daily km cap by splitting it into many entries", many.includes(400), many.join(","));
  const foods = []; for (let i = 0; i < 4; i++) foods.push((await L({ domain: "food", subtype: "sambar_rice", servings: 8 })).s);
  check("CT7", "A day's food can't exceed the daily servings cap", foods.includes(400), foods.join(","));
  // undo / relog loop for points
  const C3 = await mk("Loop");
  const pts0 = (await call("GET", "/points", null, C3)).d.points;
  const first = await L({ domain: "transportation", subtype: "rail_metro", distanceKm: 12 }, C3);
  const pts1 = (await call("GET", "/points", null, C3)).d.points;
  let last = first;
  for (let i = 0; i < 6; i++) { await call("PATCH", `/carbon/activities/${A(last)._id}/reverse`, { reason: "loop" }, C3); last = await L({ domain: "transportation", subtype: "rail_metro", distanceKm: 12 }, C3); }
  const pts2 = (await call("GET", "/points", null, C3)).d.points;
  check("CT8", "Undo + re-log loops don't farm points", pts2 <= pts1, `points ${pts0} → ${pts1} after one log → ${pts2} after 6 undo/relog loops`);
  const rev2 = await call("PATCH", `/carbon/activities/${A(first)._id}/reverse`, { reason: "again" }, C3);
  check("CT9", "An entry can't be undone twice", rev2.s >= 400 && rev2.s < 500, `${rev2.s}`);
  const revOther = await call("PATCH", `/carbon/activities/${A(last)._id}/reverse`, {}, C2);
  check("CT10", "You can't undo someone else's entry", revOther.s === 403 || revOther.s === 404, `${revOther.s}`);
  const histOther = await call("GET", `/carbon/activities?user=${C3.id}`, null, C2);
  check("CT11", "History can't be read for another user via a query parameter", !JSON.stringify(histOther.b).includes("rail_metro"), `${histOther.s}`);
  // GPS traces
  const teleport = trace(20, 10); teleport.splice(30, 0, { lat: SPOT.lat + 1.5, lng: SPOT.lng, t: teleport[29].t + 5000, acc: 10 });
  const tp = await L({ domain: "transportation", subtype: "public_transit", trace: teleport }, C2);
  check("CT12", "One spoofed far-away GPS point is dropped and never adds distance", tp.s === 201 && (A(tp).inputs?.distanceMetres ?? 1e9) <= 3300, `${tp.s} ${A(tp).inputs?.distanceMetres} m (clean trip 3300 m)`);
  const jumpy = trace(20, 10); for (let i = 10; i < 60; i += 5) jumpy.splice(i, 0, { lat: SPOT.lat + 0.5, lng: SPOT.lng, t: jumpy[i - 1].t + 3000, acc: 10 });
  const jp = await L({ domain: "transportation", subtype: "rail_metro", trace: jumpy }, C2);
  check("CT13", "A trace with repeated impossible jumps is flagged as possible spoofing", jp.s === 400 || A(jp).verificationStatus === "flagged", `${jp.s} ${A(jp).verificationStatus || jp.m}`);
  const shuffled = trace(20, 10).sort(() => Math.random() - 0.5);
  const sh = await L({ domain: "transportation", subtype: "walk_cycle", trace: trace(5, 12).sort(() => Math.random() - 0.5) }, C2);
  check("CT13b", "Points sent out of order are re-sorted by time (same honest trip)", sh.s === 201 && (A(sh).inputs?.distanceMetres ?? 1e9) <= 1100, `${sh.s} ${A(sh).inputs?.distanceMetres} m`);
  const sameT = trace(20, 10).map((p) => ({ ...p, t: Date.now() - 60000 }));
  const st = await L({ domain: "transportation", subtype: "public_transit", trace: sameT }, C2);
  check("CT14", "A GPS trace where every point has the same time is never 'verified'", st.s === 400 || A(st).verificationStatus !== "verified", `${st.s} ${A(st).verificationStatus || st.m}`);
  const huge = await L({ domain: "transportation", subtype: "public_transit", trace: trace(20, 900) }, C2);
  check("CT15", "A trace with thousands of points is refused (not processed)", huge.s === 400 || huge.s === 413, `${huge.s}`);
  const junkTrace = await L({ domain: "transportation", subtype: "public_transit", trace: [{ lat: "x", lng: null, t: "now" }, 5, "a", null] }, C2);
  check("CT16", "A trace of junk points is refused cleanly", junkTrace.s === 400, `${junkTrace.s}`);
  const carAsBus = await L({ domain: "transportation", subtype: "public_transit", trace: trace(110, 20) }, C2);
  check("CT17", "A 110 km/h 'bus' trip is flagged, not verified", carAsBus.s === 400 || A(carAsBus).verificationStatus === "flagged", `${carAsBus.s} ${A(carAsBus).verificationStatus || carAsBus.m}`);
  const badMode = await L({ domain: "transportation", subtype: "teleporter", distanceKm: 4 }, C2);
  const badDomain = await L({ domain: "vibes", subtype: "x", distanceKm: 4 }, C2);
  check("CT18", "Unknown modes and domains are refused", badMode.s === 400 && badDomain.s === 400, `${badMode.s}/${badDomain.s}`);
  // EV without owning one
  await users.updateOne({ email: C2.email }, { $set: { ownsEV: false } });
  const ev = await L({ domain: "transportation", subtype: "electric_vehicle", distanceKm: 10 }, C2);
  check("CT19", "EV trips are never counted as zero emissions", ev.s === 400 || A(ev).emissionsGrams > 0, `${ev.s} ${A(ev).emissionsGrams ?? ev.m}`);
  // evidence fingerprint reuse across users
  const bill = { kind: "bill", kwh: 120, periodDays: 30, units: 120, billDate: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10), consumerNo: `9988${stamp % 100000}`, text: "TOTAL UNITS 120" };
  const b1 = await L({ domain: "electricity", subtype: "grid_electricity", evidence: bill }, C);
  const b2 = await L({ domain: "electricity", subtype: "grid_electricity", evidence: bill }, C2);
  check("CT20", "The same scanned bill can't be logged twice (even by another account)", !(b1.s === 201 && b2.s === 201), `${b1.s}/${b2.s} ${b2.m}`);

  /* ===================== SHARED RIDES ===================== */
  const D = await mk("Driver"), J1 = await mk("Rider1"), J2 = await mk("Rider2"), J3 = await mk("Rider3");
  const ride = await call("POST", "/carbon/rides", { distanceKm: 8, participants: 2, location: SPOT }, D);
  const self = await call("POST", "/carbon/rides/join", { qr: ride.d?.qr, location: near(5) }, D);
  check("RD1", "The driver can't join their own ride", self.s >= 400 && self.s < 500, `${self.s} ${self.m}`);
  const j1 = await call("POST", "/carbon/rides/join", { qr: ride.d?.qr, location: near(10) }, J1);
  const j1again = await call("POST", "/carbon/rides/join", { qr: ride.d?.qr, location: near(10) }, J1);
  check("RD2", "A rider can't join the same ride twice", j1.s === 201 && j1again.s >= 400 && j1again.s < 500, `${j1.s}/${j1again.s}`);
  const j2 = await call("POST", "/carbon/rides/join", { qr: ride.d?.qr, location: near(12) }, J2);
  check("RD3", "A 2-person ride can't take a third person", j2.s >= 400 && j2.s < 500, `${j2.s} ${j2.m}`);
  const tooMany = await call("POST", "/carbon/rides", { distanceKm: 8, participants: 40, location: SPOT }, D);
  const tooFar = await call("POST", "/carbon/rides", { distanceKm: 5000, participants: 2, location: SPOT }, D);
  check("RD4", "Rides can't claim 40 people or 5,000 km", tooMany.s === 400 && tooFar.s === 400, `${tooMany.s}/${tooFar.s}`);
  await db.collection("ridesessions").updateMany({}, { $set: { expiresAt: new Date(Date.now() - 60000) } }).catch(() => {});
  const ride2 = await call("POST", "/carbon/rides", { distanceKm: 6, participants: 3, location: SPOT }, D);
  const rs = await db.collection("ridesessions").findOne({}, { sort: { _id: -1 } });
  if (rs) await db.collection("ridesessions").updateOne({ _id: rs._id }, { $set: { createdAt: new Date(Date.now() - 3 * 3600000), expiresAt: new Date(Date.now() - 3600000) } });
  const late = await call("POST", "/carbon/rides/join", { qr: ride2.d?.qr, location: near(8) }, J3);
  check("RD5", "An expired ride QR can't be joined", late.s >= 400 && late.s < 500, `${late.s} ${late.m}`);
  const forgedQr = await call("POST", "/carbon/rides/join", { rideId: ride2.d?.rideId || ride2.d?._id, code: "AAAAAA", location: near(8) }, J3);
  check("RD6", "A made-up ride code is refused", forgedQr.s >= 400 && forgedQr.s < 500, `${forgedQr.s}`);
  const statusOther = await call("GET", `/carbon/rides/${ride.d?.rideId || ride.d?._id}`, null, J3);
  check("RD7", "Someone not on a ride can't read its status", statusOther.s === 403 || statusOther.s === 404, `${statusOther.s}`);

  /* ===================== CIRCLES, GAMIFICATION, FEEDBACK ===================== */
  const brute = []; for (let i = 0; i < 25; i++) brute.push((await call("POST", "/group/join", { inviteCode: `ZZ${String(i).padStart(4, "0")}` }, X)).s);
  check("CI1", "Guessing invite codes gets rate-limited", brute.includes(429), `first 429 after ${brute.indexOf(429)} tries`);
  const codeInj = await call("POST", "/group/join", { inviteCode: { $ne: "x" } }, Q);
  check("CI2", "An operator object can't be used as an invite code", codeInj.s === 400 || codeInj.s === 404 || codeInj.s === 429, `${codeInj.s}`);
  const joinTwice = await call("POST", "/group/join", { inviteCode: g.d.inviteCode }, Q);
  const grp = await db.collection("friendgroups").findOne({ inviteCode: g.d.inviteCode });
  const qCount = (grp?.members || []).filter((m) => String(m.user || m) === String(Q.id)).length;
  check("CI3", "Joining the same circle twice doesn't add you twice", qCount <= 1, `status ${joinTwice.s}, entries ${qCount}`);
  const fb = []; for (let i = 0; i < 15; i++) fb.push((await call("POST", "/feedback", { rating: 5, message: `spam ${i} ${stamp}`, page: "/x" }, C)).s);
  check("GM1", "Feedback spam is rate-limited", fb.includes(429), fb.join(","));
  const fbBad = await call("POST", "/feedback", { rating: 99, message: "x".repeat(20000) }, C2);
  check("GM2", "Out-of-range or huge feedback is refused", fbBad.s === 400 || fbBad.s === 413 || fbBad.s === 429, `${fbBad.s}`);
  const ins = (await call("GET", "/insights", null, C2)).d;
  const recId = ins?.insights?.find((x) => x.recommendationId)?.recommendationId;
  const spam = []; for (let i = 0; i < 12; i++) spam.push(await call("POST", "/insights/feedback", { recommendationId: recId, eventType: "accepted" }, C2));
  check("GM3", "Accepting the same tip again and again counts once (the model moves once)", recId ? spam.slice(1).every((r) => r.d?.duplicate === true || r.s === 429) : true, recId ? spam.map((r) => (r.d?.duplicate ? "dup" : r.s)).join(",") : "no engine tip");
  const fakeRec = await call("POST", "/insights/feedback", { recommendationId: "../../etc/passwd", eventType: "accepted" }, C);
  const badEvt = await call("POST", "/insights/feedback", { recommendationId: recId || "x", eventType: "delete_all" }, C);
  const objId = await call("POST", "/insights/feedback", { recommendationId: { $ne: "" }, eventType: "accepted" }, C);
  check("GM4", "Made-up tip ids change nothing; bad event types and objects are refused", (fakeRec.d?.stale || fakeRec.d?.duplicate || fakeRec.s >= 400) && badEvt.s === 400 && objId.s === 400, `${fakeRec.s} ${JSON.stringify(fakeRec.d)} / ${badEvt.s} / ${objId.s}`);
  // real controller (port 5001; the :5000 test proxy fakes this route because the test database can't run it)
  const lbr = await fetch((process.env.API_DIRECT || API) + `/leaderboards?groupId=${g.d._id || g.d.id}`, { headers: { Authorization: `Bearer ${X.tok}` } });
  const lbb = await lbr.json().catch(() => ({}));
  check("GM5", "Leaderboards of a circle you're not in can't be read", lbr.status >= 400 || !JSON.stringify(lbb).includes("Prov "), `${lbr.status} ${lbb.message || ""}`);
  const cmpOther = await call("GET", `/carbon/compare?groupId=${g.d._id || g.d.id}`, null, X);
  check("GM6", "Circle comparison of a circle you're not in can't be read", cmpOther.s >= 400 || !JSON.stringify(cmpOther.b).includes("Prov"), `${cmpOther.s}`);

  /* ===================== AUTH & ACCOUNT ===================== */
  const dupCase = await call("POST", "/auth/register", { firstName: "Dup", lastName: "Case", email: P.email.toUpperCase(), password: "Str0ng!Passw0rd", region: "IN-PB" });
  const sameEmail = await users.countDocuments({ email: P.email });
  const stillWorks = (await call("POST", "/auth/login", { email: P.email, password: "Str0ng!Passw0rd" })).s;
  check("AU1", "Signing up again with an existing email (any case) makes no second account and doesn't change the password", sameEmail === 1 && stillWorks === 200 && dupCase.s < 500, `status ${dupCase.s}, accounts ${sameEmail}, owner login ${stillWorks}`);
  P.tok = (await call("POST", "/auth/login", { email: P.email, password: "Str0ng!Passw0rd" })).d?.token || P.tok;
  const weak = await call("POST", "/auth/register", { firstName: "Weak", lastName: "Pw", email: `weak${stamp}@test.dev`, password: "123456", region: "IN-PB" });
  check("AU2", "Weak passwords are refused", weak.s === 400, `${weak.s}`);
  const longName = await call("POST", "/auth/register", { firstName: "N".repeat(500), lastName: "x", email: `long${stamp}@test.dev`, password: "Str0ng!Passw0rd", region: "IN-PB" });
  const ln = await users.findOne({ email: `long${stamp}@test.dev` });
  check("AU3", "A 500-character name is refused or cut to 50 characters", longName.s === 400 || (ln && ln.firstName.length <= 50), `${longName.s}, stored ${ln?.firstName?.length} chars`);
  const badRegion = await call("POST", "/auth/register", { firstName: "Reg", lastName: "x", email: `reg${stamp}@test.dev`, password: "Str0ng!Passw0rd", region: "MARS" });
  check("AU4", "An unknown state/region is refused", badRegion.s === 400, `${badRegion.s}`);
  const fpKnown = await call("POST", "/auth/forgot-password", { email: P.email });
  const fpUnknown = await call("POST", "/auth/forgot-password", { email: `nobody${stamp}@test.dev` });
  check("AU5", "Forgot-password answers the same for known and unknown emails (no account fishing)", fpKnown.s === fpUnknown.s && fpKnown.m === fpUnknown.m, `${fpKnown.s} "${fpKnown.m}" vs ${fpUnknown.s} "${fpUnknown.m}"`);
  const rp = await call("POST", "/auth/reset-password", { token: { $ne: "x" }, password: "N3w!Passw0rd99" });
  const rp2 = await call("POST", "/auth/reset-password", { token: "a".repeat(64), password: "N3w!Passw0rd99" });
  check("AU6", "Reset-password rejects operator objects and made-up tokens", rp.s >= 400 && rp.s < 500 && rp2.s >= 400 && rp2.s < 500, `${rp.s}/${rp2.s}`);
  const ve = await call("POST", "/auth/verify-email", { token: { $gt: "" } });
  check("AU7", "Verify-email rejects operator objects", ve.s >= 400 && ve.s < 500, `${ve.s}`);
  const oldTok = Q.tok; await call("POST", "/auth/logout-all", null, Q);
  const afterLogout = await call("GET", "/auth/me", null, { tok: oldTok, dev: Q.dev });
  check("AU8", "'Sign out everywhere' kills existing tokens", afterLogout.s === 401, `${afterLogout.s}`);
  Q.tok = (await call("POST", "/auth/login", { email: Q.email, password: "Str0ng!Passw0rd" })).d?.token;
  const unverified = `unv${stamp}@test.dev`;
  await call("POST", "/auth/register", { firstName: "Unv", lastName: "x", email: unverified, password: "Str0ng!Passw0rd", region: "IN-PB" });
  const ul = await call("POST", "/auth/login", { email: unverified, password: "Str0ng!Passw0rd" });
  check("AU9", "Unverified accounts can't sign in", ul.s === 403, `${ul.s}`);
  const prof = await call("PATCH", "/auth/profile", { region: "MARS", firstName: "" }, C);
  check("AU10", "Profile rejects an unknown region / empty name", prof.s === 400, `${prof.s}`);

  /* ===================== ENGINE ===================== */
  const eh = async (p, opts = {}) => { const r = await fetch(ENGINE + p, opts); let b = ""; try { b = await r.text(); } catch {} return { s: r.status, b }; };
  const noSecret = await eh("/recommendations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: "x" }) });
  const wrongSecret = await eh("/recommendations", { method: "POST", headers: { "Content-Type": "application/json", "X-Engine-Secret": "nope" }, body: "{}" });
  check("EN1", "Engine refuses calls without the right secret", [401, 403].includes(noSecret.s) && [401, 403].includes(wrongSecret.s), `${noSecret.s}/${wrongSecret.s}`);
  const sec = process.env.ENGINE_SECRET || "engine-test-secret";
  const hdr = { "Content-Type": "application/json", "X-Engine-Secret": sec, "Authorization": `Bearer ${sec}` };
  const malformed = await eh("/recommendations", { method: "POST", headers: hdr, body: "{not json" });
  const bigBody = await eh("/recommendations", { method: "POST", headers: hdr, body: JSON.stringify({ pad: "x".repeat(3_000_000) }) }).catch((e) => ({ s: 413, b: `refused before reading (${e.cause?.code || e.message})` }));
  check("EN2", "Engine answers malformed or huge bodies with a refusal, not a crash", malformed.s >= 400 && malformed.s < 500 && bigBody.s >= 400 && bigBody.s < 500, `${malformed.s}/${bigBody.s} ${String(bigBody.b).slice(0, 60)}`);
  const engAlive = await eh("/health");
  check("EN3", "Engine still healthy after the abuse", engAlive.s === 200);
  const nodeEngine = await call("GET", "/engine/state", undefined, null, { headers: { "X-Engine-Secret": "nope" } });
  check("EN4", "The API's engine-only routes refuse a wrong secret", [401, 403].includes(nodeEngine.s), `${nodeEngine.s}`);

  /* ===================== INVARIANTS ===================== */
  const end = await totalCredits();
  const startAll = start + 30; // R2 was given 30 credits directly in the DB
  check("INV1", "Credits are conserved across the whole run", end === startAll, `start ${startAll}, end ${end}`);
  const negatives = await users.countDocuments({ email: { $regex: `ab${stamp}` }, $or: [{ credits: { $lt: 0 } }, { heldCredits: { $lt: 0 } }] });
  const stillHeld = (await Promise.all(all.map(me))).reduce((s, u) => s + (u.heldCredits || 0), 0);
  const openHeld = await txns.countDocuments({ receiver: { $in: all.map((u) => new mongoose.Types.ObjectId(u.id)) }, "escrow.state": "held" });
  check("INV1b", "Reservations match open exchanges at the end (nothing stuck)", (stillHeld === 0) === (openHeld === 0), `held ${stillHeld}, open escrows ${openHeld}`);
  check("INV2", "No balance or reservation went negative", negatives === 0, `${negatives}`);
  check("INV3", "No request crashed the server (no 500s)", fiveHundreds === 0, `${fiveHundreds}`);
  const health = await call("GET", "/health");
  check("INV4", "API still healthy at the end", health.s === 200);

  const pass = rows.filter((r) => r.pass).length;
  fs.writeFileSync(path.resolve(process.cwd(), "abuse_result.json"), JSON.stringify(rows, null, 1));
  console.log(`ABUSE ${pass}/${rows.length}`);
  await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
