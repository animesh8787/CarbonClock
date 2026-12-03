import { useEffect, useState } from "react";
import Icon, { IconTile } from "./Icon";
import toast from "react-hot-toast";
import { adminApi } from "../api";
import AppShell from "./AppShell";
import { spotlightMove } from "../utils/spotlight";
import { SkeletonGrid } from "./Skeleton";
import { fmtIst, fmtIstTime } from "../utils/format";
import DisputeDesk from "./DisputeDesk";
import RiskDesk from "./RiskDesk";

const DOMAIN_LABEL = { transportation: "Transport", electricity: "Electricity", cooking_fuel: "Cooking gas", food: "Food", consumption: "Consumption" };
const STATUS_ORDER = ["REQUESTED", "ACCEPTED", "EXECUTED", "COMPLETED", "DISPUTED", "CANCELLED"];
const pct = (v) => (v === null || v === undefined ? "—" : `${v}%`);

function Tile({ label, value, sub }) {
  return (
    <div className="card stat-card spotlight" onMouseMove={spotlightMove}>
      <p className="card-label">{label}</p>
      <div className="card-value-row"><span className="card-number">{value}</span></div>
      {sub && <p className="card-sub">{sub}</p>}
    </div>
  );
}

function WeekBars({ rows, title }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="panel spotlight" onMouseMove={spotlightMove}>
      <p className="card-label">{title}</p>
      <div className="week-bars">
        {rows.map((r) => (
          <div key={r.week} className="week-col" title={`Week of ${r.week}: ${r.count}`}>
            <span className="week-val">{r.count}</span>
            <div className="week-fill" style={{ height: `${Math.max(4, (r.count / max) * 100)}%` }} />
            <span className="week-label">{r.week.slice(5)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Admin-only usage & impact analytics — the evidence for proposal Objective 5. */
export default function AdminAnalytics() {
  const [data, setData] = useState(null);
  const [feedback, setFeedback] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([adminApi.analytics(), adminApi.feedback()])
      .then(([a, f]) => { setData(a); setFeedback(f || []); })
      .catch((err) => { setError(err.message); toast.error(err.message); });
  }, []);

  // One tree for loading, error and loaded: the desks keep their place, so they fetch once.
  return (
    <AppShell wide={!error}>
      {error ? (
        <div className="empty-state"><h3>Analytics unavailable</h3><p>{error}</p></div>
      ) : data ? (
        <Report data={data} feedback={feedback} />
      ) : (
        <>
          <div className="section-label"><span>Usage & impact</span></div>
          <SkeletonGrid count={4} />
        </>
      )}
      <DisputeDesk />
      <RiskDesk />
    </AppShell>
  );
}

function Report({ data, feedback }) {
  const { totals, engagement, timeBank, carbon, behaviourChange, growth, feedback: fb } = data;
  const b = behaviourChange;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">Admin</p>
          <h1 className="page-title">Usage &amp; impact</h1>
          <p className="page-sub">
            Evidence for the system-evaluation objective: participation, behaviour change,
            time-bank reliability and user satisfaction. Generated {fmtIstTime(data.generatedAt)}.
          </p>
        </div>
      </div>

      <div className="section-label"><span>Participation</span></div>
      <section className="stats-grid">
        <Tile label="Registered users" value={totals.users} sub={`${totals.verifiedUsers} verified · ${totals.groups} circles`} />
        <Tile label="Active (30 days)" value={engagement.activeUsers30d} sub={`${pct(engagement.activeRate30dPct)} of users · ${engagement.activeUsers7d} in last 7 days`} />
        <Tile label="Carbon activities" value={carbon.activities} sub={`${carbon.timeBankLinkedActivities} created by time-bank exchanges`} />
        <Tile label="CO₂e avoided" value={`${carbon.savedKg} kg`} sub={`${carbon.emissionsKg} kg emitted (logged)`} />
      </section>

      <div className="section-label"><span>Behaviour change · last 30 days vs the 30 before</span></div>
      <section className="stats-grid">
        <Tile label="Users compared" value={b.comparableUsers} sub="Have data in both windows" />
        <Tile label="Reduced emissions" value={pct(b.reducedPct)} sub="Share of compared users" />
        <Tile label="Average change" value={b.avgChangePct === null ? "—" : `${b.avgChangePct > 0 ? "+" : ""}${b.avgChangePct}%`} sub="Negative is better" />
        <Tile label="Activities / active user" value={engagement.activitiesPerActiveUser} />
      </section>

      <div className="section-label"><span>Time bank reliability</span></div>
      <section className="stats-grid">
        <Tile label="Exchanges" value={timeBank.transactions} sub={STATUS_ORDER.filter((s) => timeBank.byStatus[s]).map((s) => `${timeBank.byStatus[s]} ${s.toLowerCase()}`).join(" · ") || "No exchanges yet"} />
        <Tile label="Completion rate" value={pct(timeBank.completionRatePct)} />
        <Tile label="Hours exchanged" value={timeBank.hoursExchanged} sub={`${timeBank.creditsCirculated} credits moved`} />
        <Tile label="Avg service rating" value={timeBank.avgServiceRating ?? "—"} sub={`${timeBank.ratedServices} rated`} />
      </section>

      <div className="section-label"><span>Growth · last 8 weeks</span></div>
      <div className="two-col">
        <WeekBars rows={growth.signupsPerWeek} title="New sign-ups per week" />
        <WeekBars rows={growth.activitiesPerWeek} title="Carbon activities per week" />
      </div>

      {carbon.byDomain.length > 0 && (
        <>
          <div className="section-label"><span>Activity by domain</span></div>
          <div className="panel spotlight" onMouseMove={spotlightMove}>
            {carbon.byDomain.map((d) => (
              <div key={d.domain} className="domain-row">
                <div className="domain-head"><span>{DOMAIN_LABEL[d.domain] || d.domain}</span><strong>{d.count} logs · {d.emissionsKg} kg</strong></div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-label"><span>User feedback · {fb.count} responses · avg {fb.avgSatisfaction ?? "—"} / 5</span></div>
      {feedback.length === 0 ? (
        <div className="empty-state"><h3>No feedback yet</h3><p>Responses from the Feedback button appear here.</p></div>
      ) : (
        <div className="panel feedback-list">
          {feedback.map((f) => (
            <div key={f.id} className="feedback-item">
              <div className="feedback-item-head">
                <span className="feedback-stars" aria-label={`${f.rating} of 5`}>{[1, 2, 3, 4, 5].map((n) => <Icon key={n} name="star" size={13} fill={n <= f.rating ? "currentColor" : "none"} className={n <= f.rating ? "" : "is-off"} />)}</span>
                <span className="feedback-cat">{f.category}</span>
                <span className="feedback-meta">{f.user?.name || "Deleted user"} · {f.page || "—"} · {fmtIst(f.createdAt)}</span>
              </div>
              {f.message && <p className="feedback-msg">{f.message}</p>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
