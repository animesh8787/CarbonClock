import CarbonActivity from "../../models/CarbonActivity.js";
import Transaction from "../../models/Transaction.js";
import { transportFactor, electricityFactor } from "../carbonTracking/emissionFactorService.js";
import { COOKING_FUEL, FOOD, foodServingGrams } from "../../data/scientificEmissionFactors.js";
import { gramsToKg } from "../../utils/units.js";
import { TRANSACTION_STATUS, SERVICE_CATEGORIES } from "../../config/constants.js";

/**
 * Data-driven recommendation engine. This is deliberately rule-based, not an
 * LLM call - every suggestion is computed from the user's own logged data
 * against the same emission factor table the calculator uses, so a number
 * quoted here ("switching would save ~4.2kg/week") is reproducible and
 * auditable, not a generated guess.
 */

const LINKED_CATEGORY_KEYS = new Set(
  SERVICE_CATEGORIES.filter((c) => c.linked).map((c) => c.key)
);

/**
 * Rule-based, India-specific tips from the user's last 30 days.
 * `preloaded` lets the AI bridge pass the activities it already fetched, so a
 * suggestions request reads the database once, not twice.
 */
export const generateInsights = async (userId, preloaded = null) => {
  const since30 = new Date(Date.now() - 30 * 86400000);
  const insights = [];

  const activities = preloaded
    ? preloaded.filter((a) => !a.isReversal && !a.reversedBy && new Date(a.occurredAt) >= since30)
    : await CarbonActivity.find({
        // undone entries (and their compensating records) never feed a tip
        user: userId, isReversal: false, reversedBy: null, occurredAt: { $gte: since30 },
      }).lean();

  if (activities.length === 0) {
    return [{
      icon: "🌱",
      title: "Log your first activity to unlock insights",
      body: "Recommendations are computed from your last 30 days of carbon data. The Calculator takes under a minute to log a trip, meal, or electricity reading.",
      stat: null,
    }];
  }

  /* ---- 1. Dominant emission domain ---- */
  const byDomain = {};
  for (const a of activities) {
    byDomain[a.domain] = (byDomain[a.domain] || 0) + a.emissionsGrams;
  }
  const domainEntries = Object.entries(byDomain).sort((a, b) => b[1] - a[1]);
  if (domainEntries[0]?.[1] > 0) {
    const [topDomain, topGrams] = domainEntries[0];
    const totalGrams = Object.values(byDomain).reduce((a, b) => a + b, 0);
    const pct = Math.round((topGrams / totalGrams) * 100);
    const domainLabel = { transportation: "Transport", electricity: "Electricity", cooking_fuel: "Cooking gas", food: "Food", consumption: "Shopping" }[topDomain] || topDomain;

    insights.push({
      icon: "📊",
      title: `${domainLabel} is your biggest source of emissions`,
      body: `${domainLabel} accounts for ${pct}% of your logged footprint over the last 30 days. This is the highest-leverage place to make a change.`,
      stat: `${gramsToKg(topGrams)} kg from ${domainLabel.toLowerCase()}`,
    });
  }

  /* ---- 2. Transport: switch half the private-vehicle km to bus/metro ---- */
  // (previously looked for a mode called "private_car", which no longer exists,
  //  so this suggestion could never fire)
  const PRIVATE = ["petrol_car", "diesel_car", "cng_car", "two_wheeler", "auto_rickshaw"];
  const privateTrips = activities.filter((a) => a.domain === "transportation" && PRIVATE.includes(a.subtype));
  if (privateTrips.length >= 1) {
    let saving = 0;
    let km = 0;
    for (const a of privateTrips) {
      const d = (a.inputs?.distanceMetres || 0) / 1000;
      km += d;
      saving += d * Math.max(0, transportFactor(a.subtype) - transportFactor("public_transit")) * 0.5;
    }
    if (saving > 0) {
      insights.push({
        icon: "🚌",
        domain: "transportation",
        title: "Move half your private trips to bus or metro",
        body: `You logged ${privateTrips.length} car / two-wheeler / auto trip${privateTrips.length > 1 ? "s" : ""} (${km.toFixed(0)} km) in 30 days. Taking half of that distance by bus or metro would avoid:`,
        stat: `${gramsToKg(saving)} kg CO₂e a month`,
      });
    }
  }

  /* ---- 2b. Electricity: AC / geyser are the big Indian household loads ---- */
  const kwh = activities.filter((a) => a.domain === "electricity").reduce((s, a) => s + (Number(a.inputs?.kwh) || 0), 0);
  if (kwh > 0) {
    const tenPct = kwh * 0.1 * electricityFactor();
    insights.push({
      icon: "⚡",
      domain: "electricity",
      title: "Trim 10% off your electricity",
      body: `You logged ${kwh.toFixed(0)} kWh in 30 days. Setting the AC to 24 °C (BEE's recommended default) and keeping geyser showers short typically saves about 10%. On India's grid that is:`,
      stat: `${gramsToKg(tenPct)} kg CO₂e a month`,
    });
  }

  /* ---- 2c. Cooking gas: pressure cookers and lids ---- */
  const lpgKg = activities.filter((a) => a.subtype === "lpg_cylinder").reduce((s, a) => s + (Number(a.inputs?.lpgKg) || 0), 0);
  if (lpgKg > 0) {
    insights.push({
      icon: "🔥",
      domain: "cooking_fuel",
      title: "Make each LPG cylinder last longer",
      body: `Pressure-cooking dal and rice, covering pans and soaking grains cuts cooking gas use by roughly a fifth (PCRA fuel-saving guidance). For the ${lpgKg.toFixed(1)} kg of LPG you logged, that avoids:`,
      stat: `${gramsToKg(lpgKg * 0.2 * COOKING_FUEL.lpg_kg_co2_per_kg * 1000)} kg CO₂e`,
    });
  }

  /* ---- 2d. Food: one red-meat meal swapped ---- */
  const meat = activities.filter((a) => a.domain === "food" && /beef|lamb|mutton|red_meat|pork/.test(a.subtype));
  if (meat.length > 0) {
    const perMeal = meat.reduce((s, a) => s + a.emissionsGrams, 0) / meat.length;
    insights.push({
      icon: "🥗",
      domain: "food",
      title: "Swap one mutton or beef meal a week for dal, rajma or chole",
      body: `Your red-meat meals average ${gramsToKg(perMeal)} kg CO₂e each, about 10× a plate of rajma chawal or a dal-roti-sabzi meal. One swap a week saves roughly:`,
      stat: `${gramsToKg(perMeal * 0.9 * 4)} kg CO₂e a month`,
    });
  } else {
    /* ---- 2e. Food (any diet): a same-diet, same-kind swap for the dish
       that adds the most, e.g. paneer curry -> rajma chawal, milk -> chaas ---- */
    const byItem = {};
    for (const a of activities.filter((x) => x.domain === "food" && FOOD[x.subtype] && !FOOD[x.subtype].legacy))
      byItem[a.subtype] = (byItem[a.subtype] || 0) + a.emissionsGrams;
    const top = Object.entries(byItem).sort((x, y) => y[1] - x[1])[0];
    if (top) {
      const [key, total] = top; const item = FOOD[key]; const per = foodServingGrams(item);
      const LEVEL = { vegan: 0, vegetarian: 1, eggetarian: 2, non_veg: 3 };
      const alt = Object.entries(FOOD)
        .filter(([k, f]) => k !== key && !f.legacy && f.group === item.group && LEVEL[f.diet] <= LEVEL[item.diet] && foodServingGrams(f) < per * 0.6)
        .sort((x, y) => foodServingGrams(y[1]) - foodServingGrams(x[1]))[0];
      if (alt) {
        const servings = Math.max(1, Math.round(total / per));
        const save = (per - foodServingGrams(alt[1])) * Math.max(1, Math.round(servings / 2));
        insights.push({
          icon: "🥗",
          domain: "food",
          title: `Swap some ${item.label.split(" (")[0]} for ${alt[1].label.split(" (")[0]}`,
          body: `${item.label.split(" (")[0]} is ${gramsToKg(per)} kg CO₂e a serving; ${alt[1].label.split(" (")[0]} is ${gramsToKg(foodServingGrams(alt[1]))} kg and fits the same diet. Swapping half of the ${servings} you logged saves about:`,
          stat: `${gramsToKg(save)} kg CO₂e a month`,
        });
      }
    }
  }

  /* ---- 3. Time Bank linkage nudge ---- */
  const recentTxns = await Transaction.find({
    $or: [{ provider: userId }, { receiver: userId }],
    status: TRANSACTION_STATUS.COMPLETED,
    completedAt: { $gte: since30 },
  }).lean();

  const linkedCount = recentTxns.filter((t) => LINKED_CATEGORY_KEYS.has(t.category)).length;
  const unlinkedCount = recentTxns.length - linkedCount;

  if (recentTxns.length === 0) {
    insights.push({
      icon: "⏳",
      title: "You haven't exchanged a service in 30 days",
      body: "Ride-shares, shared errands, remote tutoring, and repairs earn time credits and automatically log a carbon record — two systems updating from one action.",
      stat: null,
    });
  } else if (unlinkedCount > linkedCount) {
    insights.push({
      icon: "🔗",
      title: "Try a carbon-linked service category",
      body: `${linkedCount} of your last ${recentTxns.length} exchanges were carbon-linked (ride-share, shared errand, repair, remote help). Choosing these when you have the option keeps your carbon and time-bank activity moving together.`,
      stat: `${linkedCount}/${recentTxns.length} linked`,
    });
  } else {
    insights.push({
      icon: "✅",
      title: "You're making good use of linked categories",
      body: `${linkedCount} of your last ${recentTxns.length} service exchanges automatically logged a carbon record. Keep it up.`,
      stat: `${linkedCount}/${recentTxns.length} linked`,
    });
  }

  /* ---- 4. Consistency nudge ---- */
  const activeDaySet = new Set(activities.map((a) => new Date(a.occurredAt).toDateString()));
  const activeDays = activeDaySet.size;
  if (activeDays < 8) {
    insights.push({
      icon: "📅",
      title: "Logging a little more often sharpens every other insight",
      body: `You've logged on ${activeDays} of the last 30 days. More frequent logging gives the improvement and consistency leaderboards enough data to reflect your actual habits.`,
      stat: `${activeDays}/30 active days`,
    });
  }

  /* ---- 5. EV region check ---- */
  const evActivities = activities.filter((a) => a.subtype === "electric_vehicle");
  const flaggedEv = evActivities.filter((a) => a.verificationStatus === "flagged");
  if (flaggedEv.length > 0) {
    insights.push({
      icon: "🔋",
      title: "Set your region for accurate EV estimates",
      body: `${flaggedEv.length} of your EV trips used a national-average grid estimate because no region was set on your profile. Setting your actual region gives a more accurate figure.`,
      stat: null,
    });
  }

  return insights.slice(0, 6);
};
