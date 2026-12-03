import { useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import Icon from "./Icon";
import { carbonApi } from "../api";
import { useT } from "../i18n/LanguageContext";

/**
 * "Your usuals" - one tap re-logs something you log often (the daily metro
 * ride, a veg thali, two cups of chai). Built from the history the calculator
 * already loaded, so it costs no extra request.
 *
 * Only plain self-reported entries are offered: anything backed by a bill,
 * ticket, GPS trace, ride QR or Time Bank exchange carries proof that can't
 * be repeated, so those never appear here. The new entry goes through the
 * same endpoint and the same server checks (daily plausibility caps, rate
 * limits) as a manual entry, and the toast offers an instant Undo.
 */
const PROOFED = new Set(["bill_ocr", "ticket_ocr", "gps_trace", "qr", "qr_gps", "qr_colocated"]);

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

/** Rebuild the API payload from a saved record's inputs; null if it can't be repeated safely. */
export const payloadFrom = (a) => {
  const i = a.inputs || {};
  switch (a.domain) {
    case "transportation": {
      if (a.subtype === "shared_ride" || !(num(i.distanceMetres) > 0)) return null;
      return { domain: a.domain, subtype: a.subtype, distanceKm: Math.round(i.distanceMetres / 100) / 10 };
    }
    case "electricity":
      return num(i.kwh) > 0 ? { domain: a.domain, subtype: "grid_electricity", kwh: num(i.kwh) } : null;
    case "cooking_fuel":
      if (a.subtype === "png") return num(i.scm) > 0 ? { domain: a.domain, subtype: "png", scm: num(i.scm) } : null;
      return num(i.cylinders) > 0 ? { domain: a.domain, subtype: "lpg_cylinder", cylinders: num(i.cylinders), cylinderKg: String(i.cylinderKg || "14.2") } : null;
    case "food":
      return { domain: a.domain, subtype: a.subtype, servings: num(i.servings) || 1 };
    case "consumption":
      return { domain: a.domain, subtype: a.subtype, quantity: num(i.quantity) || 1 };
    default:
      return null;
  }
};

/** Human label for any activity, using the server's catalogue. */
export const labelOf = (config = {}, a) => {
  const find = (list) => (list || []).find((o) => o.key === a.subtype)?.label;
  return find(config.transportModes) || find(config.foodOptions) || find(config.consumptionOptions)
    || ({ grid_electricity: "Electricity", png: "Piped gas (PNG)", lpg_cylinder: "LPG cylinder" })[a.subtype]
    || String(a.subtype || "").replace(/_/g, " ");
};

const amountOf = (p) => (p.distanceKm ? `${p.distanceKm} km`
  : p.kwh ? `${p.kwh} kWh` : p.scm ? `${p.scm} SCM` : p.cylinders ? `${p.cylinders} × ${p.cylinderKg} kg`
  : p.servings > 1 ? `× ${p.servings}` : p.quantity > 1 ? `× ${p.quantity}` : "");

export const pickUsuals = (history, max = 4) => {
  const seen = new Map();
  for (const a of history || []) {
    if (a.isReversal || a.reversedBy || a.source !== "manual" || PROOFED.has(a.verificationMethod) || a.evidence?.fingerprint) continue;
    const p = payloadFrom(a);
    if (!p) continue;
    const key = JSON.stringify(p);
    const hit = seen.get(key) || { key, payload: p, sample: a, count: 0, last: a.occurredAt };
    hit.count += 1;
    seen.set(key, hit);
  }
  return [...seen.values()]
    .filter((u) => u.count >= 2)
    .sort((x, y) => y.count - x.count || new Date(y.last) - new Date(x.last))
    .slice(0, max);
};

export default function QuickLog({ history, config, onLogged }) {
  const { t } = useT();
  const usuals = useMemo(() => pickUsuals(history), [history]);
  const [busyKey, setBusyKey] = useState(null);
  const inFlight = useRef(false); // stops a double tap before the button re-renders as disabled

  if (!usuals.length) return null;

  const logIt = async (u) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusyKey(u.key);
    try {
      const a = await carbonApi.log(u.payload);
      const name = labelOf(config, a);
      toast((tt) => (
        <span className="toast-undo">
          <span>{t("quick.logged")} {name} · {(a.emissionsGrams / 1000).toFixed(2)} kg</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={async () => {
            toast.dismiss(tt.id);
            try { await carbonApi.reverse(a._id, "user_edit"); toast.success(t("quick.undone")); onLogged?.(); }
            catch (err) { toast.error(err.message); }
          }}>{t("quick.undo")}</button>
        </span>
      ), { duration: 7000, icon: <Icon name="check" size={16} /> });
      onLogged?.();
    } catch (err) {
      toast.error(err.message, { duration: 7000 });
    } finally {
      inFlight.current = false;
      setBusyKey(null);
    }
  };

  return (
    <section className="quick-log" aria-label={t("quick.title")}>
      <div className="quick-log-head">
        <Icon name="bolt" size={16} /> <strong>{t("quick.title")}</strong>
        <span className="field-hint">{t("quick.hint")}</span>
      </div>
      <div className="quick-log-row" data-scroll-x>
        {usuals.map((u) => (
          <button key={u.key} type="button" className={`quick-chip ${busyKey === u.key ? "is-busy" : ""}`}
            disabled={!!busyKey} onClick={() => logIt(u)}>
            <Icon name={u.payload.domain === "transportation" ? u.payload.subtype : u.payload.domain} size={16} />
            <span className="quick-chip-name">{labelOf(config, u.sample)}</span>
            {amountOf(u.payload) && <span className="quick-chip-amt">{amountOf(u.payload)}</span>}
            <Icon name="plus" size={14} className="quick-chip-go" />
          </button>
        ))}
      </div>
    </section>
  );
}
