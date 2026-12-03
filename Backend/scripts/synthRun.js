// Synthetic load + invariant audit on a THROWAWAY database (boot() refuses any non-test DB).
//   node scripts/synthRun.js [users=20] [seed=7]
// Exit code 1 if an invariant is broken or any request answers 5xx.
process.env.TZ = process.env.TZ || "Asia/Kolkata";
process.env.RECOMMENDATION_ENGINE_URL ||= "http://127.0.0.1:1";
import { boot, shutdown, makeUser, makeGroup, auth } from "../tests/integration/helpers.js";

const N = Number(process.argv[2] || 20);
let s = Number(process.argv[3] || 7);
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];

const log = console.log;
console.log = console.warn = console.error = () => {}; // the app is chatty

const { api } = await boot();
const model = async (n) => (await import(`../src/models/${n}.js`)).default;
const [User, Transaction, CreditEntry, PointsLedger, CarbonActivity, FriendGroup] =
  await Promise.all(["User", "Transaction", "CreditEntry", "PointsLedger", "CarbonActivity", "FriendGroup"].map(model));

const times = {}, statuses = {}, serverErrors = [];
const call = async (name, u, method, url, body) => {
  const t = performance.now();
  const res = await api[method](`/api/v1${url}`).set(auth(u.token)).set("X-Device-Id", `device-${u.user._id}`).send(body);
  (times[name] ||= []).push(performance.now() - t);
  statuses[res.status] = (statuses[res.status] || 0) + 1;
  if (res.status >= 500) serverErrors.push(`${name} ${res.status} ${res.body.message}`);
  return res;
};
const batches = async (items, size, fn) => { for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn)); };

/* ---------- people ---------- */
const circles = [];
for (let i = 0; i < N; i += 10) {
  const first = await makeUser({ verifiedExchanges: 1 });
  const group = await makeGroup(first.user);
  const people = [first];
  for (let k = 1; k < Math.min(10, N - i); k++) people.push(await makeUser({ group, verifiedExchanges: k % 3 ? 1 : 0 }));
  circles.push(people);
}
const everyone = circles.flat();

/* ---------- carbon logs: honest, boundary and cheating ---------- */
const gps = (kmh, spoof) => {
  const t0 = Date.now() - 900000;
  return Array.from({ length: 91 }, (_, i) => ({ lat: 30 + (i * kmh) / 360 / 111.2, lng: spoof && i % 20 === 10 ? 77 : 76, t: t0 + i * 10000, acc: 8 }));
};
const day = () => new Date(Date.now() - Math.floor(rnd() * 8) * 86400000).toISOString();
const logs = [
  () => ({ domain: "transportation", subtype: pick(["walk_cycle", "two_wheeler", "petrol_car", "public_transit"]), distanceKm: pick([0.1, 3, 18, 60, 61, 2000, 2001]), occurredAt: day() }),
  () => ({ domain: "transportation", subtype: pick(["walk_cycle", "public_transit", "petrol_car"]), trace: gps(pick([1, 5, 30, 200]), rnd() < 0.2) }),
  () => ({ domain: "food", subtype: pick(["veg_thali", "rajma_chawal", "khichdi"]), servings: pick([0.5, 1, 3, 20, 21]) }),
  () => ({ domain: "electricity", subtype: "grid_electricity", kwh: pick([0.5, 6, 199, 201]) }),
  () => ({ domain: "electricity", subtype: "grid_electricity", evidence: { kind: "bill", units: 120, consumerNo: `C${Math.floor(rnd() * N)}`, billDate: new Date().toISOString().slice(0, 10) } }),
  () => ({ domain: "cooking_fuel", subtype: "lpg_cylinder", cylinders: pick([0.25, 1, 4, 6]) }),
  () => ({ domain: "consumption", subtype: "jeans", quantity: pick([1, 50, 51]) }),
];
await batches(everyone, 20, async (u) => {
  for (let i = 0; i < 12; i++) {
    const res = await call("log", u, "post", "/carbon/activities", pick(logs)());
    if (res.status === 201 && rnd() < 0.15) {
      const url = `/carbon/activities/${res.body.data._id}/reverse`;
      await Promise.all([call("undo", u, "patch", url), call("undo", u, "patch", url)]);
    }
  }
});

/* ---------- exchanges: every ending, with double taps ---------- */
await batches(circles, 5, async (people) => {
  for (let i = 0; i < people.length * 3; i++) {
    const p = pick(people), r = pick(people.filter((x) => x !== p));
    if (!r) return;
    const hours = pick([0.25, 0.5, 1, 2]);
    const l = await call("listing", p, "post", "/listings", { title: `s${i}`, category: pick(["general_assistance", "home_repair", "shared_errand", "digital_help"]), estimatedHours: hours });
    if (l.status !== 201) continue;
    const t = await call("request", r, "post", "/transactions", { listingId: l.body.data._id, hours });
    if (t.status !== 201) continue;
    const at = (name, u, body) => call(name, u, "patch", `/transactions/${t.body.data._id}/${name}`, body);
    const end = pick(["done", "done", "cancel", "dispute", "waiting", "open"]);
    if (end === "open") continue;
    await Promise.all([at("accept", p), at("accept", p)]);
    if (end === "cancel") await Promise.all([at("cancel", r, { reason: "plans" }), at("cancel", p, { reason: "plans" })]);
    if (end === "dispute") await at("dispute", r, { reason: "no show" });
    if (end === "done" || end === "waiting") await at("execute", p);
    if (end === "done") await Promise.all([at("confirm", r, { rating: 5 }), at("confirm", r, { rating: 5 }), at("cancel", r)]);
  }
});

/* ---------- timeout job on everything left waiting, then boards ---------- */
await Transaction.updateMany({ status: "EXECUTED" }, { confirmationDeadline: new Date(Date.now() - 1000) });
const { resolveExpiredConfirmations } = await import("../src/services/timeBanking/confirmationTimeout.js");
await resolveExpiredConfirmations();
const boards = [];
await batches(everyone, 20, async (u) => {
  boards.push(await call("leaderboards", u, "get", "/leaderboards"));
  await call("summary", u, "get", "/carbon/summary");
  await call("insights", u, "get", "/insights");
  await call("statement", u, "get", "/credits/statement");
});
await new Promise((r) => setTimeout(r, 3000)); // let point listeners finish

/* ---------- audit ---------- */
const broken = [];
const check = (ok, what) => ok || broken.push(what);
const users = await User.find().lean(), txns = await Transaction.find().lean();
const by = (rows, key) => rows.reduce((m, r) => ((m[key(r)] ||= []).push(r), m), {});
const sum = (rows = [], f) => rows.reduce((a, r) => a + (f(r) || 0), 0);
const entries = by(await CreditEntry.find().lean(), (e) => e.user), ledger = by(await PointsLedger.find().lean(), (e) => e.user);
check(sum(users, (u) => u.credits + u.heldCredits) === 50 * users.length, "total credits changed");
for (const u of users) {
  const id = String(u._id);
  check(u.credits >= 0 && u.heldCredits >= 0 && u.credits <= 400, `balance out of range ${id}`);
  check(50 + sum(entries[id], (e) => e.delta) === u.credits, `statement != balance ${id}`);
  check(sum(txns.filter((t) => String(t.receiver) === id && t.escrow?.state === "held"), (t) => t.escrow.amount) === u.heldCredits, `held != open escrow ${id}`);
  check(sum(ledger[id], (e) => e.points) === u.points, `points ${u.points} != ledger ${sum(ledger[id], (e) => e.points)} for ${id}`);
}
check(!txns.some((t) => t.settlingAt && t.status !== "COMPLETED"), "exchange left claimed for settlement");
check(!txns.some((t) => ["COMPLETED", "CANCELLED"].includes(t.status) && t.escrow?.state === "held"), "finished exchange still holds credits");
const acts = await CarbonActivity.find().lean(), live = acts.filter((a) => !a.isReversal && !a.reversedBy);
const prints = live.map((a) => a.evidence?.fingerprint).filter(Boolean);
check(new Set(prints).size === prints.length, "a bill or ticket was used twice");
const reversed = acts.filter((a) => a.isReversal).map((a) => String(a.reverses));
check(new Set(reversed).size === reversed.length, "an activity was reversed twice");
const walk = by(live.filter((a) => a.subtype === "walk_cycle" && a.source === "manual"), (a) => `${a.user} ${new Date(+new Date(a.occurredAt) + 19800000).toISOString().slice(0, 10)}`);
for (const [k, rows] of Object.entries(walk)) check(sum(rows, (a) => a.inputs?.distanceMetres) <= 60000, `walking cap broken ${k}`);
for (const b of boards) for (const name of ["points", "absolute", "improvement", "consistency"]) check((b.body.data?.[name] || []).every((r, i) => r.rank === i + 1), `rank gap on ${name}`);

const q = (a, p) => Math.round(a.sort((x, y) => x - y)[Math.floor((a.length - 1) * p)]);
log(`users ${users.length}, circles ${await FriendGroup.countDocuments()}, activities ${acts.length}, exchanges ${txns.length}`);
log("exchange states", Object.fromEntries(Object.entries(by(txns, (t) => t.status)).map(([k, v]) => [k, v.length])));
log("HTTP statuses", statuses);
for (const [k, v] of Object.entries(times)) log(`${k.padEnd(13)} n=${String(v.length).padStart(5)} p50=${q(v, 0.5)}ms p95=${q(v, 0.95)}ms max=${q(v, 1)}ms`);
log(`server errors: ${serverErrors.length}`, [...new Set(serverErrors)].slice(0, 10));
log(`broken invariants: ${broken.length}`, broken.slice(0, 15));
await shutdown();
process.exit(broken.length || serverErrors.length ? 1 : 0);
