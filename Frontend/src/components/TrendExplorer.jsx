import { useMemo, useState, useSyncExternalStore } from "react";
import Icon from "./Icon";
import { useT } from "../i18n/LanguageContext";

/**
 * Interactive "your carbon story" chart, drawn in plain SVG (no chart
 * library). Pick what to see (emissions / CO2 saved / time credits), over what
 * range (30 days / 12 weeks / 12 months), and for emissions switch on a
 * by-category stack whose legend chips toggle each category on and off.
 * Hover or tap a bar for its exact value; bars animate when anything changes.
 */
const DOMAIN = {
  transportation: { label: "Transport", color: "#9ccf6e", icon: "transportation" },
  electricity: { label: "Electricity", color: "#e8c766", icon: "electricity" },
  cooking_fuel: { label: "Cooking gas", color: "#e59a68", icon: "cooking_fuel" },
  food: { label: "Food", color: "#7fc2b5", icon: "food" },
  consumption: { label: "Shopping", color: "#b9a3e3", icon: "consumption" },
};
const METRICS = [
  { key: "emissions", label: "Emissions", tk: "ch.emissions", unit: "kg", icon: "cloud", better: "lower" },
  { key: "saved", label: "CO₂ saved", tk: "ch.saved", unit: "kg", icon: "sprout", better: "higher" },
  { key: "credits", label: "Time credits", tk: "ch.credits", unit: "cr", icon: "hourglass", better: "higher" },
];
const RANGES = [
  { key: "days", label: "30 days", tk: "ch.d30" },
  { key: "weeks", label: "12 weeks", tk: "ch.w12" },
  { key: "months", label: "12 months", tk: "ch.m12" },
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtMonth = (k) => `${MONTHS[Number(k.slice(5, 7)) - 1]} ’${k.slice(2, 4)}`;
const fmtDay = (d) => { const x = new Date(`${d}T00:00:00`); return `${x.getDate()} ${MONTHS[x.getMonth()]}`; };

/** Tooltip anchor: centred on the point, flipped inwards near either edge so it never clips. */
const tipPos = (pct) => (pct > 70
  ? { right: `${100 - pct}%`, left: "auto", transform: "translateX(14px)" }
  : pct < 25 ? { left: `${pct}%`, transform: "translateX(-14px)" }
  : { left: `${pct}%`, transform: "translateX(-50%)" });

// A phone gets its own narrower drawing: scaling the wide one down made it a thin strip with 4px text.
const phoneQuery = () => window.matchMedia?.("(max-width: 640px)");
const watchPhone = (fn) => { const q = phoneQuery(); q?.addEventListener?.("change", fn); return () => q?.removeEventListener?.("change", fn); };
const isPhone = () => !!phoneQuery()?.matches;

export default function TrendExplorer({ series = {} }) {
  const { t } = useT();
  const phone = useSyncExternalStore(watchPhone, isPhone);
  const [metric, setMetric] = useState("emissions");
  // Open on the range that actually has data: a new user with only this
  // month's logs sees their days, not eleven empty months.
  const [range, setRange] = useState(() => {
    const monthsWithData = (series.monthlyEmissionsKg || []).filter((v) => v > 0).length;
    const weeksWithData = (series.weeklyEmissionsKg || []).filter((v) => v > 0).length;
    return monthsWithData >= 3 ? "months" : weeksWithData >= 3 ? "weeks" : "days";
  });
  const [stack, setStack] = useState(true);
  const [hidden, setHidden] = useState({});
  const [hover, setHover] = useState(null);

  const data = useMemo(() => {
    const months = series.months || [];
    if (metric === "credits") {
      // credits are a running balance earned per month; show monthly gains
      const cum = series.monthlyCredits || [];
      const per = cum.map((v, i) => v - (i ? cum[i - 1] : 0));
      return { labels: months.map(fmtMonth), values: per, stacks: null, rangeFixed: "months" };
    }
    if (range === "days") {
      const v = metric === "saved" ? series.dailySavedKg : series.dailyEmissionsKg;
      return { labels: (series.days || []).map(fmtDay), values: v || [], stacks: null };
    }
    if (range === "weeks") {
      const v = metric === "saved" ? series.weeklySavedKg : series.weeklyEmissionsKg;
      return { labels: (v || []).map((_, i) => (i === (v || []).length - 1 ? "This wk" : `${(v || []).length - 1 - i}w ago`)), values: v || [], stacks: null };
    }
    const v = metric === "saved" ? series.monthlySavedKg : series.monthlyEmissionsKg;
    const stacks = metric === "emissions" && stack && series.monthlyByDomainKg ? series.monthlyByDomainKg : null;
    return { labels: months.map(fmtMonth), values: v || [], stacks };
  }, [series, metric, range, stack]);

  const m = METRICS.find((x) => x.key === metric);
  const shownDomains = data.stacks ? Object.keys(DOMAIN).filter((d) => !hidden[d] && (data.stacks[d] || []).some((x) => x > 0)) : [];
  const barValue = (i) => (data.stacks ? shownDomains.reduce((s, d) => s + (data.stacks[d][i] || 0), 0) : data.values[i] || 0);
  const n = data.values.length || 1;
  const max = Math.max(0.0001, ...Array.from({ length: n }, (_, i) => barValue(i)));
  const total = Array.from({ length: n }, (_, i) => barValue(i)).reduce((s, v) => s + v, 0);
  const avg = total / n;
  const lastTwo = [barValue(n - 2), barValue(n - 1)];
  const change = lastTwo[0] > 0 ? Math.round(((lastTwo[1] - lastTwo[0]) / lastTwo[0]) * 100) : null;
  const good = change == null ? null : m.better === "lower" ? change <= 0 : change >= 0;

  const W = phone ? 340 : 720, H = 220, P = 6, bw = (W - P * 2) / n;
  // every how many bars gets a date; counted back from the newest so that one is always named
  const every = phone ? Math.ceil(n / 4) : n <= 12 ? 1 : 5;
  const nice = (v) => (m.unit === "cr" ? Math.round(v) : v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const empty = total === 0;

  return (
    <section className="card trend-card">
      <div className="trend-head">
        <div className="seg" role="tablist" aria-label="What to show">
          {METRICS.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={metric === x.key}
              className={`seg-btn ${metric === x.key ? "is-active" : ""}`} onClick={() => { setMetric(x.key); setHover(null); }}>
              <Icon name={x.icon} size={14} /> {t(x.tk)}
            </button>
          ))}
        </div>
        <div className="seg seg--sm" role="tablist" aria-label="Time range">
          {RANGES.map((r) => (
            <button key={r.key} type="button" role="tab" aria-selected={(data.rangeFixed || range) === r.key} disabled={metric === "credits" && r.key !== "months"}
              className={`seg-btn ${(data.rangeFixed || range) === r.key ? "is-active" : ""}`} onClick={() => { setRange(r.key); setHover(null); }}>
              {t(r.tk)}
            </button>
          ))}
        </div>
      </div>

      <div className="trend-kpis">
        <div><span>{t("ch.total")}</span><strong>{nice(total)} {m.unit}</strong></div>
        <div><span>{t("ch.avg")} / {t(range === "days" && metric !== "credits" ? "ch.day" : range === "weeks" && metric !== "credits" ? "ch.week" : "ch.month")}</span><strong>{nice(avg)} {m.unit}</strong></div>
        <div>
          <span>{t("ch.change")}</span>
          <strong className={good == null ? "" : good ? "is-good" : "is-bad"}>
            {change == null ? "—" : <><Icon name={change > 0 ? "up" : "down"} size={15} /> {Math.abs(change)}%</>}
          </strong>
        </div>
        {metric === "emissions" && range === "months" && (
          <label className="switch">
            <input type="checkbox" checked={stack} onChange={(e) => setStack(e.target.checked)} />
            <span className="switch-track" aria-hidden="true" /> {t("ch.byCat")}
          </label>
        )}
      </div>

      <div className="trend-plot" onMouseLeave={() => setHover(null)}>
        {empty ? (
          <div className="trend-empty"><Icon name="bars" size={22} /> {t("ch.empty")}</div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H + 26}`} role="img" aria-label={`${m.label} over ${RANGES.find((r) => r.key === (data.rangeFixed || range)).label}`}>
            {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - H * f} y2={H - H * f} className="grid-line" />)}
            <line x1="0" x2={W} y1={H} y2={H} className="base-line" />
            {Array.from({ length: n }, (_, i) => {
              const x = P + i * bw + bw * 0.14, w = bw * 0.72;
              let y = H;
              const parts = data.stacks
                ? shownDomains.map((d) => ({ d, v: data.stacks[d][i] || 0 }))
                : [{ d: null, v: data.values[i] || 0 }];
              return (
                <g key={i} className={`bar ${hover === i ? "is-hover" : ""}`} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}
                  style={{ "--i": i }}>
                  <rect x={P + i * bw} y="0" width={bw} height={H} className="bar-hit" />
                  {parts.map(({ d, v }) => {
                    const h = (v / max) * H;
                    y -= h;
                    return h > 0 ? <rect key={d || "v"} x={x} y={y} width={w} height={h} rx={Math.min(4, w / 3)}
                      className="bar-fill" style={d ? { fill: DOMAIN[d].color } : undefined} /> : null;
                  })}
                  {(n - 1 - i) % every === 0 && (
                    <text x={x + w / 2} y={H + 18} textAnchor="middle" className="axis-label">{data.labels[i]}</text>
                  )}
                </g>
              );
            })}
            {avg > 0 && (
              <g className="avg-mark">
                <line x1="0" x2={W} y1={H - (avg / max) * H} y2={H - (avg / max) * H} className="avg-line" />
                <text x={4} y={Math.max(12, H - (avg / max) * H - 6)} textAnchor="start" className="avg-label">
                  {t("ch.average")} {nice(avg)} {m.unit}
                </text>
              </g>
            )}
          </svg>
        )}
        {hover != null && !empty && (
          <div className="trend-tip-pos" style={tipPos(((P + hover * bw + bw / 2) / W) * 100)}>
              <div className="trend-tip">
            <strong>{data.labels[hover]}</strong>
            <span>{nice(barValue(hover))} {m.unit}</span>
            {data.stacks && shownDomains.filter((d) => data.stacks[d][hover] > 0).map((d) => (
              <em key={d}><i style={{ background: DOMAIN[d].color }} />{DOMAIN[d].label} {nice(data.stacks[d][hover])}</em>
            ))}
          </div>
              </div>
        )}
      </div>

      {data.stacks && (
        <div className="legend-chips">
          {Object.entries(DOMAIN).map(([k, d]) => (
            <button key={k} type="button" aria-pressed={!hidden[k]} className={`legend-chip ${hidden[k] ? "is-off" : ""}`}
              onClick={() => setHidden((h) => ({ ...h, [k]: !h[k] }))}>
              <i style={{ background: d.color }} /> {d.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
