import { useMemo } from "react";

/**
 * Animated SVG banner for the dashboard - a continuously moving "carbon flow"
 * showing the two halves of the product feeding one another: time-bank
 * exchanges on the left, carbon savings on the right, particles travelling
 * between them.
 *
 * Pure SVG + CSS animation (no canvas, no library, no video file) so it costs
 * nothing to load, scales crisply on any screen, and respects
 * prefers-reduced-motion via the global rule in cc-app.css.
 */
export default function CarbonPulse({ savedKg = 0, credits = 0, exchanges = 0 }) {
  // Deterministic particle offsets so the animation looks organic but never
  // reshuffles between renders (which would cause visible jitter).
  const particles = useMemo(
    () => Array.from({ length: 9 }, (_, i) => ({
      id: i,
      delay: (i * 0.9).toFixed(2),
      dur: (7 + (i % 4) * 1.6).toFixed(2),
      y: 34 + ((i * 17) % 62),
      r: 2 + (i % 3),
      op: 0.35 + (i % 4) * 0.16,
    })),
    []
  );

  return (
    <div className="pulse-banner">
      <svg viewBox="0 0 900 150" preserveAspectRatio="xMidYMid slice" className="pulse-svg">
        <defs>
          <linearGradient id="pulseFlow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6b7a4b" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#b9d46a" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#cdd3ad" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id="pulseLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#b9d46a" stopOpacity="0" />
            <stop offset="35%" stopColor="#b9d46a" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#cdd3ad" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Layered flowing waves */}
        <path className="pulse-wave pulse-wave--1"
          d="M0,96 C140,66 250,120 400,90 C560,58 690,110 900,78 L900,150 L0,150 Z"
          fill="url(#pulseFlow)" />
        <path className="pulse-wave pulse-wave--2"
          d="M0,110 C160,86 260,132 420,104 C580,76 720,124 900,96 L900,150 L0,150 Z"
          fill="url(#pulseFlow)" opacity="0.55" />

        {/* The travelling signal line */}
        <path className="pulse-line"
          d="M0,96 C140,66 250,120 400,90 C560,58 690,110 900,78"
          fill="none" stroke="url(#pulseLine)" strokeWidth="2" />

        {/* Particles drifting left -> right, representing activity flowing through */}
        {particles.map((p) => (
          <circle key={p.id} className="pulse-particle" cx="-20" cy={p.y} r={p.r}
            fill="#b9d46a" opacity={p.op}
            style={{ animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }} />
        ))}
      </svg>

      <div className="pulse-stats">
        <div className="pulse-stat">
          <span className="pulse-stat-value">{credits}</span>
          <span className="pulse-stat-label">credits held</span>
        </div>
        <span className="pulse-link" aria-hidden="true">
          <span className="pulse-link-dot" />
          <span className="pulse-link-dot" />
          <span className="pulse-link-dot" />
        </span>
        <div className="pulse-stat">
          <span className="pulse-stat-value">{savedKg}<em>kg</em></span>
          <span className="pulse-stat-label">CO₂e avoided</span>
        </div>
        <span className="pulse-link" aria-hidden="true">
          <span className="pulse-link-dot" />
          <span className="pulse-link-dot" />
          <span className="pulse-link-dot" />
        </span>
        <div className="pulse-stat">
          <span className="pulse-stat-value">{exchanges}</span>
          <span className="pulse-stat-label">exchanges</span>
        </div>
      </div>
    </div>
  );
}
