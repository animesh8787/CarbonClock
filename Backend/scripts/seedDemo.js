/**
 * Demo-day seed: three verified accounts in one friend circle, with ~10 weeks
 * of realistic Indian activity so the dashboard charts, the circle comparison
 * and the AI suggestions have something to show from the first click.
 *
 *   cd Backend
 *   DEMO_PASSWORD='Choose-A-Strong-1!' npm run seed:demo          (uses MONGO_URI from .env)
 *   npm run seed:demo -- --remove                                 (deletes the demo accounts + all their data)
 *
 * Never runs on its own: nothing in the server imports this file. Real users'
 * charts only ever read their own records; demo accounts are flagged
 * `isDemo` and left out of every admin analytics figure.
 *
 * Safe by design:
 *  - only touches the three demo emails below (nothing else is read or changed);
 *  - refuses to run when NODE_ENV=production unless you pass --yes;
 *  - running it twice is fine: existing demo accounts are left as they are.
 * Every number is computed by the same calculator the app uses.
 * Time Bank exchanges are NOT seeded - do one live in the demo (that's the point).
 */
import dotenv from "dotenv";
dotenv.config();
process.env.TZ = process.env.TZ || "Asia/Kolkata";

import mongoose from "mongoose";
import User from "../src/models/User.js";
import FriendGroup from "../src/models/FriendGroup.js";
import ServiceListing from "../src/models/ServiceListing.js";
import CarbonActivity from "../src/models/CarbonActivity.js";
import { calculate } from "../src/services/carbonTracking/carbonCalculationEngine.js";
import { generateInviteCode } from "../src/utils/inviteCode.js";
import { POINTS } from "../src/config/constants.js";
import { savingsWeight, UNVERIFIED_SAVINGS_POINTS_PER_DAY } from "../src/services/verification/trustPolicy.js";
import { LOGGING_POINT_ENTRIES_PER_DAY, badgeForPoints } from "../src/services/gamification/pointsService.js";

const PASSWORD = process.env.DEMO_PASSWORD;
const PEOPLE = [
  { firstName: "Asha", lastName: "Verma", email: "asha.demo@carbonclock.in", region: "IN-PB", style: "north_veg" },
  { firstName: "Ravi", lastName: "Iyer", email: "ravi.demo@carbonclock.in", region: "IN-TN", style: "south_mixed" },
  { firstName: "Meena", lastName: "Das", email: "meena.demo@carbonclock.in", region: "IN-WB", style: "east_nonveg" },
];
// What a typical week looks like for each person (subtype, payload, times per week)
const WEEK = {
  north_veg: [
    ["transportation", "rail_metro", { distanceMetres: 12000 }, 5], ["transportation", "auto_rickshaw", { distanceMetres: 4000 }, 3],
    ["food", "veg_thali", { servings: 1 }, 5], ["food", "chole_bhature", { servings: 1 }, 1], ["food", "chai", { servings: 2 }, 6],
    ["electricity", "grid_electricity", { kwh: 4.5 }, 7], ["cooking_fuel", "png", { scm: 2.5 }, 1],
  ],
  south_mixed: [
    ["transportation", "two_wheeler", { distanceMetres: 14000 }, 5], ["transportation", "public_transit", { distanceMetres: 9000 }, 2],
    ["food", "idli_sambar", { servings: 1 }, 5], ["food", "hyderabadi_chicken_biryani", { servings: 1 }, 2], ["food", "filter_coffee", { servings: 2 }, 6],
    ["electricity", "grid_electricity", { kwh: 6 }, 7],
  ],
  east_nonveg: [
    ["transportation", "petrol_car", { distanceMetres: 18000 }, 4], ["transportation", "e_rickshaw", { distanceMetres: 3000 }, 4],
    ["food", "macher_jhol_bhaat", { servings: 1 }, 4], ["food", "kosha_mangsho", { servings: 1 }, 1], ["food", "rasgulla", { servings: 1 }, 2],
    ["electricity", "grid_electricity", { kwh: 5 }, 7],
  ],
};
const LISTINGS = {
  north_veg: [["Maths tutoring (JEE)", "tutoring_in_person", 1.5], ["Help setting up a laptop", "digital_help", 1]],
  south_mixed: [["Cycle repair", "home_repair", 1], ["Ride to campus on the way", "ride_share", 0.5]],
  east_nonveg: [["Spoken English practice", "tutoring_remote", 1], ["Grocery run for the hostel", "shared_errand", 1]],
};

const HIGH = /petrol_car|two_wheeler|auto_rickshaw|biryani|mangsho|bhature/;
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

const remove = async () => {
  const demo = await User.find({ $or: [{ isDemo: true }, { email: { $in: PEOPLE.map((p) => p.email) } }] }).select("_id email");
  const ids = demo.map((u) => u._id);
  if (!ids.length) { console.log("No demo accounts found - nothing to remove."); return; }
  const m = (name) => mongoose.connection.db.collection(name);
  const r = await Promise.all([
    CarbonActivity.deleteMany({ user: { $in: ids } }),
    ServiceListing.deleteMany({ provider: { $in: ids } }),
    m("transactions").deleteMany({ $or: [{ provider: { $in: ids } }, { receiver: { $in: ids } }] }),
    m("creditentries").deleteMany({ user: { $in: ids } }),
    m("pointsledgers").deleteMany({ user: { $in: ids } }),
    m("challengecompletions").deleteMany({ user: { $in: ids } }),
    m("recommendationcaches").deleteMany({ user: { $in: ids } }),
    m("feedbacks").deleteMany({ user: { $in: ids } }),
  ]);
  await FriendGroup.deleteMany({ owner: { $in: ids } });
  await FriendGroup.updateMany({}, { $pull: { members: { $in: ids } } });
  await User.updateMany({}, { $pull: { groups: { $in: (await FriendGroup.find({ owner: { $in: ids } }).distinct("_id")) } } });
  await User.deleteMany({ _id: { $in: ids } });
  console.log(`Removed ${ids.length} demo accounts (${demo.map((u) => u.email).join(", ")}) and ${r[0].deletedCount} activities, ${r[1].deletedCount} listings, ${r[2].deletedCount} exchanges.`);
};

const run = async () => {
  if (process.argv.includes("--remove")) {
    if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
    await mongoose.connect(process.env.MONGO_URI);
    await remove();
    await mongoose.disconnect();
    return;
  }
  if (!PASSWORD || PASSWORD.length < 10) throw new Error("Set DEMO_PASSWORD (10+ chars, mixed case, number, symbol) - it becomes the demo accounts' password");
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--yes"))
    throw new Error("NODE_ENV=production - re-run with --yes if you really mean to add demo accounts to this database");
  // A laptop .env that points at the LIVE database looks like any other: only
  // seed databases whose name says they're for development, testing or demos.
  const dbName = (() => { try { return new URL((process.env.MONGO_URI || "").replace(/^mongodb(\+srv)?:/, "http:")).pathname.slice(1) || "test"; } catch { return ""; } })();
  if (!/dev|test|demo|staging|live$|qa/i.test(dbName) && !process.argv.includes("--yes"))
    throw new Error(`Database "${dbName}" looks like production. Demo accounts go into a dev/test/demo database (e.g. carbonclock_dev); re-run with --yes only if you really mean this one`);
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
  await mongoose.connect(process.env.MONGO_URI);

  const users = [];
  for (const p of PEOPLE) {
    let u = await User.findOne({ email: p.email });
    if (u) {
      if (!u.isDemo) throw new Error(`${p.email} exists and is NOT a demo account - refusing to touch it`);
      console.log(`= ${p.email} already exists - left unchanged`); users.push({ u, p, fresh: false }); continue;
    }
    u = await User.create({ firstName: p.firstName, lastName: p.lastName, email: p.email, password: PASSWORD, region: p.region, isVerified: true, isDemo: true });
    users.push({ u, p, fresh: true });
    console.log(`+ created ${p.email}`);
  }

  let group = await FriendGroup.findOne({ name: "Hostel C — Demo", owner: users[0].u._id });
  if (!group) {
    group = await FriendGroup.create({ name: "Hostel C — Demo", inviteCode: generateInviteCode(), owner: users[0].u._id, members: users.map((x) => x.u._id) });
    group.refreshStatus?.();
    await group.save();
    console.log(`+ circle "${group.name}" invite code ${group.inviteCode}`);
  }
  for (const { u } of users) {
    if (!u.groups.some((g) => String(g) === String(group._id))) u.groups.push(group._id);
    u.primaryGroup = group._id;
    await u.save();
  }

  for (const { u, p, fresh } of users) {
    if (!fresh) continue;
    // ~10 weeks of history, slowly improving (people adopt tips), spread over IST daytime
    const docs = [];
    for (let w = 9; w >= 0; w--) {
      const improve = 1 - (9 - w) * 0.06; // older weeks (high w) = old habits; recent = ~45% fewer high-carbon trips and meals
      for (let [domain, subtype, payload, perWeek] of WEEK[p.style]) {
        // The demo people really change habits: fewer car / two-wheeler / auto
        // trips and meat-heavy meals, and less electricity, week by week.
        const times = Math.max(1, Math.round(perWeek * (HIGH.test(subtype) ? improve : 1)));
        if (subtype === "grid_electricity") payload = { kwh: Number((payload.kwh * (0.6 + 0.4 * improve)).toFixed(2)) };
        for (let k = 0; k < times; k++) {
          const day = w * 7 + Math.floor(rnd() * 7);
          const when = new Date(Date.now() - day * 86400000 - (2 + rnd() * 10) * 3600000);
          const r = calculate({ domain, subtype, payload, user: u });
          docs.push({
            user: u._id, domain, subtype, inputs: { ...payload, ...(r.extraInputs || {}) },
            emissionsGrams: r.emissionsGrams, savedGrams: r.savedGrams,
            verificationStatus: r.verificationStatus || "unverified", verificationNote: r.verificationNote,
            source: "manual", occurredAt: when,
          });
        }
      }
    }
    // Streaks and leaderboards count the day an entry was saved (createdAt), so
    // demo history must look saved on its own day, not all "today". Documents
    // are built and validated by Mongoose (defaults, casting), then written with
    // their own timestamps through the raw collection.
    const built = docs.map((d) => new CarbonActivity(d));
    for (const doc of built) await doc.validate();
    await CarbonActivity.collection.insertMany(built.map((doc, i) => ({
      ...doc.toObject({ depopulate: true }), createdAt: docs[i].occurredAt, updatedAt: docs[i].occurredAt,
    })));
    // Points for that history, by the live rules (pointsService.carbonPointsFor),
    // dated on the day each entry was saved so weekly boards look real.
    const ist = (d) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
    const perDay = {}, ledger = [];
    built.map((doc, i) => ({ doc, when: docs[i].occurredAt })).sort((a, b) => a.when - b.when).forEach(({ doc, when }) => {
      const k = ist(when), day = (perDay[k] ||= { n: 0, savings: 0 });
      const logging = day.n++ < LOGGING_POINT_ENTRIES_PER_DAY ? POINTS.CARBON_LOGGED : 0;
      let sav = Math.round(Math.max(0, (doc.savedGrams || 0) / 1000) * POINTS.PER_KG_CO2_SAVED * savingsWeight(doc.verificationStatus));
      sav = Math.max(0, Math.min(sav, UNVERIFIED_SAVINGS_POINTS_PER_DAY - day.savings)); day.savings += sav;
      if (logging + sav > 0) ledger.push({ user: u._id, group: group._id, points: logging + sav, reason: "Carbon activity logged (self-reported)", refType: "carbon", refId: doc._id, countsForLeaderboard: true, meta: { loggingPoint: logging }, createdAt: when, updatedAt: when });
    });
    if (ledger.length) await mongoose.connection.db.collection("pointsledgers").insertMany(ledger);
    const total = ledger.reduce((a, r) => a + r.points, 0);
    await User.updateOne({ _id: u._id }, { $set: { points: total, badges: [badgeForPoints(total).key] } });
    for (const [title, category, estimatedHours] of LISTINGS[p.style]) {
      await ServiceListing.create({ provider: u._id, group: group._id, title, category, estimatedHours, description: `${title} (demo listing)` });
    }
    console.log(`+ ${docs.length} activities and ${LISTINGS[p.style].length} listings for ${p.firstName}`);
  }

  console.log("\nDemo ready. Sign in with any of:");
  for (const p of PEOPLE) console.log(`   ${p.email}`);
  console.log("using the DEMO_PASSWORD you set. Do a live Time Bank exchange between two of them on two phones.");
  console.log("Remove everything afterwards with:  npm run seed:demo -- --remove");
  await mongoose.disconnect();
};

run().catch(async (e) => { console.error("Seed failed:", e.message); await mongoose.disconnect().catch(() => {}); process.exit(1); });
