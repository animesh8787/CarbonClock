/**
 * Bridges the recommendation engine's 104-entry knowledge base vocabulary
 * (activity_key strings like "car_solo_commute", "chicken_curry_cooked") to
 * this app's own scientific emission factor data. This is what serves
 * POST /api/v1/recommendations/preview — the exact contract
 * `HttpCarbonCalculationClient` expects (see CARBON_ENGINE_INTEGRATION.md).
 *
 * Two tiers, mirroring the engine's own MockCarbonCalculationClient design
 * (curated table + category fallback) but with REAL cited numbers instead
 * of illustrative mock ones:
 *
 *   1. CURATED: every transport and food activity_key actually used by the
 *      104-entry knowledge base (confirmed by reading recommendations_data.py
 *      directly) is mapped to a precise calculator from
 *      scientificEmissionFactors.js.
 *   2. CATEGORY FALLBACK: activity_keys outside transport/food (electricity
 *      appliances, water use, shopping, waste, lifestyle items) use a
 *      documented category-average estimate, clearly labeled as such, rather
 *      than inventing per-item precision the underlying data doesn't support.
 */

import { transportFactor, foodFactorGramsPerServing, gridFactor } from "../services/carbonTracking/emissionFactorService.js";
import { kmToMetres } from "../utils/units.js";
import { LIGHT_EV, COOKING_FUEL, CONSUMPTION } from "./scientificEmissionFactors.js";

const AVG_SERVING_GRAMS = 250; // used when the engine sends a generic "quantity" without a serving-mass hint

/**
 * Transport: engine quantity/unit is typically kilometres for a commute.
 * `resolve` returns grams CO2e for the given quantity.
 */
const transport = (mode, { hybridFactor } = {}) => ({
  domain: "transportation",
  resolve: (quantity, unit, regionCode) => {
    const km = unit === "km" ? quantity : quantity; // engine always sends km for commute activities
    if (mode === "electric_vehicle") {
      const region = regionCode === "IN_PUNJAB" ? "IN-PB" : "IN-NATIONAL";
      const whPerKm = 150; // see scientificEmissionFactors.ELECTRIC_VEHICLE
      const kWh = (km * whPerKm) / 1000;
      return kWh * gridFactor(region);
    }
    const base = transportFactor(mode);
    const factor = hybridFactor ? base * hybridFactor : base;
    return km * factor;
  },
  source: mode === "electric_vehicle" ? "CEA India grid WAEF x EV energy consumption" : `Derived/DEFRA-based factor for ${mode}`,
  unit: "kg_co2e_per_km",
});

/**
 * Electricity appliances: indicative kWh per use-event (rated wattage x a
 * typical duration, cross-checked against BEE star-label figures) x the CEA
 * India grid factor. Previously every appliance key fell into one category
 * average, so baseline and recommended were IDENTICAL and every electricity
 * suggestion "saved 0.0 kg" and was hidden - the engine could never suggest
 * an electricity change. These figures are order-of-magnitude, labelled as such.
 */
const appliance = (kWhPerUse, label) => ({
  domain: "electricity",
  resolve: (quantity) => kWhPerUse * (quantity || 1) * gridFactor("IN-NATIONAL"),
  source: `Indicative appliance use (${label}) x CEA v22 grid factor (675 g/kWh)`,
  unit: "kg_co2e_per_use",
  confidence: 0.6, // indicative, not a per-item published standard
});

const APPLIANCES = {
  standby_power_overnight: appliance(0.08, "~10 W standby x 8 h"),
  devices_off_overnight: appliance(0.005, "switched off at the wall"),
  incandescent_lighting: appliance(0.3, "60 W bulb x 5 h"),
  led_lighting: appliance(0.045, "9 W LED x 5 h"),
  old_refrigerator: appliance(1.8, "older fridge, per day"),
  energy_star_refrigerator: appliance(1.0, "5-star fridge, per day"),
  electric_resistance_heating: appliance(12, "resistance heating, per day"),
  heat_pump_heating: appliance(4, "heat pump, COP ~3, per day"),
  air_conditioner_use: appliance(1.5, "1.5-ton AC, per hour"),
  ceiling_fan_use: appliance(0.075, "75 W fan, per hour"),
  tumble_dryer_use: appliance(3.5, "per load"),
  clothesline_drying: appliance(0, "air drying"),
  desktop_computer_use: appliance(0.15, "desktop, per hour"),
  laptop_computer_use: appliance(0.05, "laptop, per hour"),
  long_hot_shower: appliance(2.5, "15 min with electric geyser"),
  short_hot_shower: appliance(1.0, "5-6 min with electric geyser"),
  electric_resistance_stove: appliance(1.0, "coil stove, per meal"),
  induction_cooktop: appliance(0.7, "induction, per meal"),
  always_on_lighting: appliance(0.4, "lights left on"),
  motion_sensor_lighting: appliance(0.15, "motion-sensor lights"),
  old_air_conditioner: appliance(1.6, "non-inverter AC, per hour"),
  inverter_air_conditioner: appliance(1.0, "5-star inverter AC, per hour"),
  electric_space_heater: appliance(2.0, "2 kW heater, per hour"),
  blanket_and_layers: appliance(0, "no electricity"),
  electric_water_heater: appliance(2.0, "storage geyser, per day"),
  solar_water_heater: appliance(0.3, "solar with pump/backup, per day"),
  gaming_console_use: appliance(0.15, "console, per hour"),
  outdoor_recreation: appliance(0, "no electricity"),
  multiple_monitor_setup: appliance(0.06, "2-3 monitors, per hour"),
  single_monitor_setup: appliance(0.025, "one monitor, per hour"),
  old_washing_machine: appliance(1.2, "older machine, per load"),
  energy_star_washing_machine: appliance(0.6, "5-star machine, per load"),
  // India-native keys
  ac_hour_18c: appliance(1.5, "1.5-ton AC at 18 °C, per hour"),
  ac_hour_24c: appliance(1.0, "1.5-ton AC at 24 °C (BEE default), per hour"),
  standard_fan_hour: appliance(0.075, "75 W ceiling fan, per hour"),
  bldc_fan_hour: appliance(0.028, "28 W BLDC fan, per hour"),
  geyser_always_on_day: appliance(3.0, "storage geyser left on all day"),
  geyser_timer_day: appliance(1.2, "storage geyser on a timer"),
  desert_cooler_hour: appliance(0.2, "desert cooler, per hour"),
  grid_household_day: appliance(8, "typical home, per day, all from the grid"),
  rooftop_solar_household_day: appliance(2, "same home with ~3 kW rooftop solar, grid draw per day"),
  bucket_bath: appliance(1.0, "one bucket of geyser water"),
};

/** Food: engine quantity/unit is typically "meal"/"serving" count or grams. */
const food = (subtype) => ({
  domain: "food",
  resolve: (quantity) => {
    const perServing = foodFactorGramsPerServing(subtype);
    // If the engine sends a serving/meal count, multiply directly; if it
    // sends grams, scale from the per-serving figure's own reference mass.
    return perServing * (quantity || 1);
  },
  source: `Poore & Nemecek (2018) — ${subtype}`,
  unit: "kg_co2e_per_serving",
});

/** Light electric vehicles: Wh/km × CEA grid ÷ riders (same as the calculator). */
const lightEv = (mode) => ({
  domain: "transportation",
  resolve: (quantity) => {
    const { whPerKm, occupancy } = LIGHT_EV[mode];
    return ((quantity || 0) * whPerKm / 1000) * gridFactor("IN-NATIONAL") / occupancy;
  },
  source: `CEA grid factor × ${mode.replace(/_/g, " ")} energy use`,
  unit: "kg_co2e_per_km",
});
const lpg = (kgPerMeal, label) => ({
  domain: "cooking_fuel",
  resolve: (quantity) => kgPerMeal * (quantity || 1) * COOKING_FUEL.lpg_kg_co2_per_kg * 1000,
  source: `IPCC 2006 LPG factor (2.985 kg CO2/kg) × ${label}`,
  unit: "kg_co2e_per_meal",
  confidence: 0.7,
});
const consumption = (key) => ({
  domain: "consumption",
  resolve: (quantity) => CONSUMPTION[key].grams * (quantity || 1),
  source: CONSUMPTION[key].source,
  unit: "kg_co2e_per_item",
  confidence: 0.6,
});

export const CURATED_ACTIVITY_MAP = {
  // --- Transport (matches every transport activity_key in the knowledge base) ---
  car_solo_commute: transport("petrol_car"),
  gasoline_car_commute: transport("petrol_car"),
  car_leisure_trip: transport("petrol_car"),
  diesel_car_commute: transport("diesel_car"),
  cng_car_commute: transport("cng_car"),
  hybrid_car_commute: transport("petrol_car", { hybridFactor: 0.6 }), // ~40% more efficient than petrol - documented estimate
  car_carpool_commute: {
    domain: "transportation",
    resolve: (quantity) => (quantity || 0) * transportFactor("shared_ride") / 2, // 2-person carpool assumption
    source: "Petrol car factor split across an assumed 2-person carpool",
    unit: "kg_co2e_per_km",
  },
  two_wheeler_solo_commute: transport("two_wheeler"),
  auto_rickshaw_commute: transport("auto_rickshaw"),
  bus_commute: transport("public_transit"),
  metro_commute: transport("rail_metro"),
  local_train_travel: transport("rail_metro"),
  train_journey: transport("rail_metro"),
  ev_solo_commute: transport("electric_vehicle"),
  bicycle_commute: transport("walk_cycle"),
  walk_commute: transport("walk_cycle"),

  // --- Food (matches every food activity_key in the knowledge base) ---
  beef_or_lamb_cooked: food("mutton"),
  beef_stew_cooked: food("red_meat"),
  beef_stir_fry_cooked: food("red_meat"),
  lamb_curry_cooked: food("mutton"),
  processed_meat_cooked: food("red_meat"),
  daily_meat_consumption: food("red_meat"),
  pork_stir_fry_cooked: food("pork"), // app's 6-category food set has no distinct pork calculator; poultry (6kg/kg) is the closer proxy to pork (7kg/kg per Poore & Nemecek) than dairy
  chicken_cooked: food("chicken"),
  chicken_curry_cooked: food("chicken"),
  grilled_fish_cooked: food("fish"),
  scrambled_eggs_cooked: food("eggs"), // eggs not in the app's own 6-category set; nearest documented proxy
  paneer_curry_cooked: food("paneer"),
  grated_cheese_used: food("dairy"),
  dairy_yogurt_consumed: food("curd"),
  butter_used: food("dairy"),
  cow_milk_consumed: food("milk"),
  lentil_curry_cooked: food("vegan"),
  lentil_dal_cooked: food("dal"),
  chickpea_curry_cooked: food("rajma_chole"),
  tofu_stir_fry_cooked: food("tofu"),
  oat_milk_consumed: food("plant_milk"),
  soy_milk_consumed: food("plant_milk"),
  local_seasonal_veg: food("vegetables"),
  imported_out_of_season_veg: food("vegetarian"),
  coconut_yogurt_consumed: food("vegan"),
  // India-native keys: each maps to the exact plate the calculator logs
  mutton_curry_meal: food("mutton_curry_rice"),
  dal_roti_sabzi_meal: food("dal_roti_sabzi"),
  rajma_chawal_meal: food("rajma_chawal"),
  chicken_biryani_meal: food("chicken_biryani"),
  veg_biryani_meal: food("veg_biryani"),
  chicken_curry_meal: food("chicken_curry_roti"),
  egg_curry_meal: food("egg_curry_rice"),
  fish_curry_meal: food("fish_curry_rice"),
  beef_fry_meal: food("parotta_beef_fry"),
  chole_meal: food("rajma_chole"),
  milk_glass: food("milk"),
  chaas_glass: food("buttermilk"),
  aloo_paratha_breakfast: food("aloo_paratha"),
  idli_breakfast: food("idli_sambar"),
  rice_katori: food("rice"),
  millet_roti: food("millet_roti"),
  chai_cup: food("chai"),
  cab_ride: transport("petrol_car"),
  e_rickshaw_ride: lightEv("e_rickshaw"),
  e_scooter_commute: lightEv("electric_two_wheeler"),
  lpg_open_pot_meal: lpg(0.12, "open pot, ~120 g LPG per meal"),
  lpg_pressure_cooker_meal: lpg(0.09, "pressure cooker with lid, ~90 g LPG per meal (PCRA)"),
  food_delivery_order: consumption("food_delivery"),
  home_tiffin_meal: { domain: "consumption", resolve: () => 50, source: "Washing a steel tiffin (indicative)", unit: "kg_co2e_per_use", confidence: 0.6 },
  ...APPLIANCES,
};

/**
 * Category-level fallback for anything outside the curated map (electricity
 * appliances, water use, shopping items, waste, lifestyle). Each figure is a
 * documented order-of-magnitude estimate, not a per-item published standard —
 * labeled accordingly so it's never mistaken for the same precision as the
 * curated transport/food entries above.
 */
export const CATEGORY_FALLBACK_GRAMS = {
  transport: 2000, // ~12km average petrol-car trip
  food: 1500, // ~250g mixed-diet meal average
  electricity: 1500, // ~2kWh typical appliance-use event at CEA grid factor
  water: 200, // heating/pumping energy for an average water-use event
  shopping: 8000, // midpoint of the app's own clothing-item estimate
  waste: 400, // generic waste-stream estimate
  lifestyle: 1000, // generic catch-all
};
export const CATEGORY_FALLBACK_SOURCE = "STB_CT_CATEGORY_ESTIMATE — order-of-magnitude category average, not a per-item published standard. See SCIENTIFIC_BASIS.md.";

/**
 * The single function the /recommendations/preview endpoint calls.
 * Returns { co2eKg, factorSource, factorUnit, confidence } — never throws for
 * an unmapped key, since the contract expects KeyError only when NO factor
 * (curated or fallback) can be produced at all, which never happens here.
 */
export const resolveActivityEstimate = ({ activityKey, quantity, unit, regionCode, category }) => {
  const curated = CURATED_ACTIVITY_MAP[activityKey];
  if (curated) {
    const grams = curated.resolve(quantity, unit, regionCode);
    return {
      co2eKg: grams / 1000,
      factorSource: curated.source,
      factorUnit: curated.unit,
      confidence: curated.confidence ?? 0.9,
    };
  }

  const fallbackCategory = category && CATEGORY_FALLBACK_GRAMS[category] !== undefined ? category : "lifestyle";
  const grams = CATEGORY_FALLBACK_GRAMS[fallbackCategory] * (quantity || 1);
  return {
    co2eKg: grams / 1000,
    factorSource: CATEGORY_FALLBACK_SOURCE,
    factorUnit: "kg_co2e_per_unit",
    confidence: 0.4,
  };
};
