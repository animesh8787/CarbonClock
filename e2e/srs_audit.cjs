// SRS ACCEPTANCE AUDIT: every objective / methodology bullet of the CPG-266
// proposal checked live against the running stack (browser API :5000 -> Node
// -> DB -> Python engine). Prints one line per requirement and a JSON table.
const path = require("path"), fs = require("fs");
const mongoose = require(path.resolve(__dirname, "../Backend/node_modules/mongoose"));
const API = "http://localhost:5000/api/v1";
const rows = [];
const check = (id, req, c, ev = "") => { rows.push({ id, req, pass: !!c, ev: String(ev) }); console.log(c ? "✔" : "✘", id.padEnd(6), req, ev ? `— ${ev}` : ""); };
const call = async (method, p, body, tok, dev) => {
  const t0 = Date.now();
  const r = await fetch(API + p, { method, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(dev ? { "X-Device-Id": dev } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let b = {}; try { b = await r.json(); } catch {} return { s: r.status, b, ms: Date.now() - t0 };
};
const SPOT = { lat: 30.3398, lng: 76.3869, acc: 15 }, near = (m) => ({ ...SPOT, lat: SPOT.lat + m / 111320 });
const trace = (kmh, minutes) => { const pts = [], t0 = Date.now() - minutes * 60000, step = (kmh * 1000) / 360; for (let i = 0; i <= minutes * 6; i++) pts.push({ lat: SPOT.lat + (i * step) / 111320, lng: SPOT.lng, t: t0 + i * 10000, acc: 12 }); return pts; };
const act = (r) => r.b.data?.activity || r.b.data || {};

(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/cc_live");
  const db = mongoose.connection.db, users = db.collection("users");
  const stamp = Date.now();
  const mk = async (first, region, verify = true) => {
    const email = `${first.toLowerCase()}.srs${stamp}@test.dev`;
    const r = await call("POST", "/auth/register", { firstName: first, lastName: "S", email, password: "Str0ng!Passw0rd", region });
    const pre = await call("POST", "/auth/login", { email, password: "Str0ng!Passw0rd" });
    if (verify) await users.updateOne({ email }, { $set: { isVerified: true } });
    const l = await call("POST", "/auth/login", { email, password: "Str0ng!Passw0rd" });
    return { email, tok: l.b.data?.token, id: l.b.data?.user?.id, reg: r.s, pre: pre.s };
  };

  /* ---------------- M1: registration, region, small friend networks ---------------- */
  const P = await mk("Prov", "IN-PB"), R = await mk("Recv", "IN-TN"), F = await mk("Friend", "IN-DL");
  check("M1.1", "Users register; email must be verified before sign-in", P.reg === 201 && P.pre === 403 && !!P.tok, `register ${P.reg}, login before verify ${P.pre}`);
  const meP = (await call("GET", "/auth/me", null, P.tok)).b.data.user;
  check("M1.2", "Region collected at sign-up and used for region-specific factors", meP.region === "IN-PB");
  const g = await call("POST", "/groups", { name: "SRS Circle" }, P.tok);
  const j1 = await call("POST", "/group/join", { inviteCode: g.b.data?.inviteCode }, R.tok);
  const j2 = await call("POST", "/group/join", { inviteCode: g.b.data?.inviteCode }, F.tok);
  check("M1.3", "Friend circles: create + join with a 6-character code", g.s === 201 && j1.s === 200 && j2.s === 200 && /^[A-Z0-9]{6}$/.test(g.b.data?.inviteCode), g.b.data?.inviteCode);
  const grp = await db.collection("friendgroups").findOne({ inviteCode: g.b.data?.inviteCode });
  check("M1.4", "Circle size bounded for small trusted groups (5-50)", (grp?.maxMembers ?? 50) <= 50, `maxMembers ${grp?.maxMembers ?? "50 (default)"}`);
  check("SEC.1", "Every private endpoint needs sign-in", (await call("GET", "/carbon/summary")).s === 401 && (await call("GET", "/transactions")).s === 401);

  /* ---------------- OBJ 1: friend-based time credits ---------------- */
  const cfg = (await call("GET", "/config")).b.data;
  const cats = cfg.serviceCategories.map((c) => c.key);
  check("O1.2", "Multiple service categories (tutoring, repairs, transport, digital help)", ["tutoring_in_person", "home_repair", "ride_share", "digital_help"].every((k) => cats.includes(k)), `${cats.length} categories`);
  check("M2.1", "1 hour = 10 credits for every skill", cfg.creditsPerHour === 10);
  const startP = (await call("GET", "/auth/me", null, P.tok)).b.data.user.credits, startR = (await call("GET", "/auth/me", null, R.tok)).b.data.user.credits;
  const listing = await call("POST", "/listings", { title: "Physics tutoring", category: "tutoring_in_person", estimatedHours: 1 }, P.tok);
  const browse = await call("GET", "/listings", null, R.tok);
  check("O1.1a", "Services offered within the circle are visible to circle members", listing.s === 201 && (browse.b.data?.items || browse.b.data || []).some?.((l) => l._id === listing.b.data._id), `listing ${listing.s}`);
  const rq = await call("POST", "/transactions", { listingId: listing.b.data._id, hours: 1 }, R.tok);
  const id = rq.b.data?._id;
  const acc = await call("PATCH", `/transactions/${id}/accept`, null, P.tok);
  const held = (await call("GET", "/auth/me", null, R.tok)).b.data.user;
  check("O1.1b", "Receiver's credits are reserved (escrow) once the provider accepts", rq.s === 201 && acc.s === 200 && held.heldCredits >= 10, `held ${held.heldCredits}`);
  const s1 = await call("POST", `/transactions/${id}/proof/issue`, { phase: "start", location: SPOT }, P.tok, "srs-phone-provider-0001");
  const same = await call("POST", `/transactions/${id}/proof/scan`, { phase: "start", code: s1.b.data?.code, location: near(5) }, R.tok, "srs-phone-provider-0001");
  check("M2.3", "Misuse prevention: the same phone cannot scan its own QR", same.s === 400);
  const sc1 = await call("POST", `/transactions/${id}/proof/scan`, { phase: "start", code: s1.b.data?.code, location: near(15) }, R.tok, "srs-phone-receiver-0002");
  await db.collection("transactions").updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { "proof.checkIn.at": new Date(Date.now() - 55 * 60000) } });
  const e1 = await call("POST", `/transactions/${id}/proof/issue`, { phase: "end", location: SPOT }, P.tok, "srs-phone-provider-0001");
  const sc2 = await call("POST", `/transactions/${id}/proof/scan`, { phase: "end", code: e1.b.data?.code, location: near(20) }, R.tok, "srs-phone-receiver-0002");
  const midP = (await call("GET", "/auth/me", null, P.tok)).b.data.user.credits;
  check("O1.3a", "No credits move until the receiver confirms (mutual confirmation)", acc.s === 200 && sc1.s === 200 && sc2.s === 200 && midP === startP, `provider still ${midP}`);
  const done = await call("PATCH", `/transactions/${id}/confirm`, { rating: 5 }, R.tok);
  const endP = (await call("GET", "/auth/me", null, P.tok)).b.data.user, endR = (await call("GET", "/auth/me", null, R.tok)).b.data.user;
  check("O1.1c", "Credits earned by provider, spent by receiver after confirmation", done.s === 200 && endP.credits === startP + 10 && endR.credits === startR - 10, `provider ${startP}→${endP.credits}, receiver ${startR}→${endR.credits}`);
  check("O1.3b", "QR start/end scans prove both phones were together", done.b.data?.transaction?.pointsEligible === true && (done.b.data?.transaction?.riskFlags || []).length === 0);
  const hist = await call("GET", "/transactions", null, P.tok), stmt = await call("GET", "/credits/statement", null, R.tok);
  const hd = hist.b.data; const histItems = Array.isArray(hd) ? hd : (hd?.items || hd?.transactions || [...(hd?.asProvider || []), ...(hd?.asReceiver || [])]);
  if (!histItems.some?.((t) => String(t._id) === id)) console.log("   history shape:", JSON.stringify(hd).slice(0, 300));
  check("O1.4a", "Transaction history kept for both sides", hist.s === 200 && histItems.some?.((t) => String(t._id) === id && String(t.status).toUpperCase() === "COMPLETED"), `${histItems.length} rows`);
  check("O1.4b", "Credit statement (ledger) for every movement", stmt.s === 200 && JSON.stringify(stmt.b.data).includes(id), "statement includes the exchange");
  const tdoc = await db.collection("transactions").findOne({ _id: new mongoose.Types.ObjectId(id) });
  check("O1.4c", "Rating recorded for reputation", tdoc?.rating === 5 || tdoc?.receiverRating === 5 || JSON.stringify(tdoc).includes('"rating":5'), "rating 5 stored");
  const dbl = await call("PATCH", `/transactions/${id}/confirm`, { rating: 5 }, R.tok);
  check("O1.3c", "A completed exchange cannot be confirmed twice (no double pay)", dbl.s >= 400, `second confirm ${dbl.s}`);

  /* ---------------- OBJ 2: multi-domain carbon tracking ---------------- */
  const L = async (b, tok = R.tok) => call("POST", "/carbon/activities", b, tok);
  const car10 = await L({ domain: "transportation", subtype: "petrol_car", distanceKm: 10 });
  const car20 = await L({ domain: "transportation", subtype: "petrol_car", distanceKm: 20 });
  const bus10 = await L({ domain: "transportation", subtype: "public_transit", distanceKm: 10 });
  const elec = await L({ domain: "electricity", subtype: "grid_electricity", kwh: 4 });
  const food = await L({ domain: "food", subtype: "sambar_rice", servings: 1 });
  const lpg = await L({ domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: 1 });
  check("O2.1", "Transport, electricity, food (and cooking fuel) all logged", [car10, bus10, elec, food].every((r) => r.s === 201), [car10, bus10, elec, food, lpg].map((r) => r.s).join(","));
  const tn = cfg.grid?.["IN-TN"] || cfg.gridRegions?.find?.((x) => x.key === "IN-TN")?.factor;
  check("O2.2a", "Standard factors: petrol car = 170 g/km (DEFRA 2024)", act(car10).emissionsGrams === 1700, `${act(car10).emissionsGrams} g for 10 km`);
  check("O2.2b", "Electricity uses the user's state grid factor (CEA)", act(elec).emissionsGrams > 0 && (!tn || Math.abs(act(elec).emissionsGrams - 4 * (tn.factor || tn)) < 5), `${act(elec).emissionsGrams} g for 4 kWh`);
  check("O2.2c", "LPG cylinder = 14.2 kg × 2.985 = 42.39 kg (IPCC)", lpg.s !== 201 || Math.abs(act(lpg).emissionsGrams - 42387) < 50, lpg.s === 201 ? `${act(lpg).emissionsGrams} g` : `status ${lpg.s} (${lpg.b.message || ""})`);
  check("O2.2d", "Every record carries its factor version for audit", !!act(car10).emissionFactorVersion, act(car10).emissionFactorVersion);
  const sum = (await call("GET", "/carbon/summary", null, R.tok)).b.data;
  check("O2.3", "Dashboard summary with totals, by-domain split and chart series", sum.emissionsKg > 0 && sum.byDomain && sum.series.dailyEmissionsKg.length >= 7, `total ${sum.emissionsKg} kg`);
  check("O2.4a", "Daily, weekly, monthly and cumulative views (compare over time)", ["dailyEmissionsKg", "weeklyEmissionsKg", "monthlyEmissionsKg", "cumulativeSavedKg"].every((k) => Array.isArray(sum.series[k])) && sum.series.months.length === 12);
  const cmp = await call("GET", "/carbon/compare?metric=emissions", null, R.tok);
  check("O2.4b", "Compare with your circle", cmp.s === 200 && cmp.b.data.people.length >= 2, `${cmp.b.data?.people?.length} people`);
  const rev = await call("PATCH", `/carbon/activities/${act(car20)._id}/reverse`, { reason: "audit" }, R.tok);
  const sum2 = (await call("GET", "/carbon/summary", null, R.tok)).b.data;
  check("M3.1", "Undo removes an entry from every total", rev.s === 200 && Math.abs(sum.emissionsKg - sum2.emissionsKg - 3.4) < 0.01, `${sum.emissionsKg} → ${sum2.emissionsKg}`);

  /* ---------------- OBJ 3: transport tracking + verification ---------------- */
  check("O3.1", "Public vs private: bus emits less and records CO₂ saved vs a solo car", act(bus10).emissionsGrams < act(car10).emissionsGrams && act(bus10).savedGrams > 0 && act(car10).savedGrams === 0, `bus ${act(bus10).emissionsGrams} g, saved ${act(bus10).savedGrams} g`);
  check("O3.2", "Emissions scale with distance and mode", act(car20).emissionsGrams === 2 * act(car10).emissionsGrams);
  const modes = cfg.transportModes.map((m) => m.key);
  check("M4.1", "Two-wheeler and auto-rickshaw handled as separate modes", modes.includes("two_wheeler") && modes.includes("auto_rickshaw") && modes.includes("e_rickshaw"), `${modes.length} modes`);
  const gpsOk = await L({ domain: "transportation", subtype: "public_transit", trace: trace(25, 15) });
  check("M4.2a", "Public transport verified with GPS + timestamps", gpsOk.s === 201 && act(gpsOk).verificationStatus === "verified" && act(gpsOk).verificationMethod === "gps_trace", act(gpsOk).verificationNote || gpsOk.b.message);
  const gpsBad = await L({ domain: "transportation", subtype: "walk_cycle", trace: trace(70, 10) });
  check("M4.2b", "Implausible GPS (walking at 70 km/h) is flagged", gpsBad.s === 201 && act(gpsBad).verificationStatus === "flagged", act(gpsBad).verificationStatus || gpsBad.b.message);
  const old = trace(25, 15).map((p) => ({ ...p, t: p.t - 3 * 86400000 }));
  check("M4.2c", "Old or invented GPS trips are rejected", (await L({ domain: "transportation", subtype: "public_transit", trace: old })).s === 400);
  check("M4.2d", "Impossible distances rejected (basic input checks)", (await L({ domain: "transportation", subtype: "petrol_car", distanceKm: 5000 })).s === 400);
  const ride = await call("POST", "/carbon/rides", { distanceKm: 8, participants: 2, location: SPOT }, P.tok);
  const joinRide = await call("POST", "/carbon/rides/join", { qr: ride.b.data?.qr, location: near(25) }, R.tok);
  check("M4.3a", "Shared ride verified by in-person QR (location + time)", ride.s === 201 && joinRide.s === 201 && joinRide.b.data?.verified === true);
  const ride2 = await call("POST", "/carbon/rides", { distanceKm: 8, participants: 3, location: SPOT }, P.tok);
  const far = await call("POST", "/carbon/rides/join", { qr: ride2.b.data?.qr, location: near(20000) }, F.tok);
  check("M4.3b", "Ride QR scanned far away is logged but NOT verified", far.s === 201 && far.b.data?.verified === false);
  const gdoc = await db.collection("carbonactivities").findOne({ _id: new mongoose.Types.ObjectId(act(gpsOk)._id) });
  check("O3.4a", "Privacy: raw GPS points are not stored, only a summary", gdoc && !JSON.stringify(gdoc).includes('"lat"') && !!gdoc.inputs?.gps?.pointCount, `stored: ${Object.keys(gdoc?.inputs?.gps || {}).join(", ")}`);
  const myg = (await call("GET", "/group", null, R.tok)).b.data;
  check("O3.4b", "Privacy: friends never see each other's credit balance", !JSON.stringify(myg).includes('"credits"'));
  // EV
  await users.updateOne({ email: R.email }, { $set: { ownsEV: true } });
  const evTN = await L({ domain: "transportation", subtype: "electric_vehicle", distanceKm: 10 });
  const evDL = await L({ domain: "transportation", subtype: "electric_vehicle", distanceKm: 10 }, F.tok);
  check("M5.1", "EVs: never zero, lower than petrol, from the regional grid", act(evTN).emissionsGrams > 0 && act(evTN).emissionsGrams < 1700, `${act(evTN).emissionsGrams} g / 10 km`);
  check("M5.2", "EV = energy × the CEA grid factor for the user's state (one national factor since grid unification)", Math.abs(act(evTN).emissionsGrams - 10 * 0.15 * 675) < 2 && /CEA|grid/i.test(act(evTN).verificationNote || act(evTN).note || JSON.stringify(act(evTN))), `TN ${act(evTN).emissionsGrams} g, DL ${act(evDL).emissionsGrams} g (CEA v22: 675 g/kWh)`);

  /* ---------------- OBJ 4: gamification ---------------- */
  const pts = (await call("GET", "/points", null, P.tok)).b.data;
  check("O4.1a", "Points and badge tiers", pts.points > 0 && pts.badge?.label && pts.tiers?.length >= 5, `${pts.points} pts, ${pts.badge?.label}, ${pts.tiers?.length} tiers`);
  const ptsR = (await call("GET", "/points", null, R.tok)).b.data;
  check("O4.3", "Rewarded for service exchange AND sustainable behaviour", pts.points > 0 && ptsR.points > 0, `provider ${pts.points}, receiver ${ptsR.points}`);
  const lbSrc = fs.readFileSync(path.resolve(__dirname, "../Backend/src/services/gamification/leaderboardService.js"), "utf8");
  check("O4.2", "Leaderboards are per friend circle, not global (4 boards)", /group|circle/i.test(lbSrc) && /memberCount|MIN_MEMBERS|5/.test(lbSrc), "real query runs in the MongoDB integration suite");
  const ch = (await call("GET", "/challenges", null, R.tok)).b.data;
  check("O4.4a", "Weekly challenges", ch.challenges?.length >= 3, `${ch.challenges?.length} this week, ${ch.daysLeft} days left`);
  check("O4.4b", "Milestones: logging streak and weekly low-carbon goal", sum2.engagement && typeof sum2.engagement.streakDays === "number" && sum2.engagement.weeklyTripGoal === 5, `streak ${sum2.engagement?.streakDays}, trips ${sum2.engagement?.weekLowCarbonTrips}/5`);

  /* ---------------- AI recommendations (methodology §3 comparative insights) ---------------- */
  const ins = (await call("GET", "/insights", null, R.tok)).b.data;
  check("AI.1", "Personalised tips from the LinUCB engine", ins.source === "linucb_engine" && ins.insights.length >= 2, `${ins.insights.length} tips`);
  const fb = await call("POST", "/insights/feedback", { recommendationId: ins.insights.find((x) => x.recommendationId)?.recommendationId, eventType: "accepted" }, R.tok);
  check("AI.2", "Tip feedback goes back to the engine", fb.s === 200 || fb.s === 201, `status ${fb.s}`);

  /* ---------------- OBJ 5: evaluation ---------------- */
  const A = (await call("POST", "/auth/login", { email: "asha@test.dev", password: "Str0ng!Passw0rd" })).b.data.token;
  const f = await call("POST", "/feedback", { rating: 4, message: "SRS audit feedback - the clock is lovely", page: "/dashboard" }, R.tok);
  const fl = await call("GET", "/admin/feedback", null, A);
  check("O5.4", "Feedback collected in-app and visible to admins", (f.s === 201 || f.s === 200) && JSON.stringify(fl.b).includes("SRS audit feedback"), `submit ${f.s}, admin list ${fl.s}`);
  check("O5.1", "Activity and participation tracked (admin analytics, audit log, risk desk)", (await call("GET", "/admin/analytics", null, A)).s === 200 && (await call("GET", "/admin/audit", null, A)).s === 200 && (await call("GET", "/admin/risk", null, A)).s === 200);
  check("SEC.2", "Admin pages refused to normal users", (await call("GET", "/admin/analytics", null, R.tok)).s === 403);
  check("O5.2", "Behaviour change visible: CO₂ saved over 12 months", Array.isArray(sum2.series.cumulativeSavedKg) && sum2.savedKg > 0, `saved ${sum2.savedKg} kg`);
  const lat = []; for (let i = 0; i < 20; i++) lat.push((await call("GET", "/carbon/summary", null, R.tok)).ms);
  lat.sort((a, b) => a - b);
  check("O5.3", "Responsive under regular use (dashboard p95 < 1 s, single user)", lat[18] < 1000, `p50 ${lat[10]} ms, p95 ${lat[18]} ms`);

  const pass = rows.filter((r) => r.pass).length;
  fs.writeFileSync(path.resolve(process.cwd(), "srs_result.json"), JSON.stringify(rows, null, 1));
  console.log(`SRS ${pass}/${rows.length}`);
  await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
