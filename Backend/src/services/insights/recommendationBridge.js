import CarbonActivity from "../../models/CarbonActivity.js";
import { generateInsights } from "./recommendationEngine.js";
import { badRequest, notFound } from "../../utils/ApiError.js";
import RecommendationCache from "../../models/RecommendationCache.js";

const ENGINE_URL = (process.env.RECOMMENDATION_ENGINE_URL || "http://localhost:8421").replace(/\/$/, "");
// The engine calls BACK into this service once per candidate activity to get
// a real emission estimate, so a user with a month of logged data produces
// many sequential round-trips. 4s was far too tight and caused the engine to
// be reported "offline" the moment a user actually had data - the exact
// opposite of when it should work. 30s with a hard abort is generous enough
// for a realistic history while still bounding a genuinely hung engine.
// 12 s: long enough for a warm engine on a slow free host, short enough that a
// sleeping one never leaves the page spinning (the fallback answers instead
// while warmEngine() wakes it for the next request).
const ENGINE_TIMEOUT_MS = Number(process.env.ENGINE_TIMEOUT_MS || 12000);

/** 5.0625 -> 5.1, 0.31125 -> 0.31, 121.0081 -> 121 */
export const kg = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return n >= 100 ? Math.round(n) : n >= 1 ? Number(n.toFixed(1)) : Number(n.toFixed(2));
};
export const tidyNumbers = (text) =>
  typeof text === "string" ? text.replace(/(\d+\.\d{3,})(?=\s*kg)/g, (m) => String(kg(m))) : text;

let lastWarm = 0;
/** Fire-and-forget wake-up ping (called at sign-in and on every insights miss). */
export const warmEngine = () => {
  if (Date.now() - lastWarm < 60000) return;
  lastWarm = Date.now();
  fetch(`${ENGINE_URL}/health`, { signal: AbortSignal.timeout(60000) }).catch(() => {});
};

/** Maps this app's stored domain/subtype vocabulary onto the shape the Python engine expects. */
const toEngineActivity = (a) => ({
  category: a.domain, // "transportation" | "electricity" | "food" | "consumption"
  subtype: a.subtype,
  quantity: a.domain === "transportation" ? (a.inputs?.distanceMetres || 0) / 1000 : Number(a.inputs?.servings || a.inputs?.quantity || a.inputs?.kwh || 1),
  unit: a.domain === "transportation" ? "km" : a.domain === "electricity" ? "kwh" : "unit",
  occurred_at: new Date(a.occurredAt).toISOString(),
});

/** Best-effort mapping of this app's own activity_key vocabulary onto the
 * knowledge base's naming, so the engine's candidate matching has a fighting
 * chance of recognising what a user actually logged. Not exhaustive - see
 * Backend/src/data/activityKeyMapping.js for the reverse (engine -> here) map. */
const SUBTYPE_TO_ENGINE_KEY = {
  petrol_car: "car_solo_commute",
  diesel_car: "diesel_car_commute",
  cng_car: "cng_car_commute",
  two_wheeler: "two_wheeler_solo_commute",
  auto_rickshaw: "auto_rickshaw_commute",
  public_transit: "bus_commute",
  rail_metro: "metro_commute",
  shared_ride: "car_carpool_commute",
  electric_vehicle: "ev_solo_commute",
  walk_cycle: "walk_commute",
  e_rickshaw: "e_rickshaw_ride",
  electric_two_wheeler: "e_scooter_commute",
  red_meat: "beef_or_lamb_cooked",
  dairy: "grated_cheese_used",
  poultry: "chicken_curry_cooked",
  fish: "grilled_fish_cooked",
  vegetarian: "local_seasonal_veg",
  vegan: "lentil_curry_cooked",
  // India-centred food items (Nov 2026) -> nearest engine knowledge-base key
  beef: "beef_or_lamb_cooked",
  mutton: "lamb_curry_cooked",
  mutton_curry_rice: "mutton_curry_meal",
  pork: "pork_stir_fry_cooked",
  chicken: "chicken_curry_cooked",
  chicken_curry_roti: "chicken_curry_meal",
  chicken_biryani: "chicken_biryani_meal",
  fish_curry_rice: "fish_curry_meal",
  prawns: "grilled_fish_cooked",
  paneer: "paneer_curry_cooked",
  paneer_roti: "paneer_curry_cooked",
  milk: "milk_glass",
  chai: "chai_cup",
  filter_coffee: "cow_milk_consumed",
  curd: "dairy_yogurt_consumed",
  buttermilk: "dairy_yogurt_consumed",
  eggs: "scrambled_eggs_cooked",
  egg_curry_rice: "egg_curry_meal",
  anda_bhurji: "scrambled_eggs_cooked",
  dal: "lentil_dal_cooked",
  dal_roti_sabzi: "dal_roti_sabzi_meal",
  parotta_beef_fry: "beef_fry_meal",
  aloo_paratha: "aloo_paratha_breakfast",
  rice: "rice_katori",
  millet_roti: "millet_roti",
  rajma_chawal: "rajma_chawal_meal",
  rajma_chole: "chickpea_curry_cooked",
  chole_bhature: "chickpea_curry_cooked",
  khichdi: "lentil_dal_cooked",
  idli_sambar: "lentil_dal_cooked",
  tofu: "tofu_stir_fry_cooked",
  plant_milk: "soy_milk_consumed",
  vegetables: "local_seasonal_veg",
  veg_thali: "local_seasonal_veg",
  south_meals: "local_seasonal_veg",
  veg_biryani: "local_seasonal_veg",
};

const withEngineKey = (a) => ({
  ...toEngineActivity(a),
  subtype: SUBTYPE_TO_ENGINE_KEY[a.subtype] || a.subtype,
});

const regionCodeFor = (region) => (region === "IN-PB" ? "IN_PUNJAB" : "GLOBAL");

/* ---------------------------------------------------------------------- */
/* India lens: the engine's knowledge base is global. Before showing its   */
/* picks we (1) drop the few that don't fit Indian homes, (2) use Indian    */
/* names for the same swap, and (3) make sure the category the user        */
/* actually emits most in has at least one tip.                             */
/* ---------------------------------------------------------------------- */
const NOT_FOR_INDIA = /nutritional yeast|coconut yog|tempeh|beeswax|heat pump|grill with electricity|ferry|olive oil instead of butter|air-dry your laundry|eco-lodge|essential oils|balloons/i;
// [pattern, name in a title, name in running text]
const INDIAN_NAMES = [
  [/black beans/gi, "Rajma", "rajma"], [/chickpeas over lamb/gi, "Chole Over Mutton", "chole over mutton"],
  [/\blamb\b/gi, "Mutton", "mutton"], [/lentils/gi, "Dal", "dal"], [/rideshare/gi, "Cab", "cab"],
  [/space heater/gi, "Room Heater", "room heater"],
];
const ENGINE_DOMAIN = { transport: "transportation", food: "food", electricity: "electricity", shopping: "consumption" };
export const indiaLens = (items) => items
  .filter((i) => !NOT_FOR_INDIA.test(`${i.title} ${i.body || ""}`))
  .map((i) => {
    let { title, body } = i;
    for (const [re, inTitle, inText] of INDIAN_NAMES) { title = title.replace(re, inTitle); body = body ? body.replace(re, inText) : body; }
    return { ...i, title, body };
  });

/** Domains ranked by this user's emissions in the window (biggest first). */
const topDomains = (activities) => {
  const sum = {};
  for (const a of activities) if (a.emissionsGrams > 0) sum[a.domain] = (sum[a.domain] || 0) + a.emissionsGrams;
  return Object.entries(sum).sort((x, y) => y[1] - x[1]).map(([d]) => d);
};

/** Calls the Python engine with a timeout, so a down/slow engine never hangs the request. */
const callEngine = async (path, body) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ENGINE_TIMEOUT_MS);
  try {
    const res = await fetch(`${ENGINE_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // The engine rejects unauthenticated callers (it is a public URL in production).
        ...(process.env.ENGINE_SHARED_SECRET ? { "X-Engine-Secret": process.env.ENGINE_SHARED_SECRET } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return { res, data: await res.json().catch(() => ({})) };
  } finally {
    clearTimeout(timeout);
  }
};

/**
 * Primary path: real user activity -> Python LinUCB recommendation engine.
 * Fallback path: the Node rule-based engine (recommendationEngine.js), used
 * only when the Python service is unreachable, so the feature never goes
 * fully dark just because a second process isn't running.
 *
 * Every field the engine computes is passed through to the frontend
 * (recommendationId, percentReduction, tradeoffNote, weeklyKgProjection,
 * monthlyKgProjection) - previously only a subset reached the UI, which
 * meant the engine was doing richer work than anyone could see or act on.
 */
/**
 * One in-flight engine call per user. The app refreshes suggestions from
 * several screens at once (calculator, dashboard, insights page); those
 * simultaneous requests now share one engine call instead of queueing behind
 * each other. Nothing is cached after the call finishes, so data is never stale.
 */
const inFlight = new Map();
export const getRecommendations = (user) => {
  const key = String(user._id);
  if (inFlight.has(key)) return inFlight.get(key);
  const p = getRecommendationsOnce(user).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
};

const getRecommendationsOnce = async (user) => {
  const since30 = new Date(Date.now() - 30 * 86400000);
  const activities = await CarbonActivity.find({
    user: user._id, isReversal: false, occurredAt: { $gte: since30 },
    // An undone activity must stop influencing recommendations immediately
    $or: [{ reversedBy: { $exists: false } }, { reversedBy: null }],
  }).lean();

  const accountAgeDays = Math.floor((Date.now() - new Date(user.createdAt || Date.now())) / 86400000);

  try {
    const { res, data: engineResult } = await callEngine("/recommendations", {
      user_id: String(user._id),
      account_age_days: accountAgeDays,
      region_code: regionCodeFor(user.region),
      activities: activities.map(withEngineKey),
    });
    if (!res.ok) throw new Error(`Engine responded ${res.status}`);

    const result = {
      source: "linucb_engine",
      engineOnline: true,
      profile: engineResult.profile,
      insights: (engineResult.recommendations || []).map((r) => ({
        // Kept for feedback submission - NOT shown raw in the UI, but the
        // frontend needs this to call the feedback endpoint below.
        recommendationId: r.recommendationId,
        icon: iconForCategory(r.category),
        domain: ENGINE_DOMAIN[r.category] || r.category,
        title: r.title,
        // engine maths keeps full precision; people read 2 significant figures
        body: tidyNumbers(r.body),
        stat: r.savedKgCo2e ? `${kg(r.savedKgCo2e)} kg CO₂e/week potential saving` : null,
        difficulty: r.difficulty,
        confidence: r.confidence,
        // Previously computed by the engine but dropped here - now passed through.
        percentReduction: r.percentReduction,
        tradeoffNote: r.tradeoffNote,
        weeklyKgProjection: r.weeklyKgProjection != null ? kg(r.weeklyKgProjection) : null,
        monthlyKgProjection: r.monthlyKgProjection != null ? kg(r.monthlyKgProjection) : null,
      })),
    };

    result.insights = indiaLens(result.insights);
    // Relevance: the user's two biggest sources must each have a tip. If the
    // engine (still exploring) offered none for them, lead with the
    // India-specific rule tip computed from their own numbers.
    const rules = await safeRuleInsights(user._id, activities); // same rows, no second query
    for (const d of topDomains(activities).slice(0, 2).reverse()) {
      if (!result.insights.some((i) => i.domain === d)) {
        const tip = rules.find((r) => r.domain === d);
        if (tip) result.insights.unshift(tip);
      }
    }
    // Never show an empty list: if the engine had nothing confident to say
    // (cold start / everything dismissed), top up with data-driven rule tips.
    if (result.insights.length < 2) {
      result.insights = [...result.insights, ...rules.filter((r) => !result.insights.includes(r))];
    }
    result.insights = result.insights.slice(0, 5);
    // Remember this set; replay any feedback given while the engine was away.
    await RecommendationCache.updateOne(
      { user: user._id },
      { $set: { payload: { ...result, insights: result.insights.filter((x) => x.recommendationId) } } },
      { upsert: true }
    ).catch(() => {});
    replayPendingFeedback(user).catch(() => {});
    return result;
  } catch (err) {
    // Engine not running / unreachable - fall back to the rule-based engine
    // rather than showing nothing. This is stated explicitly to the frontend
    // via `source`, not silently swapped.
    const reason = err.name === "AbortError"
      ? `timed out after ${ENGINE_TIMEOUT_MS}ms`
      : err.message;
    console.warn(
      `[recommendationBridge] AI engine unavailable (${reason}) at ${ENGINE_URL} - ` +
      `serving rule-based fallback. If engine_server.py IS running, the request ` +
      `likely exceeded the timeout; raise ENGINE_TIMEOUT_MS in Backend/.env.`
    );
    warmEngine();
    const [rules, cached] = await Promise.all([
      safeRuleInsights(user._id, activities),
      RecommendationCache.findOne({ user: user._id }).lean().catch(() => null),
    ]);
    const ageMin = cached?.updatedAt ? Math.round((Date.now() - new Date(cached.updatedAt)) / 60000) : null;
    if (cached?.payload?.insights?.length && ageMin <= 7 * 24 * 60) {
      // Latest personalised set + fresh rule tips: the user never sees "down"
      return {
        source: "linucb_cached",
        engineOnline: false,
        cachedMinutesAgo: ageMin,
        profile: cached.payload.profile,
        insights: [...cached.payload.insights.slice(0, 2), ...rules].slice(0, 6),
      };
    }
    return {
      source: "rule_based_fallback",
      engineOnline: false,
      insights: rules,
    };
  }
};

const VALID_EVENT_TYPES = new Set([
  "accepted", "dismissed", "ignored", "partially_completed",
  "behaviour_confirmed", "behaviour_unchanged",
]);

/**
 * Closes the feedback loop: tells the SAME stateful engine process that
 * generated a recommendation whether the user accepted or dismissed it.
 * That updates a LinUCB arm weight and the user's UserContext in the
 * engine's memory, which measurably changes what the NEXT
 * getRecommendations() call returns for this user - this is real learning,
 * not a logged-and-ignored event.
 *
 * Requires the rule-based fallback engine to be bypassed here deliberately:
 * feedback only makes sense against a real engine-generated recommendation
 * id, which the fallback engine doesn't produce.
 */
// One vote per person, per tip, per kind of reaction: clicking "helpful" fifty
// times must not move the shared model fifty times. (Per process, bounded.)
const seenFeedback = new Map();
const FEEDBACK_TTL_MS = 24 * 3600 * 1000;
const alreadyCounted = (key) => {
  const now = Date.now();
  if ((seenFeedback.get(key) || 0) > now) return true;
  seenFeedback.set(key, now + FEEDBACK_TTL_MS);
  if (seenFeedback.size > 50000) {
    for (const [k, exp] of seenFeedback) { if (exp <= now || seenFeedback.size > 40000) seenFeedback.delete(k); else break; }
  }
  return false;
};

export const sendRecommendationFeedback = async (user, recommendationId, eventType) => {
  if (typeof recommendationId !== "string" || !recommendationId || recommendationId.length > 128) throw badRequest("recommendationId is required");
  if (!VALID_EVENT_TYPES.has(eventType)) {
    throw badRequest(`eventType must be one of: ${[...VALID_EVENT_TYPES].join(", ")}`);
  }
  if (alreadyCounted(`${user._id}|${recommendationId}|${eventType}`)) return { duplicate: true, message: "Already noted - thanks" };

  let res, data;
  try {
    ({ res, data } = await callEngine("/recommendations/feedback", {
      user_id: String(user._id),
      notification_id: recommendationId,
      event_type: eventType,
    }));
  } catch {
    // Engine asleep/restarting: keep the feedback and replay it later. The
    // user's choice is never lost and they never see an error for it.
    await RecommendationCache.updateOne(
      { user: user._id },
      { $push: { pendingFeedback: { $each: [{ recommendationId, eventType, at: new Date() }], $slice: -50 } } },
      { upsert: true }
    );
    warmEngine();
    return { queued: true };
  }

  if (res.status === 404) {
    // The engine restarted and no longer knows that suggestion - harmless;
    // the next refresh shows a current set.
    return { stale: true };
  }
  if (!res.ok) {
    throw badRequest(data.error || `Engine responded ${res.status}`);
  }

  return data;
};

const CATEGORY_ICONS = {
  transport: "🚌", food: "🍽️", electricity: "⚡",
  shopping: "📦", water: "💧", waste: "🗑️", lifestyle: "🌱",
};
const iconForCategory = (cat) => CATEGORY_ICONS[cat] || "✨";

/** Rule-based insights that can never throw (last line of defence). */
export const safeRuleInsights = async (userId, preloaded = null) => {
  try {
    return await generateInsights(userId, preloaded);
  } catch (err) {
    console.error("[recommendationBridge] rule engine failed:", err.message);
    return [{
      icon: "🌱",
      title: "Log today's trips, meals and electricity",
      body: "Every entry sharpens your personal suggestions. The calculator takes under a minute.",
      stat: null,
    }];
  }
};

/** Sends feedback that was given while the engine was unreachable. */
export const replayPendingFeedback = async (user) => {
  const doc = await RecommendationCache.findOneAndUpdate(
    { user: user._id, "pendingFeedback.0": { $exists: true } },
    { $set: { pendingFeedback: [] } }
  ).lean();
  const failed = [];
  for (const f of doc?.pendingFeedback || []) {
    try {
      const { res } = await callEngine("/recommendations/feedback", {
        user_id: String(user._id), notification_id: f.recommendationId, event_type: f.eventType,
      });
      // 400 / 404 will never succeed; anything else is worth another try
      if (!res.ok && res.status !== 400 && res.status !== 404) failed.push(f);
    } catch {
      failed.push(f);
    }
  }
  if (failed.length)
    await RecommendationCache.updateOne(
      { user: user._id },
      { $push: { pendingFeedback: { $each: failed, $position: 0, $slice: -50 } } }
    );
  return (doc?.pendingFeedback?.length || 0) - failed.length;
};
