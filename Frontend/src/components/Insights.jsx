import { useEffect, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { insightsApi } from "../api";
import useInsights from "../hooks/useInsights";
import AppShell from "./AppShell";
import { spotlightMove } from "../utils/spotlight";
import { SkeletonList } from "./Skeleton";
import { useT } from "../i18n/LanguageContext";

const TIER_LABEL = {
  cold: "Cold start — not enough data yet",
  developing: "Developing — building a picture of your habits",
  established: "Established — high-confidence personalization",
};

export default function Insights() {
  const { t } = useT();
  const { data: result, loading, reload: load } = useInsights();
  // Tracks in-flight/just-completed feedback per recommendationId, so a
  // button shows an immediate confirmed state before the list reloads -
  // { [id]: 'sending' | 'accepted' | 'dismissed' }
  const [feedbackState, setFeedbackState] = useState({});

  const insights = result?.insights || [];
  const isEngine = result?.source === "linucb_engine";
  // Anything that isn't a live engine answer: rule tips, server-cached or device-cached set
  const isFallback = Boolean(result) && result.source !== "linucb_engine";
  const monthlyOf = (ins) => (typeof ins.monthlyKgProjection === "number" ? ins.monthlyKgProjection
    : typeof ins.weeklyKgProjection === "number" ? ins.weeklyKgProjection * 4.33
    : Number(String(ins.stat || "").match(/([\d.]+)\s*kg[^/]*a month/i)?.[1]) || 0);
  const potentialKg = insights.reduce((sum, ins) => sum + (feedbackState[ins.recommendationId] === "dismissed" ? 0 : monthlyOf(ins)), 0);
  const confidencePct = Math.round(((result?.profile?.overallConfidence) ?? (isEngine ? 0 : 0.5)) * 100);
  const acceptedCount = Object.values(feedbackState).filter((v) => v === "accepted").length;
  const ago = (m) => (m == null ? "" : m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`);

  const submitFeedback = async (recommendationId, eventType, uiLabel) => {
    if (!recommendationId || feedbackState[recommendationId]) return;
    setFeedbackState((s) => ({ ...s, [recommendationId]: "sending" }));
    try {
      const res = await insightsApi.feedback(recommendationId, eventType);
      setFeedbackState((s) => ({ ...s, [recommendationId]: eventType }));
      // A "stale" response means the engine restarted since this list was
      // rendered - the click is still acknowledged, we just tell the truth
      // about whether it influenced the model rather than claiming it did.
      if (res?.data?.stale || res?.data?.queued) {
        toast(res.message || "Noted.", { icon: <Icon name="check" className="ic--ok" /> });
      } else {
        toast.success(`${uiLabel} — the engine will factor this into what it shows you next.`);
      }
      // Reload shortly after, so the list visibly updates - this is the
      // moment that actually demonstrates the engine learned something,
      // not just that a click was registered.
      setTimeout(() => load(true), 900);
    } catch (err) {
      setFeedbackState((s) => {
        const next = { ...s };
        delete next[recommendationId];
        return next;
      });
      toast("Couldn't send that right now — it will refresh shortly.", { icon: <Icon name="clock" /> });
      load(true);
    }
  };

  return (
    <AppShell wide>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{t("ins.eyebrow")}</p>
          <h1 className="page-title">{t("ins.title")}</h1>
          <p className="page-sub">
            {isEngine
              ? "Live recommendations from the LinUCB contextual-bandit recommendation engine, learning from your real activity."
              : "Recommendations computed from your own logged data."}
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn--ghost" onClick={() => load()}>{t("common.refresh")}</button>
        </div>
      </div>

      {!loading && isFallback && (
        <div className="panel engine-status-banner">
          <p>
            <span className="trip-dot" aria-hidden="true" />{" "}
            {result.source === "linucb_cached"
              ? `Showing your last personalised set (${ago(result.cachedMinutesAgo)}) plus tips from your latest activity while the learning engine reconnects.`
              : result.source === "device_cache"
              ? result.cachedMinutesAgo != null
                ? `You're offline — showing the suggestions saved on this device (${ago(result.cachedMinutesAgo)}).`
                : "You're offline — here are a few everyday tips until the connection is back."
              : "Suggestions from your recent activity while the learning engine warms up."}{" "}
            This updates by itself; your “I'll try this” choices are saved and sent when it's back.
          </p>
        </div>
      )}

      {!loading && insights.length > 0 && (
        <div className="panel insight-band spotlight" onMouseMove={spotlightMove}>
          <div className="insight-ring" style={{ "--p": confidencePct / 100 }}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="52" className="ring-bg" />
              <circle cx="60" cy="60" r="52" className="ring-fg" pathLength="100" strokeDasharray={`${confidencePct} 100`} />
            </svg>
            <div><strong>{confidencePct}%</strong><span>{isEngine ? "data confidence" : "rule-based"}</span></div>
          </div>
          <div className="insight-band-main">
            <p className="card-label" style={{ margin: 0 }}>If you follow these {insights.length} tips</p>
            <p className="insight-band-value">~{potentialKg.toFixed(1)} <em>kg CO₂e / month</em></p>
            <p className="field-hint" style={{ margin: 0 }}>
              ≈ {Math.round(potentialKg * 12 / 21)} {Math.round(potentialKg * 12 / 21) === 1 ? "tree" : "trees"}' worth of absorption a year · each tip below shows its own share.
            </p>
          </div>
          {isEngine && result?.profile && (
            <div className="insight-band-side">
              <div><span>Personalization</span><strong>{(TIER_LABEL[result.profile.confidenceTier] || result.profile.confidenceTier || "").split(" — ")[0]}</strong></div>
              <div><span>Active days (30d)</span><strong>{result.profile.activeDays}</strong></div>
              <div><span>Tips you accepted</span><strong>{acceptedCount}</strong></div>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <SkeletonList count={3} />
      ) : insights.length === 0 ? (
        <div className="empty-state">
          <IconTile name="insights" size={26} className="empty-state-icon" />
          <h3>No insights yet</h3>
          <p>Log some activity in the Carbon Calculator and check back.</p>
          <Link to="/calculator" className="btn btn--primary">Open Calculator</Link>
        </div>
      ) : (
        <div className="insights-grid">
          {insights.map((ins, i) => {
            const fb = feedbackState[ins.recommendationId];
            const isDecided = fb === "accepted" || fb === "dismissed";
            return (
              <article
                key={ins.recommendationId || i}
                className={`insight-card spotlight${isDecided ? " insight-card--decided" : ""}`}
                style={{ animationDelay: `${i * 0.08}s` }}
                onMouseMove={spotlightMove}
              >
                <IconTile name={ins.category || ins.domain} emoji={ins.icon} size={20} className="insight-icon" />
                <div style={{ flex: 1 }}>
                  <h3 className="insight-title">{ins.title}</h3>
                  <p className="insight-body">{ins.body}</p>

                  <div className="insight-meta-row">
                    {ins.stat && <span className="insight-stat">{ins.stat}</span>}
                    {typeof ins.percentReduction === "number" && ins.percentReduction > 0 && (
                      <span className="chip chip--green">−{ins.percentReduction}%</span>
                    )}
                    {ins.difficulty && <span className="chip chip--cyan">{ins.difficulty}</span>}
                    {typeof ins.confidence === "number" && (
                      <span className="chip">confidence {Math.round(ins.confidence * 100)}%</span>
                    )}
                  </div>

                  {(ins.weeklyKgProjection || ins.monthlyKgProjection) && (
                    <div className="insight-projection-row">
                      {typeof ins.weeklyKgProjection === "number" && (
                        <span>~{ins.weeklyKgProjection} kg CO2e / week</span>
                      )}
                      {typeof ins.monthlyKgProjection === "number" && (
                        <span>~{ins.monthlyKgProjection} kg CO2e / month</span>
                      )}
                    </div>
                  )}

                  {ins.tradeoffNote && (
                    <p className="insight-tradeoff"><Icon name="info" size={14} /> {ins.tradeoffNote}</p>
                  )}

                  {ins.recommendationId && (
                    <div className="insight-feedback-row">
                      {fb === "accepted" ? (
                        <span className="chip chip--green"><Icon name="check" size={13} /> Marked as accepted</span>
                      ) : fb === "dismissed" ? (
                        <span className="chip">Dismissed</span>
                      ) : (
                        <>
                          <button
                            className="btn btn--primary btn--sm"
                            disabled={fb === "sending"}
                            onClick={() => submitFeedback(ins.recommendationId, "accepted", "Accepted")}
                          >
                            {fb === "sending" ? "…" : <><Icon name="check" size={15} /> {t("ins.try")}</>}
                          </button>
                          <button
                            className="btn btn--ghost btn--sm"
                            disabled={fb === "sending"}
                            onClick={() => submitFeedback(ins.recommendationId, "dismissed", "Dismissed")}
                          >
                            {t("ins.notForMe")}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="section-label"><span>How This Works</span></div>
      <div className="panel">
        <p style={{ color: "var(--text-2)", fontSize: "0.86rem", lineHeight: 1.7, margin: 0 }}>
          {isEngine ? (
            <>
              These recommendations come from a real contextual bandit (LinUCB), blended with a
              hand-tuned rules engine over a 104-entry curated knowledge base. It mines patterns
              from your actual logged activity, scores candidate recommendations against your data
              confidence tier, and prices every option using the same scientific emission factor
              table (DEFRA, CEA India, Poore & Nemecek 2018) as the Carbon Calculator — see
              SCIENTIFIC_BASIS.md. Clicking "I'll try this" or "Not for me" above genuinely feeds
              back into the model — it updates a shared LinUCB weight and your personal profile in
              the engine's memory, and the very next refresh reflects it.
            </>
          ) : (
            <>
              This fallback engine is rule-based, not a generated response from a language model.
              It reads your last 30 days of carbon activity and time-bank transactions and surfaces
              the patterns with the largest potential impact using the same cited emission factor
              data as the Carbon Calculator. Every number shown is computed directly from your
              data, not estimated by a model.
            </>
          )}
        </p>
      </div>
    </AppShell>
  );
}
