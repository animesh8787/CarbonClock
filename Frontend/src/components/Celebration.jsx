import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { useT } from "../i18n/LanguageContext";

const STREAK_MARKS = [7, 30, 100];

/**
 * Works out which milestone (if any) is new since this device last saw the
 * dashboard. The first visit only records a baseline - nobody gets a
 * celebration for things they did before the feature existed.
 */
export const nextMilestone = (prev, now) => {
  if (!prev) return null;
  if (now.tierKey && prev.tierKey && now.tierKey !== prev.tierKey && (now.tierRank ?? 0) > (prev.tierRank ?? 0)) {
    return { kind: "tier", tier: now.tierLabel };
  }
  if ((prev.exchanges ?? 0) === 0 && now.exchanges > 0) return { kind: "firstEx" };
  const mark = STREAK_MARKS.filter((m) => now.streak >= m && (prev.streakBest ?? 0) < m).pop();
  if (mark) return { kind: "streak", n: mark };
  return null;
};

const storeKey = (userId) => `cc_milestones_${userId}`;
const read = (userId) => { try { return JSON.parse(localStorage.getItem(storeKey(userId)) || "null"); } catch { return null; } };
const write = (userId, v) => { try { localStorage.setItem(storeKey(userId), JSON.stringify(v)); } catch { /* private mode */ } };

/** One-time celebration for a new level, a first exchange or a streak milestone. */
export default function Celebration({ userId, snapshot }) {
  const { t } = useT();
  const [m, setM] = useState(null);

  useEffect(() => {
    if (!userId || !snapshot) return;
    const prev = read(userId);
    const found = nextMilestone(prev, snapshot);
    write(userId, { ...snapshot, streakBest: Math.max(snapshot.streak || 0, prev?.streakBest || 0) });
    if (!found) return undefined;
    // wait for the page's entrance animation to finish before celebrating
    const id = setTimeout(() => setM(found), 700);
    return () => clearTimeout(id);
  }, [userId, snapshot?.tierKey, snapshot?.exchanges, snapshot?.streak]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!m) return undefined;
    const onKey = (e) => e.key === "Escape" && setM(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [m]);

  const okRef = useRef(null);
  useEffect(() => { if (m) okRef.current?.focus({ preventScroll: true }); }, [m]);

  if (!m) return null;
  const title = m.kind === "tier" ? t("cel.tier", { tier: m.tier }) : m.kind === "firstEx" ? t("cel.firstEx") : t("cel.streak", { n: m.n });
  const hint = m.kind === "tier" ? t("cel.tierHint") : m.kind === "firstEx" ? t("cel.firstExHint") : t("cel.streakHint", { n: m.n });
  const icon = m.kind === "tier" ? "medal" : m.kind === "firstEx" ? "handshake" : "flame";

  // rendered at the app root (outside the animated page) so it is always
  // centred on the screen and opening it never scrolls the page
  const host = (typeof document !== "undefined" && document.querySelector(".cc-root")) || document.body;
  return createPortal(
    <div className="modal-backdrop celebrate-backdrop" onClick={() => setM(null)}>
      <div className="modal-panel celebrate" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 22 }, (_, i) => <i key={i} style={{ "--i": i }} />)}
        </div>
        <span className="celebrate-icon"><Icon name={icon} size={34} /></span>
        <h3>{title}</h3>
        <p>{hint}</p>
        <button ref={okRef} className="btn btn--primary" onClick={() => setM(null)}>{t("cel.ok")}</button>
      </div>
    </div>,
    host
  );
}
