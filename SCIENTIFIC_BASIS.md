# Scientific Basis for Carbon Calculator Emission Factors

This document explains every emission factor used by the Carbon Calculator, in
enough detail to defend each number in a viva or cite it in the report's
methodology section. The source data lives in
`Backend/src/data/scientificEmissionFactors.js` — this document and that file
should be read together; if they ever disagree, the code is authoritative and
this file needs updating.

## 1. Standards used, and why

| Standard | Body | Used for |
|---|---|---|
| GHG Protocol Corporate Standard | WRI / WBCSD | Overall accounting framework — Scope 1/2/3 boundaries, the concept of an "emission factor" itself |
| IPCC 2006 Guidelines for National GHG Inventories, Vol. 2 (Energy) | IPCC | Default fuel combustion factors (petrol, CNG) used to derive two-wheeler and auto-rickshaw figures |
| 2024 Government GHG Conversion Factors for Company Reporting | UK DEFRA / DESNZ | Car, bus, and rail transport factors — the most widely used, publicly documented, annually-updated transport factor set in the world |
| CO2 Baseline Database, Version 22.0 | CEA (Central Electricity Authority, Government of India) | India's official electricity grid emission factor, also the basis for India's Scope 2 reporting and its carbon market (CCTS) |
| Poore & Nemecek (2018), *Science* 360(6392) | Peer-reviewed | Food emission factors — the largest meta-analysis of global food-system LCA data ever conducted (1,530 studies screened, 570 included, 38,000+ farms across 119 countries) |

We deliberately use an international-standard body (DEFRA) for transport
rather than an India-specific one, because **no official India passenger
transport emission factor database exists** covering the granularity this
app needs (per-mode, per-passenger-km). DEFRA's dataset is public, versioned,
and the closest thing to an international default; two categories where an
India-specific number matters more than an international default — grid
electricity, and India-only vehicle types (two-wheelers, auto-rickshaws) — use
Indian data or an India-calibrated derivation instead.

## 2. Transport

### Directly published (no derivation needed)
- **Petrol car**: 170 gCO2e/passenger-km — DEFRA 2024, average petrol car.
- **Diesel car**: 168 gCO2e/passenger-km — DEFRA 2024, average diesel car.
- **Rail/Metro**: 35.46 gCO2e/passenger-km — DEFRA 2024, National Rail.
- **Bus**: 96 gCO2e/passenger-km — DEFRA 2024, average local bus. **Caveat**:
  Indian buses typically run at higher occupancy than the UK fleet this figure
  is based on, which would lower the true India per-passenger figure. No
  official India bus passenger-km factor is published, so this is used as a
  documented, conservative proxy rather than an invented adjustment.

### Derived (calculation shown, not directly published)
Two-wheelers and CNG auto-rickshaws are not part of DEFRA's dataset (they're
not common in the UK), so their figures are derived from IPCC's default fuel
combustion factors combined with representative India fuel-economy figures:

- **IPCC default combustion factors** (2006 Guidelines, Vol. 2, Table 1.4):
  - Petrol (motor gasoline): 2.31 kg CO2 per litre burned
  - CNG: 2.68 kg CO2 per kg burned

- **Two-wheeler**: 2.31 kgCO2/L ÷ 45 km/L (typical India commuter scooter/
  motorcycle fuel economy) ≈ **51 gCO2e/km**
- **Auto-rickshaw**: 2.68 kgCO2/kg ÷ 28 km/kg CNG (typical fuel economy) ÷ 1.5
  (typical occupancy — rickshaws are usually shared or run with 1-2 riders)
  ≈ **64 gCO2e/passenger-km**
- **CNG car**: 2.68 kgCO2/kg ÷ 20 km/kg (typical India CNG hatchback/sedan
  fuel economy) ≈ **134 gCO2e/km**

These are labeled "derived" throughout the code and UI, distinct from the
directly-published DEFRA figures, so nobody mistakes a calculated estimate
for an official published statistic.

### Electric vehicles — never a fixed number
EV emissions are **not** a static factor. They're computed at request time as:

```
gCO2e/km = (energy consumption in kWh/km) × (grid emission factor for the user's region)
```

Energy consumption is assumed at 150 Wh/km (representative of the compact EV
segment popular in India, ~15 kWh/100km). The grid factor is the CEA figure
below. This is why EVs are never treated as zero-emission in this app — their
true footprint depends entirely on how the electricity was generated.

## 3. Electricity — the India grid factor

**675 gCO2e/kWh** — CEA CO2 Baseline Database, Version 22.0 (August 2026), Weighted
Average Emission Factor (WAEF) for FY 2025-26 (previous release v21.0: 710 g for
FY 2024-25). India's five regional grids (Northern, Western, Southern, Eastern,
North-Eastern) have run as one synchronised national grid since 2013, so CEA
publishes a single factor; the app shows each state's regional grid for context only. This is the official consumption-side
(Scope 2) grid factor published by India's Central Electricity Authority, and
the same figure used in India's national carbon market (CCTS) for Scope 2
accounting.

CEA publishes three variants — WAEF, Operating Margin (OM), and Build Margin
(CM/BM, used for offset-project baselines). **WAEF is the correct choice**
for an individual calculating their own consumption footprint; OM/BM exist
for a different purpose (crediting new generation capacity against a
counterfactual).

**On state-level factors**: India's grid has been a largely unified,
interconnected national system since the "one nation, one grid" reform, and
CEA does not publish separate state-level consumption factors. Every Indian
region in this app (Punjab, Delhi, Maharashtra, Karnataka, Tamil Nadu) is
therefore mapped to the same national WAEF. This is stated explicitly in the
data file rather than presenting an invented state-specific number as if it
were official.

## 4. Food

Base figures are global-average kg CO2e per kg of product from Poore &
Nemecek (2018), as reported in the original paper and its very widely-used
secondary presentation by Our World in Data (the standard reference point
most food-carbon tools, including several GHG Protocol-aligned calculators,
draw on).

| Category | Reference food | kg CO2e / kg | Assumed serving |
|---|---|---|---|
| Red meat | Beef, global average | 60 | 200 g |
| Dairy-heavy | Cheese, global average | 21 | 100 g |
| Poultry | Chicken, global average | 6 | 200 g |
| Fish | Farmed fish, global average | 5 | 200 g |
| Vegetarian meal | Mixed vegetables, global average | 2 | 350 g |
| Vegan meal | Legumes/pulses, global average | 1 | 350 g |

The per-kg figures are the directly published Poore & Nemecek numbers. The
**serving masses are a documented assumption**, not published data — chosen
to represent a realistic single meal/portion for each category, so the
per-serving number the app shows is a transparent calculation
(`kg/kg figure × serving mass`), not an unsourced "per serving" statistic.

**Known limitation, stated plainly**: Poore & Nemecek's figures are *global
averages* across production systems and geographies. India-specific
agricultural footprints (irrigation-heavy rice paddies, dairy-heavy diets,
different livestock feed systems) will differ from the global average in both
directions. A global average was used because no equivalently comprehensive
India-specific food-LCA meta-analysis exists at the time of writing. This is
exactly the kind of caveat worth stating directly in a viva if asked.

## 5. Consumption / goods

No standard body publishes per-item factors the way DEFRA does for
transport — a "clothing item" or "phone" varies too much by type and
manufacturing origin for a single official number to exist. These figures are
labeled **indicative** throughout the code and UI, and are the midpoint of
published LCA-aggregate ranges:

| Category | Estimate | Basis |
|---|---|---|
| Clothing item | 10 kg CO2e | Midpoint of WRAP / Ellen MacArthur Foundation cotton-garment LCA aggregates (~8-12 kg) |
| Small electronics | 55 kg CO2e | Midpoint of manufacturer environmental-report ranges for smartphones (~50-60 kg) |
| Large electronics | 200 kg CO2e | Midpoint of manufacturer LCA reports for laptops (~180-220 kg) |
| Household goods | 15 kg CO2e | General durable-goods LCA aggregate midpoint |
| Packaging waste | 0.5 kg CO2e / kg | Generic mixed packaging waste-stream estimate |

## 6. What to say if asked "why isn't X more precise"

The honest answer, consistent across every category above: **precision costs
data availability**. DEFRA's transport figures are precise because DEFRA
publishes fleet-composition-weighted averages annually from real UK transport
statistics. CEA's grid figure is precise because it's computed from every
grid-connected power station's actual generation and fuel mix. Food and
consumption figures are less precise because the underlying activity (what
specific beef, whose phone, made how) varies enormously and no equivalent
national/official dataset exists at that granularity — so the most defensible
approach is to use the best available published meta-analysis (food) or a
transparent midpoint-of-range estimate (consumption), and say so, rather than
presenting invented false precision.

## Cooking gas (LPG / PNG) — added 28 Nov 2026

| Fuel | Input | Factor | Source |
|---|---|---|---|
| LPG | cylinders × size (14.2 kg domestic, 5 kg FTL, 19 kg commercial) | **2.985 kg CO₂ per kg LPG** | IPCC 2006 Guidelines, Vol. 2 Ch. 2 (LPG: 63,100 kg CO₂/TJ × 47.3 TJ/Gg NCV) |
| PNG | SCM from the gas bill (IGL / MGL / GAIL etc.) | **2.02 kg CO₂ per SCM** | IPCC 2006 natural-gas factor (56,100 kg CO₂/TJ) at the ~36 MJ/SCM supplied in Indian city-gas networks |

Worked example: one 14.2 kg Indane/Bharatgas/HP cylinder = 14.2 × 2.985 = **42.39 kg CO₂**. A typical family of four uses about one cylinder a month, so cooking is roughly 0.5 t CO₂ a year — comparable to driving a petrol car ~2,500 km.
Combustion CO₂ only (no upstream/transport), matching how the app treats other direct fuels. Code: `Backend/src/data/scientificEmissionFactors.js` → `COOKING_FUEL`.

## Food, India-centred — revised 28 Nov 2026

- **Diets:** vegan < vegetarian (dairy) < eggetarian < non-vegetarian, plus a **Jain** filter (no meat, egg, onion, garlic, potato or root vegetables). Each item carries the most permissive diet it fits.
- **Portions** are raw weights of a normal Indian serving (documented assumptions): 1 roti = 40 g atta, 1 katori rice = 50 g raw, 1 katori dal = 40 g dry pulses, 1 katori sabzi = 150 g, 1 glass milk = 250 ml.
- **Dishes** are built bottom-up: Σ (grams of raw ingredient × kg CO₂e/kg, Poore & Nemecek 2018). Example, veg thali = 80 g atta (128 g) + 60 g rice (270 g) + 40 g dal (72 g) + 150 g sabzi (75 g) + 100 g curd (320 g) + 10 g oil (63 g) = **928 g CO₂e**. Cooking fuel is logged separately under Cooking gas, so it is not double-counted.
- **India-specific mappings:** beef/carabeef → P&N *dairy-herd* beef (33.3 kg/kg) because Indian beef comes from buffalo and dairy cull animals; mutton (goat) → P&N lamb & mutton (nearest published); paneer → ~5 kg milk per kg × milk 3.15 = 15.8 kg/kg (cheese, 23.9, would overstate it); dal, rajma, chole → P&N "other pulses" 1.8; millets → maize 1.7 (conservative; millets are mostly rain-fed); mustard oil → rapeseed oil.
- **Typical plates (kg CO₂e):** idli sambar 0.38 · dal-roti-sabzi 0.34 · rajma chawal 0.59 · veg thali 0.93 · paneer with roti 1.88 · chicken biryani 1.89 · fish curry rice 2.58 · mutton curry rice 6.46.

## Round T additions (28 Nov 2026)

**Regional food (180 items).** 134 regional dishes (North, South, East, West, North-East, Central, All-India) join the 46 earlier items. Same method: raw-ingredient recipe × Poore & Nemecek (2018) per-kg factors. New ingredient lines: coconut oil → P&N palm oil (7.3, nearest tropical oil); sabudana → cassava (1.3); fresh coconut → "other fruit" (1.1, no line of its own). Dairy is written as milk-equivalent (curd ≈ milk; khoya ≈ 4.5 g milk/g; chhena/paneer ≈ 5 g milk/g). A user's state chooses the default cuisine; every region stays available.

**Light electric vehicles.** E-rickshaw: ≈70 Wh/km ÷ 3 riders × the user's state grid factor (≈16 g/pkm on the CEA national grid). Electric scooter: ≈30 Wh/km × grid (≈20 g/km). These are representative energy figures for the segment, stated openly in the app.

**Shopping (indicative).** Cotton kurta ≈ 0.35 kg fabric and cotton saree ≈ 0.8 kg fabric, each × ~15 kg CO₂e/kg cotton textile; pressure cooker ≈ 2 kg aluminium × ~16 kg CO₂e/kg (IAI global primary average); food-delivery order ≈ 6 km of two-wheeler delivery (51 g/km) + ~150 g of containers. Marked "indicative" in the app.

**Appliance estimator.** Typical BEE star-labelled wattages: 1.5-ton AC 1,200 W, cooler 200 W, ceiling fan 70 W, LED 15 W, fridge 1.2 kWh/day, geyser 2 kW, TV 80 W, laptop 60 W, washing machine 0.8 kWh/load, iron 1 kW, induction 1.8 kW, pump 750 W. The result is only a suggestion for the kWh field; it stays "self-reported".

**Reference line.** "An average Indian ≈ 5.5 kg CO₂ a day" = ≈2 t CO₂ per person per year (fossil CO₂ per capita, recent years), shown as context, not a target.

**Plausibility limits (manual entries, per IST day).** Walk/cycle 60 km, e-rickshaw 80, auto 150, two-wheeler 400, electric scooter 200, bus 600, rail 1,500, cars 1,000–1,200 km; 20 food servings a day; 60 kg LPG (≈4 domestic cylinders) per 30 days, against an annual household quota of 12.
