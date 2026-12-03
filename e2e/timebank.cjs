// TIME BANK: 3 real users (Asha, Ravi, Meena) in one circle, on three phones.
// Fairness (same work = same credits/points, whoever you are), fraud attempts,
// races, and credit conservation (no credits are ever created or destroyed).
const path = require("path");
const mongoose = require(require("path").resolve(__dirname, "../Backend/node_modules/mongoose"));
const API = "http://localhost:5000/api/v1";
const ok = []; const check = (n, c, x = "") => { ok.push(c); console.log(c ? "✔" : "✘", n, x === "" ? "" : `— ${x}`); };
const call = async (method, p, body, u) => {
  const r = await fetch(API + p, { method, headers: { "Content-Type": "application/json", ...(u ? { Authorization: `Bearer ${u.tok}`, "X-Device-Id": u.phone } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let b = {}; try { b = await r.json(); } catch {} return { s: r.status, b, m: b.message || "" };
};
const SPOT = { lat: 30.3561, lng: 76.3647, acc: 12 }, near = (m) => ({ ...SPOT, lat: SPOT.lat + m / 111320, acc: 14 });
(async () => {
  await mongoose.connect((process.env.MONGO_URI || "mongodb://127.0.0.1:27017/cc_live"));
  const db = mongoose.connection.db;
  const mk = async (first, i) => {
    const email = `${first.toLowerCase()}.tb${Date.now()}@test.dev`;
    await call("POST", "/auth/register", { firstName: first, lastName: "TB", email, password: "Str0ng!Passw0rd", region: "IN-PB" });
    await db.collection("users").updateOne({ email }, { $set: { isVerified: true } });
    const phone = `phone-${first.toLowerCase()}-000000000${i}`;
    const l = await fetch(API + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "X-Device-Id": phone }, body: JSON.stringify({ email, password: "Str0ng!Passw0rd" }) }).then((r) => r.json());
    return { name: first, email, tok: l.data.token, id: l.data.user.id, phone };
  };
  const [A, R, M] = [await mk("Asha", 1), await mk("Ravi", 2), await mk("Meena", 3)];
  const bal = async (u) => (await call("GET", "/auth/me", null, u)).b.data.user;
  const totalCredits = async () => { let t = 0; for (const u of [A, R, M]) { const x = await bal(u); t += x.credits + (x.heldCredits || 0); } return t; };
  check("3 users start with the same 50 welcome credits", (await Promise.all([A, R, M].map(bal))).every((u) => u.credits === 50));
  const START = await totalCredits();

  // circle
  const g = await call("POST", "/groups", { name: "Block C" }, A);
  for (const u of [R, M]) await call("POST", "/group/join", { inviteCode: g.b.data.inviteCode }, u);
  const grp = (await call("GET", "/groups", null, M)).b.data.find((x) => x.isActive);
  check("all three in the same active circle", grp && grp.memberCount === 3, `${grp?.name} ${grp?.memberCount}`);

  const post = async (u, title, category = "tutoring_in_person", h = 1) => { const r = await call("POST", "/listings", { title, category, estimatedHours: h }, u); if (r.s !== 201) throw new Error(`listing ${title}: ${r.s} ${r.m}`); return r.b.data; };
  const LA = await post(A, "Maths tutoring"), LR = await post(R, "Cycle repair", "home_repair"), LM = await post(M, "Cooking lesson", "general_assistance");
  const seen = (await call("GET", "/listings", null, M)).b.data.map((l) => l.title);
  check("each member sees the others' listings, not their own", seen.includes("Maths tutoring") && seen.includes("Cycle repair") && !seen.includes("Cooking lesson"));

  // full verified exchange helper (two phones, 15-40 m apart, aged session)
  const exchange = async (prov, recv, listing, { hours = 1, minutes = 45, recvLoc = near(25), recvPhone } = {}) => {
    const rq = await call("POST", "/transactions", { listingId: listing._id, hours }, recv);
    if (rq.s !== 201) return { stage: "request", ...rq };
    const id = rq.b.data._id;
    const ac = await call("PATCH", `/transactions/${id}/accept`, null, prov);
    if (ac.s !== 200) return { stage: "accept", ...ac, id };
    const s = await call("POST", `/transactions/${id}/proof/issue`, { phase: "start", location: SPOT }, prov);
    const r1 = await call("POST", `/transactions/${id}/proof/scan`, { phase: "start", code: s.b.data.code, location: recvLoc }, recvPhone ? { ...recv, phone: recvPhone } : recv);
    if (r1.s !== 200) return { stage: "scan-start", ...r1, id };
    await db.collection("transactions").updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { "proof.checkIn.at": new Date(Date.now() - minutes * 60000) } });
    const e = await call("POST", `/transactions/${id}/proof/issue`, { phase: "end", location: SPOT }, prov);
    const r2 = await call("POST", `/transactions/${id}/proof/scan`, { phase: "end", code: e.b.data.code, location: recvLoc }, recvPhone ? { ...recv, phone: recvPhone } : recv);
    const c = await call("PATCH", `/transactions/${id}/confirm`, { rating: 5 }, recv);
    return { stage: "done", ...c, id, t: c.b.data?.transaction };
  };

  // FAIRNESS: identical work by different people gets identical credits and points
  const before = await Promise.all([A, R].map(bal));
  const x1 = await exchange(A, R, LA);   // Asha teaches Ravi 1 h
  const x2 = await exchange(R, M, LR);   // Ravi repairs for Meena 1 h
  const after = await Promise.all([A, R].map(bal));
  check("Asha→Ravi and Ravi→Meena both complete, verified", x1.t?.status === "COMPLETED" && x2.t?.status === "COMPLETED", `${x1.m} | ${x2.m}`);
  check("same 1 h of work = same 10 credits, regardless of who", x1.t.credits === 10 && x2.t.credits === 10);
  check("same verified work = same points eligibility for both providers", x1.t.pointsEligible === true && x2.t.pointsEligible === true);
  check("Asha +10 credits; Ravi net 0 (earned 10, paid 10)", after[0].credits - before[0].credits === 10 && after[1].credits === before[1].credits, `${after[0].credits} / ${after[1].credits}`);

  // FRAUD 1: mirror swap (Ravi immediately gives Asha the same hour back) -> no points
  const LR2 = await post(R, "Proof-reading", "tutoring_in_person");
  const swap = await exchange(R, A, LR2);
  check("mirror swap A→R then R→A within 72 h: credits move, NO points", swap.t?.status === "COMPLETED" && swap.t.pointsEligible === false && /circle/.test(swap.t.pointsNote || ""), swap.t?.pointsNote);

  // FRAUD 2: ring A→R→M→A
  const LM2 = await post(M, "Yoga session", "general_assistance");
  const ring = await exchange(M, A, LM2);
  check("ring Asha→Ravi→Meena→Asha within 72 h: no points on the closing leg", ring.t?.pointsEligible === false, ring.t?.pointsNote);

  // FRAUD 3: one phone pretending to be both people
  const LA3 = await post(A, "Physics doubt clearing");
  const solo = await exchange(A, M, LA3, { recvPhone: A.phone });
  check("receiver scanning with the provider's own phone is refused", solo.stage === "scan-start" && solo.s === 400, solo.m);
  if (solo.id) await call("PATCH", `/transactions/${solo.id}/cancel`, {}, M);

  // FRAUD 4: copied GPS
  const LA4 = await post(A, "Chemistry notes");
  const copy = await exchange(A, M, LA4, { recvLoc: { ...SPOT } });
  check("identical GPS on both phones: completes, but no points + flagged", copy.t?.pointsEligible === false && (copy.t.riskFlags || []).includes("copied_location"));

  // FRAUD 5: 2-minute "session"
  const LM3 = await post(M, "Recipe tips", "general_assistance");
  const quick = await exchange(M, R, LM3, { minutes: 2 });
  check("2-minute session: no points (too short)", quick.t?.pointsEligible === false && (quick.t.riskFlags || []).includes("too_short"));

  // FRAUD 6: credit theft attempts
  const LR3 = await post(R, "Laptop setup", "digital_help");
  const own = await call("POST", "/transactions", { listingId: LA._id, hours: 1 }, A);
  check("you can't request your own listing", own.s >= 400 && own.s < 500, own.m);
  const huge = await call("POST", "/transactions", { listingId: LR3._id, hours: 50 }, M);
  check("can't request more hours than allowed / affordable", huge.s === 400, huge.m);
  const neg = await call("POST", "/transactions", { listingId: LR3._id, hours: -2 }, M);
  check("negative hours refused", neg.s === 400, neg.m);
  const rq = await call("POST", "/transactions", { listingId: LR3._id, hours: 1 }, M);
  const tid = rq.b.data._id;
  const selfAccept = await call("PATCH", `/transactions/${tid}/accept`, null, M);
  check("receiver can't accept their own request", selfAccept.s === 403 || selfAccept.s === 400, selfAccept.m);
  const outsider = await mk("Outsider", 4);
  const steal = await call("PATCH", `/transactions/${tid}/accept`, null, outsider);
  check("someone outside the exchange can't accept it", steal.s === 403 || steal.s === 404, steal.m);
  const early = await call("PATCH", `/transactions/${tid}/confirm`, { rating: 5 }, M);
  check("can't confirm before the service happened", early.s === 400, early.m);
  await call("PATCH", `/transactions/${tid}/accept`, null, R);
  const rPre = (await bal(R)).credits;
  const provConfirm = await call("PATCH", `/transactions/${tid}/confirm`, { rating: 5 }, R);
  const tState = (await call("GET", "/transactions", null, R)).b.data.find((t) => t._id === tid);
  check("provider confirming alone pays nothing (needs the receiver too)", (await bal(R)).credits === rPre && tState.status !== "COMPLETED", `${provConfirm.m} status=${tState.status}`);
  const s1 = await call("POST", `/transactions/${tid}/proof/issue`, { phase: "start", location: SPOT }, R);
  if (!s1.b.data) console.log("   issue after provider-confirm:", s1.s, s1.m);
  const wrongPhase = await call("POST", `/transactions/${tid}/proof/scan`, { phase: "end", code: s1.b.data.code, location: near(20) }, M);
  check("a start QR can't be used as the end QR", wrongPhase.s === 400, wrongPhase.m);
  const otherTxn = await call("POST", `/transactions/${x1.id}/proof/scan`, { phase: "start", code: s1.b.data.code, location: near(20) }, R);
  check("a QR from one exchange can't be used on another", otherTxn.s >= 400, otherTxn.m);
  const bad = await call("POST", `/transactions/${tid}/proof/scan`, { phase: "start", code: "ZZZZZZ", location: near(20) }, M);
  check("a made-up code is refused", bad.s === 400, bad.m);
  // double-confirm race after a proper session
  await call("POST", `/transactions/${tid}/proof/scan`, { phase: "start", code: s1.b.data.code, location: near(20) }, M);
  await db.collection("transactions").updateOne({ _id: new mongoose.Types.ObjectId(tid) }, { $set: { "proof.checkIn.at": new Date(Date.now() - 40 * 60000) } });
  const e1 = await call("POST", `/transactions/${tid}/proof/issue`, { phase: "end", location: SPOT }, R);
  await call("POST", `/transactions/${tid}/proof/scan`, { phase: "end", code: e1.b.data.code, location: near(20) }, M);
  const rBefore = (await bal(R)).credits;
  const race = await Promise.all(Array.from({ length: 5 }, () => call("PATCH", `/transactions/${tid}/confirm`, { rating: 5 }, M)));
  const rAfter = (await bal(R)).credits;
  check("5 simultaneous confirms pay exactly once", rAfter - rBefore === 10, `${race.map((x) => x.s).join(",")} → Ravi +${rAfter - rBefore}`);

  // CONSERVATION: credits are only moved, never created or destroyed
  const END = await totalCredits();
  check("credit conservation: total credits of the 3 users unchanged", END === START, `${START} → ${END}`);
  const none = (await bal(M)).credits >= 0 && (await bal(A)).credits >= 0 && (await bal(R)).credits >= 0;
  check("no balance ever goes negative", none);

  // AUDIT: risk desk sees the bad patterns
  const adminRisk = await db.collection("transactions").countDocuments({ provider: { $in: [A, R, M].map((u) => new mongoose.Types.ObjectId(u.id)) }, "riskFlags.0": { $exists: true } });
  check("flagged exchanges recorded for the admin risk desk", adminRisk >= 4, `${adminRisk} flagged`);

  // leaderboard fairness: points equal to verified work only
  const lb = (await call("GET", "/leaderboards", null, A)).b.data;
  check("leaderboard loads for the circle", !!lb);
  console.log(`TIMEBANK ${ok.filter(Boolean).length}/${ok.length}`);
  await mongoose.disconnect();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
