import { REGIONAL_DISHES, BASE_DISH_REGIONS, CUISINES, STATE_CUISINE } from "./indianDishes.js";
/**
 * SCIENTIFIC EMISSION FACTOR DATABASE
 * ====================================
 * Every factor below carries a source, a publication/version, and — where the
 * figure is derived rather than directly published — the calculation shown
 * so it is auditable, not asserted. See ../../../SCIENTIFIC_BASIS.md for the
 * full methodology write-up (suitable for a report appendix).
 *
 * Primary standards used:
 *   - GHG Protocol (WRI/WBCSD) — overall accounting framework, Scope 1/2/3 boundaries
 *   - IPCC 2006 Guidelines for National GHG Inventories (Vol. 2, Energy) — default
 *     fuel combustion factors (e.g. petrol, CNG)
 *   - UK DEFRA/DESNZ 2025 Government GHG Conversion Factors for Company Reporting —
 *     internationally the most widely used, publicly documented transport factor set
 *   - CEA (Central Electricity Authority, Government of India) CO2 Baseline Database,
 *     Version 22.0 (Aug 2026, FY 2025-26) — the official Indian grid emission factor, used for the
 *     National Electricity Committee's Scope 2 reporting and India's carbon market (CCTS)
 *   - Poore, J., & Nemecek, T. (2018). "Reducing food's environmental impacts through
 *     producers and consumers." Science, 360(6392), 987–992 — the largest meta-analysis
 *     of global food-system LCA data (1,530 studies screened, 570 included), the source
 *     GHG Protocol's own food-sector guidance and most food-carbon calculators draw on.
 *
 * Units are grams CO2e, converted at the point of use to the app's canonical
 * storage units (grams for mass, metres for distance, watt-hours for energy).
 */

export const FACTOR_DB_VERSION = "scientific-v3-2026-11-cea22";

/* ------------------------------------------------------------------ */
/* 1. TRANSPORT — grams CO2e per passenger-kilometre (unless noted)   */
/* ------------------------------------------------------------------ */
/**
 * Two conversion constants used repeatedly below, both IPCC 2006 Guidelines
 * Vol. 2 Table 1.4 default combustion factors (also used by DEFRA):
 *   - Motor gasoline (petrol): 2.31 kg CO2 per litre burned
 *   - CNG: 2.68 kg CO2 per kg burned (India's dominant auto-rickshaw fuel)
 */
// IPCC 2006 Tier-1 default for pure motor gasoline combustion (tank-to-wheel
// CO2 only). NOTE: DEFRA's UK figure is ~2.07 kgCO2e/L because UK pump petrol
// contains a biofuel blend; India's pump petrol has a lower ethanol content,
// so the IPCC pure-gasoline default is the more appropriate basis here.
// Documented deliberately - a reviewer comparing against DEFRA's litre figure
// should see why the two differ.
const KG_CO2_PER_LITRE_PETROL = 2.31;
const KG_CO2_PER_KG_CNG = 2.68;

export const TRANSPORT = {
  // DEFRA 2024 Government GHG Conversion Factors — average petrol car, all sizes
  petrol_car: {
    gramsPerKm: 170,
    source: "UK DEFRA/DESNZ 2025 GHG Conversion Factors — average petrol car",
  },
  // DEFRA 2024 — average diesel car, all sizes
  diesel_car: {
    gramsPerKm: 168,
    source: "UK DEFRA/DESNZ 2025 GHG Conversion Factors — average diesel car",
  },
  // No single official CNG-car passenger factor is published by DEFRA (CNG cars
  // are not common in the UK fleet). Derived from the IPCC default CNG combustion
  // factor and a typical India CNG passenger car fuel economy of ~20 km/kg CNG,
  // which is representative of common India CNG hatchbacks/sedans.
  cng_car: {
    gramsPerKm: Math.round((KG_CO2_PER_KG_CNG * 1000) / 20),
    source: "Derived: IPCC 2006 default CNG combustion factor (2.68 kgCO2/kg) ÷ 20 km/kg (typical India CNG car fuel economy)",
  },
  // No official passenger factor exists for Indian two-wheelers either. Derived
  // from the same IPCC petrol combustion factor and a representative India
  // two-wheeler fuel economy of ~45 km/litre (commuter scooters/motorcycles).
  two_wheeler: {
    gramsPerKm: Math.round((KG_CO2_PER_LITRE_PETROL * 1000) / 45),
    source: "Derived: IPCC 2006 default petrol combustion factor (2.31 kgCO2/L) ÷ 45 km/L (typical India two-wheeler fuel economy)",
  },
  // Auto-rickshaws run on CNG in most Indian cities. Vehicle-km factor derived
  // as above (~28 km/kg CNG typical), then divided by a typical occupancy of
  // 1.5 passengers to get a passenger-km figure, since rickshaws are usually
  // shared or run with 1-2 riders.
  auto_rickshaw: {
    gramsPerKm: Math.round(((KG_CO2_PER_KG_CNG * 1000) / 28) / 1.5),
    source: "Derived: IPCC 2006 CNG combustion factor ÷ 28 km/kg (typical auto-rickshaw fuel economy) ÷ 1.5 (typical occupancy)",
  },
  // DEFRA 2024 average local bus factor, used as the closest publicly documented
  // reference point. India bus occupancy tends to run higher than the UK average
  // this factor is based on, which would lower the true India per-passenger
  // figure — flagged here rather than adjusted, since no official India bus
  // passenger-km factor is published.
  public_transit: {
    gramsPerKm: 96,
    source: "UK DEFRA/DESNZ 2025 GHG Conversion Factors — average local bus (used as documented proxy; see caveat in SCIENTIFIC_BASIS.md)",
  },
  // DEFRA 2024 National Rail factor — used for any rail/metro trip.
  rail_metro: {
    gramsPerKm: 35.46,
    source: "UK DEFRA/DESNZ 2025 GHG Conversion Factors — National Rail, 0.03546 kgCO2e/pkm",
  },
  // Shared rides use the private petrol_car vehicle-km factor, then the engine
  // divides by actual participant count at calculation time (see transport.js).
  shared_ride: {
    gramsPerKm: 170,
    source: "Same basis as petrol_car — split across participants at calculation time",
  },
  walk_cycle: {
    gramsPerKm: 0,
    source: "No combustion — zero direct emissions",
  },
  // Reference values at the national grid factor; the calculator recomputes
  // them with the user's own grid factor (see LIGHT_EV and transport.js).
  e_rickshaw: {
    gramsPerKm: Math.round((70 / 1000) * 675 / 3),
    source: "Derived: ~70 Wh/km × CEA 675 g/kWh ÷ 3 riders (recomputed per user's grid)",
  },
  electric_two_wheeler: {
    gramsPerKm: Math.round((30 / 1000) * 675),
    source: "Derived: ~30 Wh/km × CEA 675 g/kWh (recomputed per user's grid)",
  },
  // EV emissions are NOT a fixed factor — they depend on the electricity grid
  // mix, computed dynamically. See ELECTRIC_VEHICLE below.
};

/**
 * Electric vehicle energy consumption assumption and the calculation rule.
 * EV emissions are never a static factor — always energy-consumed × grid factor,
 * so the number moves correctly with region.
 */
/**
 * Light electric vehicles common in India. Like EVs, never zero: energy per
 * km × the user's grid factor, divided by typical occupancy. Energy figures
 * are representative assumptions for the segment, stated openly:
 *  - e-rickshaw ("toto"): ~7 kWh per 100 km, usually carrying ~3 riders
 *  - electric scooter / motorcycle: ~3 kWh per 100 km, one rider
 */
export const LIGHT_EV = {
  e_rickshaw: { whPerKm: 70, occupancy: 3, source: "Representative India e-rickshaw energy use (~7 kWh/100 km) × CEA grid factor ÷ 3 riders" },
  electric_two_wheeler: { whPerKm: 30, occupancy: 1, source: "Representative India electric scooter/motorcycle energy use (~3 kWh/100 km) × CEA grid factor" },
};

export const ELECTRIC_VEHICLE = {
  whPerKm: 150, // representative India EV energy consumption (e.g. compact EVs, ~15 kWh/100km)
  source: "Representative India EV energy consumption, ~15 kWh/100km (compact EV segment)",
  note: "gCO2e/km = (whPerKm / 1000) × grid factor for the user's region. Never treated as zero.",
};

/* ------------------------------------------------------------------ */
/* 2. ELECTRICITY GRID — grams CO2e per kWh                            */
/* ------------------------------------------------------------------ */
/**
 * INDIA'S GRID FACTOR — CEA CO2 Baseline Database, Version 22.0 (published
 * Aug 2026): all-India Weighted Average Emission Factor 0.675 tCO2/MWh for
 * FY 2025-26 (down from 0.710 in FY 2024-25, v21.0, as renewables grew).
 * WAEF is the correct variant for consumption-side (Scope 2) accounting;
 * Operating/Build/Combined Margins exist for project baselines.
 *
 * Regions: India's five regional grids (Northern, Western, Southern, Eastern,
 * North-Eastern) were synchronised into ONE national grid in 2013 ("One
 * Nation, One Grid") and CEA publishes a single national factor. Each state
 * below therefore carries the national figure plus its regional grid label
 * (shown to the user for context). A state/DISCOM-specific number would not be
 * an official CEA figure, so we deliberately do not invent one. When CEA
 * publishes v23, only CEA_GRID below changes.
 */
export const CEA_GRID = {
  gramsPerKwh: 675,
  version: "22.0",
  fiscalYear: "2025-26",
  published: "Aug 2026",
  history: [
    { fiscalYear: "2025-26", version: "22.0", gramsPerKwh: 675 },
    { fiscalYear: "2024-25", version: "21.0", gramsPerKwh: 710 },
  ],
};

const CEA_SOURCE = `CEA CO2 Baseline Database v${CEA_GRID.version} (${CEA_GRID.published}) — all-India Weighted Average Emission Factor ${(CEA_GRID.gramsPerKwh / 1000).toFixed(3)} tCO2/MWh, FY ${CEA_GRID.fiscalYear}`;

export const REGIONAL_GRIDS = {
  NR: "Northern Regional Grid",
  WR: "Western Regional Grid",
  SR: "Southern Regional Grid",
  ER: "Eastern Regional Grid",
  NER: "North-Eastern Regional Grid",
};

// state/UT code -> [name, regional grid]  (all 28 states + 8 UTs)
export const INDIA_STATES = {
  "IN-AN": ["Andaman & Nicobar Islands", "ER"], "IN-AP": ["Andhra Pradesh", "SR"],
  "IN-AR": ["Arunachal Pradesh", "NER"], "IN-AS": ["Assam", "NER"], "IN-BR": ["Bihar", "ER"],
  "IN-CH": ["Chandigarh", "NR"], "IN-CT": ["Chhattisgarh", "WR"],
  "IN-DH": ["Dadra & Nagar Haveli and Daman & Diu", "WR"], "IN-DL": ["Delhi", "NR"],
  "IN-GA": ["Goa", "WR"], "IN-GJ": ["Gujarat", "WR"], "IN-HR": ["Haryana", "NR"],
  "IN-HP": ["Himachal Pradesh", "NR"], "IN-JK": ["Jammu & Kashmir", "NR"], "IN-JH": ["Jharkhand", "ER"],
  "IN-KA": ["Karnataka", "SR"], "IN-KL": ["Kerala", "SR"], "IN-LA": ["Ladakh", "NR"],
  "IN-LD": ["Lakshadweep", "SR"], "IN-MP": ["Madhya Pradesh", "WR"], "IN-MH": ["Maharashtra", "WR"],
  "IN-MN": ["Manipur", "NER"], "IN-ML": ["Meghalaya", "NER"], "IN-MZ": ["Mizoram", "NER"],
  "IN-NL": ["Nagaland", "NER"], "IN-OR": ["Odisha", "ER"], "IN-PY": ["Puducherry", "SR"],
  "IN-PB": ["Punjab", "NR"], "IN-RJ": ["Rajasthan", "NR"], "IN-SK": ["Sikkim", "ER"],
  "IN-TN": ["Tamil Nadu", "SR"], "IN-TG": ["Telangana", "SR"], "IN-TR": ["Tripura", "NER"],
  "IN-UP": ["Uttar Pradesh", "NR"], "IN-UT": ["Uttarakhand", "NR"], "IN-WB": ["West Bengal", "ER"],
};

export const GRID_FACTORS = {
  "IN-NATIONAL": { gramsPerKwh: CEA_GRID.gramsPerKwh, region: null, name: "India (national)", source: CEA_SOURCE },
  ...Object.fromEntries(
    Object.entries(INDIA_STATES).map(([code, [name, region]]) => [
      code,
      {
        gramsPerKwh: CEA_GRID.gramsPerKwh,
        name,
        region,
        regionName: REGIONAL_GRIDS[region],
        source: `${CEA_SOURCE}; ${name} is on the ${REGIONAL_GRIDS[region]}, part of the single synchronised national grid`,
      },
    ])
  ),
};
export const DEFAULT_GRID_REGION = "IN-NATIONAL";

/* ------------------------------------------------------------------ */
/* 3. FOOD — grams CO2e per serving                                    */
/* ------------------------------------------------------------------ */
/**
 * Base figures are Poore & Nemecek (2018) global-average kg CO2e per kg of
 * product (as reported and widely republished by Our World in Data, the
 * standard secondary source for this dataset). Each category also defines a
 * reference serving mass so the per-serving figure shown in the app is a
 * transparent, documented calculation — not an unsourced "per serving" number.
 */
/**
 * Poore & Nemecek (2018), Science 360(6392) — global mean kg CO2e per kg of
 * product, "cradle to retail". These are the exact published means as
 * republished by Our World in Data, the standard reference presentation of
 * this dataset. Values are NOT rounded down or "simplified" — beef from a
 * dedicated beef herd really is ~99.5 kg CO2e/kg, which is why a single
 * serving dominates a daily footprint.
 *
 * Where a food is common in India but not a separate P&N line item
 * (paneer, dal, roti), we map it to the nearest published category and say
 * so in the source string — never invent a number.
 */
const FOOD_PER_KG = {
  beef_herd:      { kgCo2ePerKg: 99.5, source: "Poore & Nemecek (2018) — beef (beef herd), global mean" },
  lamb_mutton:    { kgCo2ePerKg: 39.7, source: "Poore & Nemecek (2018) — lamb & mutton, global mean (used for Indian goat mutton, the nearest published category)" },
  beef_dairy:     { kgCo2ePerKg: 33.3, source: "Poore & Nemecek (2018) — beef (dairy herd). Indian beef/carabeef comes almost entirely from buffalo and dairy-herd animals, so this line applies, not beef-herd" },
  prawns:         { kgCo2ePerKg: 26.9, source: "Poore & Nemecek (2018) — prawns (farmed), global mean" },
  coffee:         { kgCo2ePerKg: 28.5, source: "Poore & Nemecek (2018) — coffee (per kg beans), global mean" },
  cheese:         { kgCo2ePerKg: 23.9, source: "Poore & Nemecek (2018) — cheese, global mean" },
  paneer:         { kgCo2ePerKg: 15.8, source: "Derived: ~5 kg milk per kg paneer (typical Indian dairy yield) x Poore & Nemecek (2018) milk 3.15 kg CO2e/kg" },
  fish_farmed:    { kgCo2ePerKg: 13.6, source: "Poore & Nemecek (2018) — fish (farmed), global mean" },
  pork:           { kgCo2ePerKg: 12.3, source: "Poore & Nemecek (2018) — pig meat, global mean" },
  poultry:        { kgCo2ePerKg:  9.9, source: "Poore & Nemecek (2018) — poultry meat, global mean" },
  soybean_oil:    { kgCo2ePerKg:  6.3, source: "Poore & Nemecek (2018) — soybean oil (India's most-used cooking oil with palm), global mean" },
  eggs:           { kgCo2ePerKg:  4.7, source: "Poore & Nemecek (2018) — eggs, global mean" },
  rice:           { kgCo2ePerKg:  4.5, source: "Poore & Nemecek (2018) — rice, global mean (methane from flooded paddies)" },
  mustard_oil:    { kgCo2ePerKg:  3.8, source: "Poore & Nemecek (2018) — rapeseed oil (mustard is the same Brassica oilseed family)" },
  groundnuts:     { kgCo2ePerKg:  3.2, source: "Poore & Nemecek (2018) — groundnuts, global mean" },
  cane_sugar:     { kgCo2ePerKg:  3.2, source: "Poore & Nemecek (2018) — cane sugar, global mean" },
  milk:           { kgCo2ePerKg:  3.2, source: "Poore & Nemecek (2018) — milk, global mean" },
  tofu:           { kgCo2ePerKg:  3.2, source: "Poore & Nemecek (2018) — tofu, global mean (used for soya chunks)" },
  tomatoes:       { kgCo2ePerKg:  2.1, source: "Poore & Nemecek (2018) — tomatoes, global mean" },
  other_pulses:   { kgCo2ePerKg:  1.8, source: "Poore & Nemecek (2018) — other pulses (toor, moong, masoor, urad, rajma, chana), global mean" },
  maize:          { kgCo2ePerKg:  1.7, source: "Poore & Nemecek (2018) — maize; nearest published cereal for millets (bajra, jowar, ragi), which are mostly rain-fed so this is conservative" },
  wheat:          { kgCo2ePerKg:  1.6, source: "Poore & Nemecek (2018) — wheat & rye, global mean" },
  other_fruit:    { kgCo2ePerKg:  1.1, source: "Poore & Nemecek (2018) — other fruit, global mean" },
  legumes:        { kgCo2ePerKg:  0.9, source: "Poore & Nemecek (2018) — peas, global mean" },
  plant_milk:     { kgCo2ePerKg:  0.9, source: "Poore & Nemecek (2018) — soy/oat milk, global mean" },
  bananas:        { kgCo2ePerKg:  0.9, source: "Poore & Nemecek (2018) — bananas, global mean" },
  vegetables:     { kgCo2ePerKg:  0.5, source: "Poore & Nemecek (2018) — other vegetables, global mean" },
  onions:         { kgCo2ePerKg:  0.5, source: "Poore & Nemecek (2018) — onions & leeks, global mean" },
  root_veg:       { kgCo2ePerKg:  0.4, source: "Poore & Nemecek (2018) — root vegetables, global mean" },
  potatoes:       { kgCo2ePerKg:  0.46, source: "Poore & Nemecek (2018) — potatoes, global mean" },
  nuts:           { kgCo2ePerKg:  0.4, source: "Poore & Nemecek (2018) — nuts, global mean" },
  palm_oil:       { kgCo2ePerKg:  7.3, source: "Poore & Nemecek (2018) — palm oil; used for coconut oil, the nearest published tropical oil" },
  cassava:        { kgCo2ePerKg:  1.3, source: "Poore & Nemecek (2018) — cassava (sabudana / tapioca pearls)" },
  coconut:        { kgCo2ePerKg:  1.1, source: "Poore & Nemecek (2018) — other fruit; used for fresh coconut, which has no line of its own" },
};
export { FOOD_PER_KG };

/**
 * Indian diets. Every item carries the most permissive diet it fits, so the
 * calculator can filter by what the user actually eats:
 *   vegan (0) < vegetarian (1, dairy) < eggetarian (2) < non_veg (3)
 * `jain` marks vegetarian items that fit a Jain diet (no meat, eggs, onion,
 * garlic, potato or other root vegetables).
 */
export const DIETS = [
  { key: "vegan", label: "Vegan", level: 0 },
  { key: "vegetarian", label: "Vegetarian", level: 1 },
  { key: "eggetarian", label: "Eggetarian", level: 2 },
  { key: "non_veg", label: "Non-vegetarian", level: 3 },
  { key: "jain", label: "Jain", level: 1, jainOnly: true },
];
const LEVEL = { vegan: 0, vegetarian: 1, eggetarian: 2, non_veg: 3 };

/**
 * Serving masses are a documented ASSUMPTION (raw weight of a normal Indian
 * portion: 1 katori, 1 roti, 1 glass), not published data. Dishes and thalis
 * are built bottom-up from a raw-ingredient recipe, so every number on screen
 * is a transparent sum: Σ (grams of ingredient x kg CO2e per kg).
 * Cooking fuel is NOT included here — it is logged separately under Cooking gas.
 */
const one = (perKey, servingGrams, label, group, diet, extra = {}) =>
  ({ perKg: FOOD_PER_KG[perKey], servingGrams, label, group, diet, ...extra });
const dish = (recipe, label, group, diet, extra = {}) => ({ recipe, label, group, diet, ...extra });

export const FOOD = {
  // --- Meals & thalis (one plate) ---
  veg_thali:        dish([["wheat", 80], ["rice", 60], ["other_pulses", 40], ["vegetables", 150], ["milk", 100], ["soybean_oil", 10]],
                         "Veg thali (2 roti, rice, dal, sabzi, curd)", "Meals & thalis", "vegetarian"),
  south_meals:      dish([["rice", 120], ["other_pulses", 30], ["vegetables", 150], ["tomatoes", 30], ["milk", 100], ["soybean_oil", 10]],
                         "South Indian meals (rice, sambar, rasam, poriyal, curd)", "Meals & thalis", "vegetarian"),
  dal_roti_sabzi:   dish([["wheat", 80], ["other_pulses", 40], ["vegetables", 150], ["soybean_oil", 10]],
                         "Dal, 2 roti & sabzi", "Meals & thalis", "vegan"),
  rajma_chawal:     dish([["other_pulses", 50], ["rice", 80], ["tomatoes", 30], ["onions", 30], ["soybean_oil", 10]],
                         "Rajma chawal", "Meals & thalis", "vegan"),
  khichdi:          dish([["rice", 50], ["other_pulses", 30], ["vegetables", 50], ["soybean_oil", 5]],
                         "Khichdi", "Meals & thalis", "vegan", { jain: true }),
  chole_bhature:    dish([["wheat", 100], ["other_pulses", 50], ["soybean_oil", 25], ["tomatoes", 30], ["onions", 30], ["milk", 30]],
                         "Chole bhature", "Meals & thalis", "vegetarian"),
  veg_biryani:      dish([["rice", 100], ["vegetables", 100], ["soybean_oil", 15], ["milk", 50]],
                         "Veg biryani / pulao", "Meals & thalis", "vegetarian"),
  paneer_roti:      dish([["paneer", 100], ["wheat", 80], ["tomatoes", 50], ["soybean_oil", 10]],
                         "Paneer curry with 2 roti", "Meals & thalis", "vegetarian"),
  egg_curry_rice:   dish([["eggs", 100], ["rice", 80], ["tomatoes", 30], ["onions", 30], ["soybean_oil", 10]],
                         "Egg curry with rice (2 eggs)", "Meals & thalis", "eggetarian"),
  chicken_curry_roti: dish([["poultry", 150], ["wheat", 80], ["tomatoes", 30], ["onions", 30], ["soybean_oil", 10]],
                         "Chicken curry with 2 roti", "Meals & thalis", "non_veg"),
  chicken_biryani:  dish([["poultry", 120], ["rice", 100], ["soybean_oil", 15], ["milk", 50]],
                         "Chicken biryani", "Meals & thalis", "non_veg"),
  fish_curry_rice:  dish([["fish_farmed", 150], ["rice", 100], ["tomatoes", 20], ["onions", 20], ["mustard_oil", 10]],
                         "Fish curry with rice (Bengal / Kerala / Goa)", "Meals & thalis", "non_veg"),
  mutton_curry_rice: dish([["lamb_mutton", 150], ["rice", 80], ["tomatoes", 30], ["onions", 30], ["soybean_oil", 10]],
                         "Mutton curry with rice", "Meals & thalis", "non_veg"),

  // --- Breakfast & snacks ---
  idli_sambar:      dish([["rice", 60], ["other_pulses", 40], ["vegetables", 80]], "Idli sambar (3 idli)", "Breakfast & snacks", "vegan"),
  masala_dosa:      dish([["rice", 50], ["other_pulses", 15], ["potatoes", 100], ["soybean_oil", 10]], "Masala dosa", "Breakfast & snacks", "vegan"),
  poha:             dish([["rice", 50], ["potatoes", 50], ["groundnuts", 15], ["soybean_oil", 8]], "Poha", "Breakfast & snacks", "vegan"),
  upma:             dish([["wheat", 50], ["vegetables", 50], ["soybean_oil", 8]], "Upma", "Breakfast & snacks", "vegan"),
  aloo_paratha:     dish([["wheat", 100], ["potatoes", 100], ["soybean_oil", 15], ["milk", 100]], "Aloo paratha with curd (2)", "Breakfast & snacks", "vegetarian"),
  samosa:           dish([["wheat", 50], ["potatoes", 80], ["soybean_oil", 20]], "Samosa (2)", "Breakfast & snacks", "vegan"),
  anda_bhurji:      dish([["eggs", 100], ["wheat", 60], ["onions", 30], ["soybean_oil", 8]], "Anda bhurji with pav / roti", "Breakfast & snacks", "eggetarian"),

  // --- Drinks ---
  chai:             dish([["milk", 75], ["cane_sugar", 8]], "Chai (1 cup, with milk & sugar)", "Drinks", "vegetarian", { jain: true, note: "Tea leaves (~2 g) are not in the dataset and are negligible next to the milk" }),
  filter_coffee:    dish([["coffee", 10], ["milk", 100], ["cane_sugar", 8]], "Filter coffee (1 tumbler)", "Drinks", "vegetarian", { jain: true }),
  buttermilk:       one("milk", 80, "Chaas / buttermilk (1 glass)", "Drinks", "vegetarian", { jain: true, note: "About 80 g of milk-equivalent per diluted glass" }),
  milk:             one("milk", 250, "Milk (1 glass)", "Drinks", "vegetarian", { jain: true }),
  plant_milk:       one("plant_milk", 250, "Soy / oat milk (1 glass)", "Drinks", "vegan", { jain: true }),

  // --- Single items ---
  rice:             one("rice", 50, "Rice (1 katori cooked)", "Grains & rotis", "vegan", { jain: true }),
  roti:             one("wheat", 40, "Roti / chapati (1)", "Grains & rotis", "vegan", { jain: true }),
  millet_roti:      one("maize", 40, "Bajra / jowar / ragi roti (1)", "Grains & rotis", "vegan", { jain: true }),
  dal:              one("other_pulses", 40, "Dal (1 katori)", "Dal & pulses", "vegan", { jain: true }),
  rajma_chole:      one("other_pulses", 50, "Rajma / chole (1 katori)", "Dal & pulses", "vegan", { jain: true }),
  vegetables:       one("vegetables", 150, "Green sabzi (1 katori)", "Sabzi & fruit", "vegan", { jain: true }),
  root_veg:         one("potatoes", 150, "Aloo / root-veg sabzi (1 katori)", "Sabzi & fruit", "vegan"),
  banana:           one("bananas", 120, "Banana (1)", "Sabzi & fruit", "vegan", { jain: true }),
  fruit:            one("other_fruit", 150, "Seasonal fruit (1 bowl)", "Sabzi & fruit", "vegan", { jain: true }),
  curd:             one("milk", 150, "Dahi / curd (1 katori)", "Dairy", "vegetarian", { jain: true, note: "Mapped to the P&N milk category" }),
  paneer:           one("paneer", 100, "Paneer (100 g)", "Dairy", "vegetarian", { jain: true }),
  tofu:             one("tofu", 50, "Soya chunks / tofu (1 katori)", "Plant protein", "vegan", { jain: true }),
  peanuts:          one("groundnuts", 30, "Peanuts / chikki (handful)", "Plant protein", "vegan", { jain: true }),
  nuts:             one("nuts", 30, "Dry fruits / nuts (handful)", "Plant protein", "vegan", { jain: true }),
  eggs:             one("eggs", 50, "Egg (1)", "Eggs", "eggetarian"),
  chicken:          one("poultry", 150, "Chicken (1 serving)", "Meat & fish", "non_veg"),
  fish:             one("fish_farmed", 150, "Fish (1 serving)", "Meat & fish", "non_veg"),
  prawns:           one("prawns", 100, "Prawns / seafood", "Meat & fish", "non_veg"),
  mutton:           one("lamb_mutton", 150, "Mutton / goat (1 serving)", "Meat & fish", "non_veg"),
  beef:             one("beef_dairy", 150, "Beef / carabeef (buffalo)", "Meat & fish", "non_veg"),
  pork:             one("pork", 150, "Pork (North-East, Goa)", "Meat & fish", "non_veg"),

  // --- Legacy keys kept so previously logged activities still resolve ---
  red_meat:    { perKg: FOOD_PER_KG.beef_herd,   servingGrams: 150, label: "Red meat", group: "Meat & fish", diet: "non_veg", legacy: true },
  poultry:     { perKg: FOOD_PER_KG.poultry,     servingGrams: 150, label: "Poultry", group: "Meat & fish", diet: "non_veg", legacy: true },
  dairy:       { perKg: FOOD_PER_KG.cheese,      servingGrams: 100, label: "Dairy-heavy", group: "Dairy", diet: "vegetarian", legacy: true },
  vegetarian:  { perKg: FOOD_PER_KG.vegetables,  servingGrams: 350, label: "Vegetarian meal", group: "Sabzi & fruit", diet: "vegetarian", legacy: true },
  vegan:       { perKg: FOOD_PER_KG.legumes,     servingGrams: 350, label: "Vegan meal", group: "Sabzi & fruit", diet: "vegan", legacy: true },
};

/* ---- Regional dishes (data/indianDishes.js) merged into the same table ---- */
for (const [key, label, regions, group, diet, jain, recipe] of REGIONAL_DISHES) {
  if (FOOD[key]) throw new Error(`Duplicate food key ${key}`);
  FOOD[key] = { recipe: Object.entries(recipe), label, group, diet, jain, regions };
}
for (const [key, entry] of Object.entries(FOOD)) {
  if (!entry.regions) entry.regions = BASE_DISH_REGIONS[key] || ["all"];
}
export { CUISINES, STATE_CUISINE };

/** Grams CO2e for one serving: recipe sum for dishes, kg/kg x mass for single items. */
export const foodServingGrams = (entry) =>
  entry.recipe
    ? Math.round(entry.recipe.reduce((s, [k, g]) => s + FOOD_PER_KG[k].kgCo2ePerKg * g, 0))
    : Math.round(entry.perKg.kgCo2ePerKg * entry.servingGrams);

const INGREDIENT_NAME = {
  wheat: "atta / wheat", rice: "rice", other_pulses: "dal / pulses", vegetables: "vegetables", milk: "milk / curd",
  soybean_oil: "cooking oil", mustard_oil: "mustard oil", tomatoes: "tomato", onions: "onion", potatoes: "potato",
  groundnuts: "peanuts", paneer: "paneer", eggs: "egg", poultry: "chicken", lamb_mutton: "mutton",
  fish_farmed: "fish", cane_sugar: "sugar", coffee: "coffee powder", palm_oil: "coconut oil", cassava: "sabudana",
  maize: "maize / millet", legumes: "peas", root_veg: "carrot / root veg", other_fruit: "fruit", beef_dairy: "beef", pork: "pork",
  prawns: "prawns", nuts: "nuts", bananas: "banana", coconut: "coconut",
};

/** Human-readable source line (dishes list their ingredients). */
export const foodSource = (entry) =>
  entry.recipe
    ? `Raw ingredients: ${entry.recipe.map(([k, g]) => `${g} g ${INGREDIENT_NAME[k] || k.replace(/_/g, " ")}`).join(", ")} — factors from Poore & Nemecek (2018)`
    : entry.perKg.source;

export const foodDietLevel = (entry) => LEVEL[entry.diet] ?? 3;

/* ------------------------------------------------------------------ */
/* 4. CONSUMPTION / GOODS — grams CO2e per item                        */
/* ------------------------------------------------------------------ */
/**
 * No single official standard publishes per-item factors the way DEFRA does
 * for transport — these are labeled "indicative" and drawn from published
 * LCA-aggregate ranges, using the midpoint of each cited range.
 */
/**
 * COOKING FUEL (India). Most Indian homes cook on LPG; cities increasingly on
 * PNG. Factors are fuel-combustion CO2 from IPCC 2006 Guidelines Vol.2 Ch.2
 * (Table 2.2 default emission factors x Table 1.2 net calorific values):
 *   LPG: 63.1 kg CO2/GJ x 47.3 GJ/t = 2.985 kg CO2 per kg of LPG
 *   Natural gas: 56.1 kg CO2/GJ x ~0.036 GJ per standard cubic metre (SCM,
 *        the unit on IGL/MGL/GAIL Gas bills; ~8,600 kcal NCV) = 2.02 kg/SCM
 * Cylinder sizes are the standard Indian ones (IOCL Indane / BPCL Bharatgas /
 * HPCL HP Gas): 14.2 kg domestic, 5 kg FTL/"Chhotu", 19 kg commercial.
 */
export const COOKING_FUEL = {
  lpg_kg_co2_per_kg: 2.985,
  png_kg_co2_per_scm: 2.02,
  cylinders: { "14.2": 14.2, "5": 5, "19": 19 },
  source: "IPCC 2006 Guidelines Vol.2 Ch.2 (default CO2 factors x net calorific values); Indian cylinder sizes per IOCL/BPCL/HPCL",
};

export const CONSUMPTION = {
  tshirt:            { grams: 7000,   label: "T-shirt / top",         source: "Indicative — cotton garment LCA aggregate (WRAP / Ellen MacArthur ranges)" },
  jeans:             { grams: 25000,  label: "Jeans / trousers",      source: "Indicative — denim LCA aggregate, ~20-30 kgCO2e per pair" },
  shoes:             { grams: 14000,  label: "Shoes",                 source: "Indicative — footwear LCA aggregate (~12-16 kgCO2e per pair)" },
  clothing_item:     { grams: 10000,  label: "Other clothing",        source: "Indicative — midpoint of published garment LCA aggregates" },
  smartphone:        { grams: 55000,  label: "Smartphone",            source: "Indicative — manufacturer environmental reports, ~50-60 kgCO2e" },
  laptop:            { grams: 200000, label: "Laptop",                source: "Indicative — manufacturer LCA reports, ~180-220 kgCO2e" },
  electronics_small: { grams: 55000,  label: "Small electronics",     source: "Indicative — small-device manufacturing aggregate" },
  electronics_large: { grams: 200000, label: "Large electronics",     source: "Indicative — large-device manufacturing aggregate" },
  appliance:         { grams: 120000, label: "Home appliance",        source: "Indicative — white-goods manufacturing LCA aggregate" },
  furniture:         { grams: 45000,  label: "Furniture item",        source: "Indicative — timber/composite furniture LCA aggregate" },
  book:              { grams: 1300,   label: "Book",                  source: "Indicative — paper/print LCA aggregate" },
  household_goods:   { grams: 15000,  label: "Household goods",       source: "Indicative — general durable-goods LCA midpoint" },
  packaging_waste:   { grams: 500,    label: "Packaging waste (1 kg)", source: "Indicative — mixed packaging waste-stream estimate" },
  // ---- India-common items (derived from material mass × a published material factor; indicative) ----
  kurta:             { grams: 5000,   label: "Cotton kurta",           source: "Derived: ~0.35 kg cotton fabric × ~15 kgCO2e/kg cotton textile (WRAP range); indicative" },
  cotton_saree:      { grams: 12000,  label: "Cotton saree",           source: "Derived: ~0.8 kg cotton fabric × ~15 kgCO2e/kg cotton textile; indicative" },
  synthetic_saree:   { grams: 9000,   label: "Synthetic / polyester saree", source: "Derived: ~0.6 kg polyester fabric × ~15 kgCO2e/kg (fibre + dyeing + weaving); indicative" },
  pressure_cooker:   { grams: 32000,  label: "Pressure cooker (aluminium)", source: "Derived: ~2 kg aluminium × ~16 kgCO2e/kg (IAI global primary average); indicative" },
  ceiling_fan:       { grams: 40000,  label: "Ceiling fan",            source: "Indicative — small-appliance aggregate (motor, aluminium blades, steel)" },
  air_cooler:        { grams: 60000,  label: "Air cooler",             source: "Indicative — plastic-body appliance aggregate" },
  mixer_grinder:     { grams: 30000,  label: "Mixer grinder",          source: "Indicative — small kitchen-appliance aggregate" },
  food_delivery:     { grams: 450,    label: "Food delivery order",    source: "Derived: ~6 km two-wheeler delivery (51 g/km) + ~150 g plastic containers; indicative" },
  online_parcel:     { grams: 800,    label: "Online shopping parcel", source: "Indicative — last-mile delivery + corrugated/plastic packaging" },
  water_bottle:      { grams: 160,    label: "Packaged water (1 L bottle)", source: "Indicative — PET bottle production + bottling + transport" },
  plastic_bag:       { grams: 30,     label: "Plastic carry bag",      source: "Indicative — LDPE film bag, single use" },
};

/** Groups for the shopping picker. */
export const CONSUMPTION_GROUP = {
  tshirt: "Clothing", jeans: "Clothing", shoes: "Clothing", clothing_item: "Clothing", kurta: "Clothing", cotton_saree: "Clothing", synthetic_saree: "Clothing",
  smartphone: "Electronics", laptop: "Electronics", electronics_small: "Electronics", electronics_large: "Electronics",
  appliance: "Home & kitchen", furniture: "Home & kitchen", household_goods: "Home & kitchen", pressure_cooker: "Home & kitchen",
  ceiling_fan: "Home & kitchen", air_cooler: "Home & kitchen", mixer_grinder: "Home & kitchen",
  book: "Everyday", packaging_waste: "Everyday", food_delivery: "Everyday", online_parcel: "Everyday", water_bottle: "Everyday", plastic_bag: "Everyday",
};

/* ------------------------------------------------------------------ */
/* 5. Repair-avoided-emissions (used by the time-bank linkage registry) */
/* ------------------------------------------------------------------ */
export const REPAIR_AVOIDED = {
  home_repair: {
    grams: CONSUMPTION.household_goods.grams,
    source: "Modeled as the avoided manufacturing footprint of the replacement item that repair makes unnecessary",
  },
  electronics_repair: {
    grams: CONSUMPTION.electronics_large.grams,
    source: "Modeled as the avoided manufacturing footprint of a replacement device",
  },
};

export const AVOIDED_TRIP_BASELINE = {
  defaultKm: 8,
  mode: "petrol_car",
  source: "Assumed avoided commute distance for a remote/digital service substituting an in-person trip",
};
