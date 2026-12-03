import { useMemo, useState } from "react";
import Icon from "./Icon";
import { useT } from "../i18n/LanguageContext";

/**
 * "Don't know your units?" - estimate a day's kWh from the appliances an
 * Indian home actually runs. Wattages are typical BEE star-labelled figures;
 * the result is still marked self-reported, a bill scan is what verifies.
 */
export const APPLIANCES = [
  { key: "ac", label: "AC (1.5 ton)", watts: 1200, unit: "h", max: 24, step: 0.5 },
  { key: "cooler", label: "Air cooler", watts: 200, unit: "h", max: 24, step: 0.5 },
  { key: "fan", label: "Ceiling fan", watts: 70, unit: "h", max: 24, step: 1, count: true },
  { key: "light", label: "LED tube / bulb", watts: 15, unit: "h", max: 24, step: 1, count: true },
  { key: "fridge", label: "Fridge (runs all day)", kwhPerDay: 1.2, unit: "on", max: 1, step: 1 },
  { key: "geyser", label: "Geyser (2 kW)", watts: 2000, unit: "h", max: 6, step: 0.25 },
  { key: "tv", label: "TV", watts: 80, unit: "h", max: 24, step: 0.5 },
  { key: "laptop", label: "Laptop / PC", watts: 60, unit: "h", max: 24, step: 0.5 },
  { key: "washer", label: "Washing machine", kwhPerUse: 0.8, unit: "loads", max: 4, step: 1 },
  { key: "iron", label: "Iron", watts: 1000, unit: "h", max: 4, step: 0.25 },
  { key: "induction", label: "Induction cooktop", watts: 1800, unit: "h", max: 6, step: 0.25 },
  { key: "pump", label: "Water pump / motor", watts: 750, unit: "h", max: 6, step: 0.25 },
];

const kwhFor = (a, v, n = 1) =>
  a.kwhPerDay ? (v ? a.kwhPerDay : 0) : a.kwhPerUse ? a.kwhPerUse * v : (a.watts * v * (a.count ? n : 1)) / 1000;

export default function ApplianceEstimator({ gridFactor = 675, onUse }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState({ fan: 8, light: 5, fridge: 1 });
  const [counts, setCounts] = useState({ fan: 2, light: 3 });
  const set = (k, v, a) => setVals((s) => ({ ...s, [k]: Math.max(0, Math.min(a.max, Math.round(v / a.step) * a.step)) }));
  const total = useMemo(() => APPLIANCES.reduce((s, a) => s + kwhFor(a, vals[a.key] || 0, counts[a.key] || 1), 0), [vals, counts]);

  return (
    <div className={`estimator ${open ? "is-open" : ""}`}>
      <button type="button" className="estimator-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="sliders" size={17} />
        <span><strong>{t("est.title")}</strong> {t("est.sub")}</span>
        <Icon name={open ? "minus" : "plus"} size={16} />
      </button>
      {open && (
        <div className="estimator-body">
          <ul className="estimator-list">
            {APPLIANCES.map((a) => {
              const v = vals[a.key] || 0;
              const kwh = kwhFor(a, v, counts[a.key] || 1);
              return (
                <li key={a.key} className={v ? "is-on" : ""}>
                  <span className="est-icon"><Icon name={a.key} size={18} /></span>
                  <span className="est-name">
                    {a.label}
                    {a.count && (
                      <span className="est-count">
                        × <input type="number" min="1" max="20" value={counts[a.key] || 1} aria-label={`How many ${a.label}`}
                          onChange={(e) => setCounts((c) => ({ ...c, [a.key]: Math.max(1, Math.min(20, Math.round(Number(e.target.value) || 1))) }))} />
                      </span>
                    )}
                  </span>
                  <span className="stepper">
                    <button type="button" aria-label={`Less ${a.label}`} onClick={() => set(a.key, v - a.step, a)}><Icon name="minus" size={14} /></button>
                    <output>{a.unit === "on" ? (v ? "On" : "Off") : `${v} ${a.unit}`}</output>
                    <button type="button" aria-label={`More ${a.label}`} onClick={() => set(a.key, v + a.step, a)}><Icon name="plus" size={14} /></button>
                  </span>
                  <span className="est-kwh">{kwh ? kwh.toFixed(2) : "—"}</span>
                </li>
              );
            })}
          </ul>
          <div className="estimator-foot">
            <div>
              <strong>{total.toFixed(1)} kWh</strong> {t("est.perDay")} ≈ {((total * gridFactor) / 1000).toFixed(2)} kg CO₂e
              <p className="field-hint">{t("est.note")}</p>
            </div>
            <button type="button" className="btn btn--primary btn--sm" disabled={total <= 0} onClick={() => { onUse(Number(total.toFixed(1))); setOpen(false); }}>
              {t("est.use")} {total.toFixed(1)} kWh
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
