import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon";
import { carbonApi } from "../api";
import { useT } from "../i18n/LanguageContext";

const PALETTE = ["#9ccf6e", "#e8c766", "#7fc2b5", "#e59a68", "#b9a3e3", "#e07a8f", "#8fb3e8", "#d3b48c"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * You vs your friend circle, month by month. "You" and the circle average are
 * always drawn; each friend is a chip you can switch on. The ranking below
 * animates as the metric changes. Only members of your own circle are shown.
 */
/** Tooltip anchor: centred on the point, flipped inwards near either edge so it never clips. */
const tipPos = (pct) => (pct > 70
  ? { right: `${100 - pct}%`, left: "auto", transform: "translateX(14px)" }
  : pct < 25 ? { left: `${pct}%`, transform: "translateX(-14px)" }
  : { left: `${pct}%`, transform: "translateX(-50%)" });

export default function CircleCompare() {
  const { t } = useT();
  const [metric, setMetric] = useState("emissions");
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  const [on, setOn] = useState({});
  const [hover, setHover] = useState(null);

  useEffect(() => {
    let alive = true;
    setErr(false);
    // Promise.resolve().then(...) turns even a synchronous failure into a handled rejection
    Promise.resolve()
      .then(() => carbonApi.compare({ metric, months: 6 }))
      .then((d) => { if (alive) setData(d); })
      .catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [metric]);

  const people = data?.people || [];
  const me = people.find((p) => p.isMe);
  const friends = people.filter((p) => !p.isMe);
  const colorOf = useMemo(() => Object.fromEntries(friends.map((f, i) => [f.id, PALETTE[(i + 2) % PALETTE.length]])), [friends]);
  const lines = [
    ...(me ? [{ id: "me", name: t("cmp.you"), values: me.values, color: "currentColor", bold: true }] : []),
    ...(data ? [{ id: "avg", name: t("cmp.avg"), values: data.average, color: "#9ccf6e", dash: true }] : []),
    ...friends.filter((f) => on[f.id]).map((f) => ({ id: f.id, name: f.name, values: f.values, color: colorOf[f.id] })),
  ];
  const n = data?.months?.length || 6;
  const max = Math.max(0.01, ...lines.flatMap((l) => l.values));
  const W = 640, H = 180, X = (i) => 20 + (i * (W - 40)) / (n - 1 || 1), Y = (v) => H - 10 - (v / max) * (H - 24);
  const path = (vals) => vals.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const better = t(data?.betterIs === "higher" ? "cmp.moreBetter" : "cmp.lessBetter");
  const maxTotal = Math.max(0.01, ...people.map((p) => p.total));

  return (
    <section className="card compare-card">
      <div className="trend-head">
        <div>
          <p className="card-label" style={{ margin: 0 }}>{data?.circle ? data.circle.name : "Your circle"}</p>
          <p className="field-hint" style={{ margin: "2px 0 0" }}>
            {data?.circle ? `${data.circle.members} member${data.circle.members === 1 ? "" : "s"} · ${t("cmp.months")} · ${better}` : "Join or create a circle to compare with friends."}
          </p>
        </div>
        <div className="seg seg--sm" role="tablist" aria-label="Compare by">
          {[["emissions", t("ch.emissions")], ["saved", t("ch.saved")]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={metric === k} className={`seg-btn ${metric === k ? "is-active" : ""}`} onClick={() => setMetric(k)}>{l}</button>
          ))}
        </div>
      </div>

      {err && <p className="field-hint field-hint--warn">Couldn't load the comparison — it'll refresh next time you open the dashboard.</p>}
      {!data && !err && <div className="skeleton" style={{ height: 180, borderRadius: 14 }} />}

      {data && (
        <>
          <div className="trend-plot" onMouseLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label="You compared with your circle">
              {[0.33, 0.66, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - 10 - (H - 24) * f} y2={H - 10 - (H - 24) * f} className="grid-line" />)}
              {data.months.map((k, i) => (
                <g key={k}>
                  <rect x={X(i) - (W - 40) / (2 * (n - 1 || 1))} y="0" width={(W - 40) / (n - 1 || 1)} height={H} className="bar-hit"
                    onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
                  <text x={X(i)} y={H + 16} textAnchor="middle" className="axis-label">{MONTHS[Number(k.slice(5)) - 1]}</text>
                </g>
              ))}
              {hover != null && <line x1={X(hover)} x2={X(hover)} y1="6" y2={H - 10} className="hover-line" />}
              {lines.map((l) => (
                <g key={l.id} className="cmp-line">
                  <path d={path(l.values)} fill="none" stroke={l.color} strokeWidth={l.bold ? 3 : 2} strokeDasharray={l.dash ? "6 5" : undefined} strokeLinecap="round" strokeLinejoin="round" />
                  {l.values.map((v, i) => <circle key={i} cx={X(i)} cy={Y(v)} r={hover === i ? 5 : l.bold ? 3.5 : 2.5} fill={l.color} />)}
                </g>
              ))}
            </svg>
            {hover != null && (
              <div className="trend-tip-pos" style={tipPos((X(hover) / W) * 100)}>
              <div className="trend-tip">
                <strong>{MONTHS[Number(data.months[hover].slice(5)) - 1]} {data.months[hover].slice(0, 4)}</strong>
                {lines.map((l) => <em key={l.id}><i style={{ background: l.color }} />{l.name} {l.values[hover].toFixed(2)} kg</em>)}
              </div>
              </div>
            )}
          </div>

          {friends.length > 0 && (
            <div className="legend-chips">
              <span className="legend-chip is-static"><i style={{ background: "currentColor" }} /> {t("cmp.you")}</span>
              <span className="legend-chip is-static"><i className="dash" /> {t("cmp.avg")}</span>
              {friends.map((f) => (
                <button key={f.id} type="button" aria-pressed={!!on[f.id]} className={`legend-chip ${on[f.id] ? "" : "is-off"}`}
                  onClick={() => setOn((s) => ({ ...s, [f.id]: !s[f.id] }))}>
                  <i style={{ background: colorOf[f.id] }} /> {f.name}
                </button>
              ))}
            </div>
          )}

          <ol className="rank-bars">
            {people.map((p) => (
              <li key={p.id} className={p.isMe ? "is-me" : ""}>
                <span className="rank-no">{p.rank ?? "–"}</span>
                <span className="rank-name">{p.isMe ? t("cmp.you") : p.name}</span>
                <span className="rank-track"><span className="rank-fill" style={{ width: `${(p.total / maxTotal) * 100}%` }} /></span>
                <span className="rank-val">{p.hasData === false ? t("cmp.noLogs") : `${p.total.toFixed(1)} kg`}</span>
              </li>
            ))}
          </ol>
          {friends.length === 0 && (
            <p className="field-hint">{t("cmp.invite")} <Link to="/circles">{t("cmp.manage")}</Link></p>
          )}
        </>
      )}
    </section>
  );
}
