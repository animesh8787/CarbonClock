/**
 * "How this is measured" - plain-language methodology for the selected
 * domain, with the actual factor and formula the server applies, and how
 * the record can be verified. Panels/viva questions answered on screen.
 */
const MODE_LABEL = {
  petrol_car: "Petrol car", diesel_car: "Diesel car", cng_car: "CNG car", two_wheeler: "Two-wheeler",
  auto_rickshaw: "Auto rickshaw", public_transit: "Bus", rail_metro: "Rail / Metro",
  shared_ride: "Shared car (total, split by riders)", electric_vehicle: "Electric car (grid mix)", walk_cycle: "Walk / cycle",
};

export default function MeasureExplainer({ domain, mode, factors = {}, gridFactor = 675, grid }) {
  const kg = (kwh) => ((kwh * gridFactor) / 1000).toFixed(2);
  return (
    <details className="panel measure" open={false}>
      <summary>
        <span className="measure-icon" aria-hidden="true">ⓘ</span>
        How this is measured &amp; verified
      </summary>

      {domain === "transportation" && (
        <div className="measure-body">
          <p className="measure-formula">emissions = distance (km) × factor (g CO₂e per passenger-km)</p>
          <p className="measure-formula">saving = what a solo petrol car would emit for the same distance − your emissions</p>
          <div className="factor-table" role="table" aria-label="Transport factors">
            {Object.entries(factors).map(([k, v]) => (
              <div key={k} role="row" className={k === mode ? "is-current" : ""}>
                <span role="cell">{MODE_LABEL[k] || k}</span>
                <strong role="cell">{v} g/km</strong>
              </div>
            ))}
          </div>
          <p className="field-hint">
            Sources: DEFRA/DESNZ 2024 GHG conversion factors (cars, bus, rail); IPCC 2006 fuel factors ÷ Indian fuel
            economy (two-wheeler, auto, CNG); EVs use {gridFactor} g/kWh × 150 Wh/km — never zero.
          </p>
          <ul className="verify-ladder">
            <li><span className="chip chip--green">GPS verified</span> trip recorded on your phone; the server recomputes distance from the raw GPS points and checks the average speed fits the mode (e.g. walking can't average 60 km/h, impossible jumps are rejected).</li>
            <li><span className="chip chip--green">ticket</span> bus / metro / suburban rail: photo of today's ticket (DMRC, BMTC, PRTC, BEST, UTS…) proves the mode; each ticket number can be used once.</li>
            <li><span className="chip chip--green">QR + location</span> shared rides: each co-rider scans the driver's rotating QR within ~150 m of the driver.</li>
            <li><span className="chip chip--muted">self-reported</span> typed distance — counted in your footprint, but savings earn half points (capped daily) and never “verified”.</li>
            <li><span className="chip chip--amber">flagged</span> implausible speed or spoofed GPS — no savings points.</li>
          </ul>
        </div>
      )}

      {domain === "electricity" && (
        <div className="measure-body">
          <p className="measure-formula">emissions = electricity used (kWh) × {gridFactor} g CO₂e/kWh</p>
          <p className="field-hint">
            {gridFactor} g/kWh is India's official grid emission factor (Central Electricity Authority, CO₂ Baseline
            Database v{grid?.version || "22.0"}, published {grid?.published || "Aug 2026"}, FY {grid?.fiscalYear || "2025-26"}); it was 710 g/kWh in FY 2024-25 and
            falls as solar and wind grow. India's five regional grids (Northern, Western, Southern, Eastern,
            North-Eastern) were synchronised into one national grid in 2013, so CEA publishes one factor that applies
            in every state; your state's regional grid is shown for context.
          </p>
          <p className="field-hint"><strong>Finding your kWh:</strong> your bill shows “units” — 1 unit = 1 kWh. Daily use ≈ units on the bill ÷ days in the billing period. Or read your meter today and tomorrow and subtract.</p>
          <div className="factor-table">
            <div><span>1.5-ton AC, 1 hour</span><strong>≈ 1.5 kWh → {kg(1.5)} kg</strong></div>
            <div><span>Geyser, 15-min shower</span><strong>≈ 2.5 kWh → {kg(2.5)} kg</strong></div>
            <div><span>Ceiling fan, 8 hours</span><strong>≈ 0.6 kWh → {kg(0.6)} kg</strong></div>
            <div><span>Typical 2-BHK month (250 units)</span><strong>{kg(250)} kg</strong></div>
          </div>
          <ul className="verify-ladder">
            <li><span className="chip chip--green">from bill</span> photo of your DISCOM bill (PSPCL, BSES, Tata Power, MSEDCL, BESCOM, TNPDCL, KSEB… 24 DISCOMs recognised), read on your phone; consumer number + bill date make each bill usable once.</li>
            <li><span className="chip chip--muted">self-reported</span> units typed in by hand.</li>
          </ul>
          <p className="field-hint">Future scope: smart-meter / DISCOM API import.</p>
        </div>
      )}

      {domain === "cooking_fuel" && (
        <div className="measure-body">
          <p className="measure-formula">LPG: cylinders × size (kg) × 2.985 kg CO₂ per kg of LPG</p>
          <p className="measure-formula">PNG: gas used (SCM) × 2.02 kg CO₂ per SCM</p>
          <div className="factor-table">
            <div><span>One 14.2 kg domestic cylinder</span><strong>≈ 42.4 kg CO₂</strong></div>
            <div><span>One 5 kg FTL cylinder</span><strong>≈ 14.9 kg CO₂</strong></div>
            <div><span>One 19 kg commercial cylinder</span><strong>≈ 56.7 kg CO₂</strong></div>
            <div><span>10 SCM of piped gas</span><strong>≈ 20.2 kg CO₂</strong></div>
          </div>
          <p className="field-hint">
            Factors: IPCC 2006 Guidelines (Vol. 2, Ch. 2) default CO₂ factors × net calorific values — LPG 63.1 kg/GJ × 47.3 GJ/t;
            natural gas 56.1 kg/GJ × ~0.036 GJ per SCM (the unit on IGL, MGL and GAIL Gas bills). Cylinder sizes are the standard
            IOCL / BPCL / HPCL ones. Entries are self-reported.
          </p>
        </div>
      )}

      {domain === "food" && (
        <div className="measure-body">
          <p className="measure-formula">emissions = servings × serving mass (kg) × kg CO₂e per kg of food</p>
          <p className="field-hint">
            Per-kg figures are the global mean farm-to-retail footprints from Poore &amp; Nemecek (2018), <em>Science</em> 360(6392) —
            the largest food LCA meta-analysis (~38,700 farms). Indian staples (dal, roti, paneer) are mapped to their closest
            studied food and labelled as such. Example: beef 99.5 kg/kg × 0.15 kg ≈ 14.9 kg per serving; dal 0.9 kg/kg × 0.2 kg ≈ 0.18 kg — about 80× less.
          </p>
        </div>
      )}

      {domain === "consumption" && (
        <div className="measure-body">
          <p className="measure-formula">emissions = quantity × cradle-to-gate footprint of the item</p>
          <p className="field-hint">
            Item footprints are indicative midpoints from published product life-cycle assessments (manufacture and
            materials). They are less precise than transport or food factors and are labelled “indicative”. Repairs done
            through the Time Bank record the avoided replacement as a saving.
          </p>
        </div>
      )}
    </details>
  );
}
