/**
 * All Indian states and union territories, each tagged with its regional grid
 * (Northern / Western / Southern / Eastern / North-Eastern) for display. Keys match the GRID_FACTORS map in
 * Backend/src/data/scientificEmissionFactors.js exactly.
 *
 * Every region currently resolves to the same CEA national Weighted Average
 * Emission Factor (675 gCO2e/kWh, CEA v22.0, FY 2025-26) because India runs a unified, interconnected
 * national grid and CEA does not publish separate state-level consumption-side
 * factors. Listing every state anyway is deliberate: a user should never have
 * to pick a neighbouring state that isn't theirs, and if CEA ever publishes
 * state-level factors, only the backend map needs updating.
 */
export const REGIONS = [
  { key: "IN-AN", label: "Andaman & Nicobar Islands", grid: "ER", gridName: "Eastern grid" },
  { key: "IN-AP", label: "Andhra Pradesh", grid: "SR", gridName: "Southern grid" },
  { key: "IN-AR", label: "Arunachal Pradesh", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-AS", label: "Assam", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-BR", label: "Bihar", grid: "ER", gridName: "Eastern grid" },
  { key: "IN-CH", label: "Chandigarh", grid: "NR", gridName: "Northern grid" },
  { key: "IN-CT", label: "Chhattisgarh", grid: "WR", gridName: "Western grid" },
  { key: "IN-DH", label: "Dadra & Nagar Haveli and Daman & Diu", grid: "WR", gridName: "Western grid" },
  { key: "IN-DL", label: "Delhi", grid: "NR", gridName: "Northern grid" },
  { key: "IN-GA", label: "Goa", grid: "WR", gridName: "Western grid" },
  { key: "IN-GJ", label: "Gujarat", grid: "WR", gridName: "Western grid" },
  { key: "IN-HR", label: "Haryana", grid: "NR", gridName: "Northern grid" },
  { key: "IN-HP", label: "Himachal Pradesh", grid: "NR", gridName: "Northern grid" },
  { key: "IN-JK", label: "Jammu & Kashmir", grid: "NR", gridName: "Northern grid" },
  { key: "IN-JH", label: "Jharkhand", grid: "ER", gridName: "Eastern grid" },
  { key: "IN-KA", label: "Karnataka", grid: "SR", gridName: "Southern grid" },
  { key: "IN-KL", label: "Kerala", grid: "SR", gridName: "Southern grid" },
  { key: "IN-LA", label: "Ladakh", grid: "NR", gridName: "Northern grid" },
  { key: "IN-LD", label: "Lakshadweep", grid: "SR", gridName: "Southern grid" },
  { key: "IN-MP", label: "Madhya Pradesh", grid: "WR", gridName: "Western grid" },
  { key: "IN-MH", label: "Maharashtra", grid: "WR", gridName: "Western grid" },
  { key: "IN-MN", label: "Manipur", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-ML", label: "Meghalaya", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-MZ", label: "Mizoram", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-NL", label: "Nagaland", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-OR", label: "Odisha", grid: "ER", gridName: "Eastern grid" },
  { key: "IN-PY", label: "Puducherry", grid: "SR", gridName: "Southern grid" },
  { key: "IN-PB", label: "Punjab", grid: "NR", gridName: "Northern grid" },
  { key: "IN-RJ", label: "Rajasthan", grid: "NR", gridName: "Northern grid" },
  { key: "IN-SK", label: "Sikkim", grid: "ER", gridName: "Eastern grid" },
  { key: "IN-TN", label: "Tamil Nadu", grid: "SR", gridName: "Southern grid" },
  { key: "IN-TG", label: "Telangana", grid: "SR", gridName: "Southern grid" },
  { key: "IN-TR", label: "Tripura", grid: "NER", gridName: "North-Eastern grid" },
  { key: "IN-UP", label: "Uttar Pradesh", grid: "NR", gridName: "Northern grid" },
  { key: "IN-UT", label: "Uttarakhand", grid: "NR", gridName: "Northern grid" },
  { key: "IN-WB", label: "West Bengal", grid: "ER", gridName: "Eastern grid" },
];

export const DEFAULT_REGION = "IN-PB";
