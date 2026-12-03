import { useEffect, useMemo, useRef, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { carbonApi, challengeApi } from "../api";
import { useAuth } from "../context/AuthContext";
import AppShell from "./AppShell";
import { useT } from "../i18n/LanguageContext";
import TrendExplorer from "./TrendExplorer";
import CircleCompare from "./CircleCompare";
import CarbonPulse from "./CarbonPulse";
import { spotlightMove } from "../utils/spotlight";
import { SkeletonGrid } from "./Skeleton";
import DashHero from "./DashHero";
import Celebration from "./Celebration";
import { tierRank } from "../utils/tiers";

const cardThemes = [
  { ca: "#22d3ee", caLt: "#67e8f9", rgb: "6,182,212" },
  { ca: "#76b77a", caLt: "#9ccf9e", rgb: "118,183,122" },
  { ca: "#b9d46a", caLt: "#dbe8b4", rgb: "164,191,90" },
  { ca: "#fbbf24", caLt: "#fde68a", rgb: "251,191,36" },
];

const DOMAIN_LABEL = {
  transportation: "Transport",
  electricity: "Electricity",
  cooking_fuel: "Cooking gas",
  food: "Food",
  consumption: "Consumption",
};

/** Simple trend: compare the last value in a series against the one before it. */
const trendFor = (series) => {
  if (!series || series.length < 2) return { dir: "up", text: "—" };
  const last = series[series.length - 1];
  const prev = series[series.length - 2];
  const delta = last - prev;
  if (delta === 0) return { dir: "up", text: "→ 0" };
  return delta > 0
    ? { dir: "up", text: `↑ +${Math.abs(delta).toFixed(1)}` }
    : { dir: "down", text: `↓ -${Math.abs(delta).toFixed(1)}` };
};

export default function Dashboard() {
  const { user } = useAuth();
  const { t } = useT();
  const [data, setData] = useState(null);
  const [challenges, setChallenges] = useState(null);
  const [challengesLoading, setChallengesLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeCard, setActiveCard] = useState(1);
  const numberRefs = useRef([]);

  const load = async () => {
    try {
      setLoading(true);
      const summary = await carbonApi.summary();
      setData(summary);
      setError(null);
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // AuthContext already validates the token and refreshes the user profile
    // on boot, so calling refreshUser() here too would trigger a second
    // re-render of the nav/avatar moments after the page settles - visible
    // as a flicker. Credits are refreshed explicitly after actions that
    // change them (in Marketplace/Calculator), which is where it matters.
    load();
    challengeApi.get()
      .then((res) => setChallenges(res))
      .catch(() => setChallenges(null)) // non-fatal - dashboard still works without it
      .finally(() => setChallengesLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cards = useMemo(() => {
    if (!data) return [];
    // Defensive defaults: if the API ever returns a partial payload (a
    // half-migrated document, a slow aggregate returning early), the page
    // must still render rather than white-screening mid-presentation.
    const series = data.series || {};
    const safe = (arr) => (Array.isArray(arr) && arr.length ? arr : new Array(12).fill(0));
    const monthlyCredits = safe(series.monthlyCredits);
    const cumulativeSavedKg = safe(series.cumulativeSavedKg);
    const monthlyEmissionsKg = safe(series.monthlyEmissionsKg);
    const badgeLabel = data.badge?.label || "Seedling";
    return [
      {
        icon: "hourglass",
        label: "Time Credits",
        value: data.credits,
        unit: "cr",
        sub: `Worth <strong>${data.hours} hours</strong> of service exchange`,
        barPct: Math.min(100, Math.round((data.credits / 400) * 100)),
        series: monthlyCredits,
        unitShort: "CR",
      },
      {
        icon: "sprout",
        label: "CO₂ Saved",
        value: data.savedKg,
        unit: "kg",
        sub: `<strong>CO₂</strong> avoided versus the baseline alternative`,
        barPct: Math.min(100, Math.round((data.savedKg / 300) * 100)),
        series: cumulativeSavedKg,
        unitShort: "KG",
      },
      {
        icon: "tree",
        label: "Trees Equivalent",
        value: data.treesEquivalent,
        unit: "trees",
        sub: `Based on <strong>21 kg CO₂ / tree / year</strong> absorption`,
        barPct: Math.min(100, Math.round((data.treesEquivalent / 15) * 100)),
        series: cumulativeSavedKg.map((v) => Math.floor(v / 21)),
        unitShort: "TREES",
      },
      {
        icon: "medal",
        label: "Points",
        value: data.points,
        unit: "pts",
        sub: `Current tier: <strong>${badgeLabel}</strong>`,
        barPct: Math.min(100, Math.round((data.points / 700) * 100)),
        series: monthlyEmissionsKg,
        unitShort: "PTS",
      },
    ];
  }, [data]);

  useEffect(() => {
    if (!cards.length) return;
    const cleanups = [];
    cards.forEach((c, i) => {
      const el = numberRefs.current[i];
      if (!el) return;
      const target = c.value;
      const start = performance.now();
      const delay = 200 + i * 120;
      const duration = 1100;
      const t = window.setTimeout(() => {
        const tick = (now) => {
          const p = Math.min((now - start - delay) / duration, 1);
          const eased = 1 - Math.pow(1 - p, 4);
          el.textContent = String(Math.round(eased * target));
          if (p < 1) requestAnimationFrame(tick);
          else el.textContent = String(target);
        };
        requestAnimationFrame(tick);
      }, delay);
      cleanups.push(t);
    });
    const t2 = window.setTimeout(() => {
      document.querySelectorAll(".card-bar-fill").forEach((el, i) => {
        window.setTimeout(() => { el.style.width = (el.dataset.pct || "0") + "%"; }, i * 100);
      });
    }, 500);
    cleanups.push(t2);
    return () => cleanups.forEach((id) => clearTimeout(id));
  }, [cards]);

  if (loading) {
    return (
      <AppShell>
        <div className="section-label"><span>{t("dash.stats")}</span></div>
        <SkeletonGrid count={4} />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <div className="empty-state">
          <h3>Could not load your dashboard</h3>
          <p>{error}</p>
          <button className="btn btn--primary" onClick={load}>Try again</button>
        </div>
      </AppShell>
    );
  }

  const hasData = data.activityCount > 0;
  const initial = (user?.firstName || data.user.name || "?").charAt(0).toUpperCase();

  return (
    <AppShell>
      <DashHero
        name={user?.firstName ? `${user.firstName} ${user.lastName}` : data.user.name}
        initial={initial}
        avatarUrl={user?.avatarUrl}
        badgeLabel={data.badge?.label || "Seedling"}
        savedKg={data.savedKg ?? 0}
        engagement={data.engagement}
      />
      <Celebration
        userId={user?.id || data.user?.id}
        snapshot={{ tierKey: data.badge?.key || "seedling", tierRank: tierRank(data.badge?.key), tierLabel: data.badge?.label || "Seedling",
          exchanges: data.completedTransactions ?? 0, streak: data.engagement?.streakDays ?? 0 }}
      />

      <CarbonPulse
        savedKg={data.savedKg ?? 0}
        credits={data.credits ?? 0}
        exchanges={data.completedTransactions ?? 0}
      />

      {hasData && (
        <nav className="quick-actions" aria-label={t("dash.todo")}>
          <p className="quick-actions-title">{t("dash.todo")}</p>
          <div className="quick-actions-row">
            <Link to="/calculator" className="qa-btn"><Icon name="plus" size={18} /> {t("dash.qLog")}</Link>
            <Link to="/marketplace?tab=help" className="qa-btn"><Icon name="hand" size={18} /> {t("help.tab")}</Link>
            <Link to="/marketplace?tab=post" className="qa-btn"><Icon name="handshake" size={18} /> {t("dash.qOffer")}</Link>
            <Link to="/insights" className="qa-btn"><Icon name="insights" size={18} /> {t("dash.qTips")}</Link>
          </div>
        </nav>
      )}

      {!hasData && (
        <div className="empty-state">
          <IconTile name="sprout" size={26} className="empty-state-icon" />
          <h3>Your dashboard is waiting for data</h3>
          <p>
            Run the Carbon Calculator to log a trip, meal, or electricity use — or complete a
            Time Bank exchange, which creates a carbon record automatically for linked categories.
          </p>
          <div className="empty-actions">
            <Link to="/calculator" className="btn btn--primary">Open Carbon Calculator</Link>
            <Link to="/marketplace" className="btn btn--ghost">Browse Time Bank</Link>
          </div>
        </div>
      )}

      <div className="section-label"><span>{t("dash.stats")}</span></div>

      <section className="stats-grid">
        {cards.map((c, i) => (
          <button
            type="button"
            key={c.label}
            className={`card stat-card spotlight${activeCard === i ? " active" : ""}`}
            style={{ animationDelay: `${0.1 + i * 0.1}s` }}
            onClick={() => setActiveCard(i)}
            onMouseMove={spotlightMove}
            aria-pressed={activeCard === i}
          >
            <div className="card-header">
              <IconTile name={c.icon} size={20} className="card-icon" />
              <span className={`card-trend ${trendFor(c.series).dir}`}>{trendFor(c.series).text}</span>
            </div>
            <p className="card-label">{c.label}</p>
            <div className="card-value-row">
              <span className="card-number" ref={(el) => (numberRefs.current[i] = el)}>0</span>
              {c.unit && <span className="card-unit">{c.unit}</span>}
            </div>
            <p className="card-sub" dangerouslySetInnerHTML={{ __html: c.sub }} />
            <div className="card-bar-track">
              <div className="card-bar-fill" style={{ width: "0%" }} data-pct={c.barPct} />
            </div>
          </button>
        ))}
      </section>

      {!challengesLoading && challenges?.challenges?.length > 0 && (
        <>
          <div className="section-label"><span>{t("dash.challenges")}</span></div>
          <div className="panel spotlight" onMouseMove={spotlightMove}>
            <div className="challenge-week-head">
              <span>Week {challenges.weekKey?.split("-W")[1]}</span>
              <span>{challenges.daysLeft} {challenges.daysLeft === 1 ? "day" : "days"} left</span>
            </div>
            <div className="challenge-list">
              {challenges.challenges.map((c) => {
                const pct = Math.min(100, Math.round((c.progress / c.target) * 100));
                return (
                  <div key={c.id} className={`challenge-row${c.isComplete ? " is-complete" : ""}`}>
                    <IconTile emoji={c.icon} size={16} className="challenge-icon" />
                    <div className="challenge-body">
                      <div className="challenge-row-head">
                        <p className="challenge-title">{c.title}</p>
                        <span className="challenge-points">
                          {c.isComplete ? <Icon name="check" size={13} /> : null}+{c.pointsReward} pts
                        </span>
                      </div>
                      <p className="challenge-desc">{c.description}</p>
                      <div className="challenge-track">
                        <div className="challenge-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="challenge-progress-text">
                        {c.progress} / {c.target}
                        {c.category === "carbon" && c.id === "save_five_kg" ? " kg" : ""}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className="section-label"><span>{t("dash.story")}</span></div>
      <TrendExplorer series={data.series} />

      <div className="section-label"><span>{t("dash.compare")}</span></div>
      <CircleCompare />

      {(data.byDomain?.length || 0) > 0 && (
        <>
          <div className="section-label"><span>Emissions By Domain</span></div>
          <section className="panel spotlight" onMouseMove={spotlightMove}>
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {(data.byDomain || []).map((d) => {
                const total = (data.byDomain || []).reduce((a, b) => a + b.emissionsKg, 0) || 1;
                const pct = Math.round((d.emissionsKg / total) * 100);
                return (
                  <div key={d.domain} className="domain-row">
                    <div className="domain-head">
                      <span>{DOMAIN_LABEL[d.domain] || d.domain}</span>
                      <strong>{Number(d.emissionsKg).toFixed(2)} kg</strong>
                    </div>
                    <div className="domain-track"><div className="domain-fill" style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </AppShell>
  );
}
