import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon";
import { useT } from "../i18n/LanguageContext";

/** Average petrol car, DEFRA 2024 - the same factor the server uses for the
 *  "saved" baseline (SCIENTIFIC_BASIS.md §2), in g CO₂ per km. */
const PETROL_G_PER_KM = 170;
/** One domestic LPG cylinder: 14.2 kg × 2.985 kg CO₂/kg (IPCC 2006). */
const LPG_CYLINDER_KG = 14.2 * 2.985;
/** Average Indian footprint ≈ 2 t CO₂ a year ≈ 5.5 kg a day. */
const AVG_INDIAN_KG_DAY = 5.5;

export const greetingKey = (date = new Date()) => {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(date));
  return h >= 5 && h < 12 ? "dash.morning" : h >= 12 && h < 17 ? "dash.afternoon" : h >= 17 && h < 22 ? "dash.evening" : "dash.night";
};

/** Everyday comparisons for the CO₂ a user has saved (only shown when > 0). */
export const equivalents = (savedKg = 0) => {
  if (!(savedKg > 0)) return [];
  const round = (n) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);
  return [
    { key: "dash.eqKm", n: round((savedKg * 1000) / PETROL_G_PER_KM), icon: "petrol_car" },
    { key: "dash.eqDays", n: round(savedKg / AVG_INDIAN_KG_DAY), icon: "calendar" },
    { key: "dash.eqLpg", n: round(savedKg / LPG_CYLINDER_KG), icon: "lpg_cylinder" },
  ].filter((e) => e.n > 0);
};

/**
 * Dashboard welcome band: greeting (IST time of day), who you are, your
 * logging streak and today's total on the left; this week's low-carbon trip
 * goal as a ring on the right. Everything comes from the dashboard summary
 * the page already loads - no extra request.
 */
export default function DashHero({ name, initial, avatarUrl, badgeLabel, savedKg, engagement }) {
  const { t } = useT();
  const eqs = equivalents(savedKg);
  const [eqIndex, setEqIndex] = useState(0);
  useEffect(() => {
    if (eqs.length < 2) return undefined;
    const id = setInterval(() => setEqIndex((i) => (i + 1) % eqs.length), 5000);
    return () => clearInterval(id);
  }, [eqs.length]);

  const e = engagement;
  const goal = e?.weeklyTripGoal || 5;
  const trips = e?.weekLowCarbonTrips || 0;
  const pct = Math.min(100, Math.round((trips / goal) * 100));
  const eq = eqs[eqIndex % (eqs.length || 1)];

  return (
    <section className="dash-hero">
      <div className="dash-hero-main">
        <div className="dash-hero-id">
          <div className="dash-avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : initial}</div>
          <div>
            <p className="dash-greeting">{t(greetingKey())},</p>
            <h1 className="profile-name dash-name">{name}</h1>
          </div>
        </div>
        <div className="dash-chips">
          <span className="chip chip--green"><Icon name="leaf" size={14} /> {badgeLabel}</span>
          {e && (e.streakDays > 0
            ? <span className="chip dash-streak"><Icon name="flame" size={14} /> {t("dash.streak", { n: e.streakDays })}</span>
            : <span className="chip">{t("dash.streakStart")}</span>)}
          {e && e.loggedToday > 0 && <span className="chip"><Icon name="check" size={14} /> {t("dash.today", { n: e.loggedToday })}</span>}
        </div>
        {e && (
          <p className="dash-today">
            {e.loggedToday > 0 ? t("dash.todayKg", { kg: e.todayEmissionsKg.toFixed(2) }) : t("dash.todayNone")}
          </p>
        )}
        {eq && (
          <p className="dash-equal" key={eqIndex} aria-live="polite">
            <Icon name={eq.icon} size={16} /> {t("dash.equals", { kg: savedKg })} <strong>{t(eq.key, { n: eq.n })}</strong>
          </p>
        )}
      </div>

      {e && (
        <div className="panel dash-goal">
          <div className="goal-ring" role="img" aria-label={`${trips} of ${goal} low-carbon trips this week`}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="50" className="ring-bg" />
              <circle cx="60" cy="60" r="50" className="ring-fg" pathLength="100" strokeDasharray={`${pct} 100`} />
              {Array.from({ length: goal }, (_, i) => {
                const a = ((i + 0.5) / goal) * 2 * Math.PI;
                return <circle key={i} cx={60 + 50 * Math.sin(a)} cy={60 - 50 * Math.cos(a)} r="3.2" className={i < trips ? "goal-pip is-on" : "goal-pip"} />;
              })}
            </svg>
            <div><strong>{trips}</strong><span>/ {goal}</span></div>
          </div>
          <div className="dash-goal-copy">
            <p className="card-label" style={{ margin: 0 }}>{t("dash.goalTitle")}</p>
            <p className="dash-goal-hint">{trips >= goal ? t("dash.goalDone") : t("dash.goalHint", { n: goal - trips })}</p>
            <Link to="/calculator" className="text-link">{t("dash.logTrip")} <Icon name="up" size={13} /></Link>
          </div>
        </div>
      )}
    </section>
  );
}
