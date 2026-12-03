import { useEffect, useMemo, useState } from "react";

/**
 * The CarbonClock dial that sits behind every app page.
 *
 * One clock everywhere (same bezel ticks, same leaf-tipped hand) so the app
 * reads as one product; each section shows a different face inside the dial
 * and the hand points to that section's "hour". Moving between pages sweeps
 * the hand forward from where it was, like a real clock.
 *
 * Purely decorative: aria-hidden, no pointer events, no layout impact.
 */
export const SECTIONS = {
  dashboard: { hour: 0, face: "plain" },
  calculator: { hour: 2, face: "contour" },
  timebank: { hour: 4, face: "ripples" },
  circles: { hour: 6, face: "people" },
  insights: { hour: 8, face: "stars" },
  admin: { hour: 9, face: "grid" },
  leaderboard: { hour: 10, face: "rays" },
  profile: { hour: 11, face: "contour" },
};

export const sectionOf = (pathname = "") => {
  const p = pathname.toLowerCase();
  if (p.startsWith("/calculator")) return "calculator";
  if (p.startsWith("/marketplace")) return "timebank";
  if (p.startsWith("/circles")) return "circles";
  if (p.startsWith("/insights")) return "insights";
  if (p.startsWith("/leaderboard")) return "leaderboard";
  if (p.startsWith("/profile")) return "profile";
  if (p.startsWith("/admin")) return "admin";
  return "dashboard";
};

let lastAngle = null; // survives page changes (AppShell remounts per page)

const C = 300;
const pt = (r, deg) => [C + r * Math.sin((deg * Math.PI) / 180), C - r * Math.cos((deg * Math.PI) / 180)];

function Face({ kind }) {
  switch (kind) {
    case "contour":
      return (
        <g className="clock-face-lines">
          {Array.from({ length: 9 }, (_, i) => {
            const y = 150 + i * 36;
            return <path key={i} d={`M60 ${y} C 170 ${y - 40 + (i % 3) * 18}, 260 ${y + 46}, 330 ${y - 6} S 480 ${y - 44 + (i % 2) * 30}, 560 ${y + 8}`} />;
          })}
        </g>
      );
    case "ripples":
      return (
        <g className="clock-face-lines">
          {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={C} cy={C} r={34 + i * 30} strokeDasharray={i % 2 ? "4 10" : undefined} />)}
        </g>
      );
    case "people": {
      const n = 12;
      const nodes = Array.from({ length: n }, (_, i) => pt(150, (i * 360) / n));
      return (
        <g className="clock-face-lines">
          {nodes.map(([x, y], i) => {
            const [x2, y2] = nodes[(i + 4) % n];
            return <line key={`l${i}`} x1={x} y1={y} x2={x2} y2={y2} />;
          })}
          {nodes.map(([x, y], i) => <circle key={`c${i}`} cx={x} cy={y} r={i % 3 ? 7 : 10} className="clock-face-dot" />)}
        </g>
      );
    }
    case "stars": {
      const s = [[200, 190], [262, 236], [330, 182], [384, 262], [452, 214], [306, 330], [214, 312], [404, 372], [250, 420], [348, 432]];
      const links = [[0, 1], [1, 2], [2, 4], [1, 5], [5, 3], [3, 4], [5, 6], [3, 7], [6, 8], [8, 9], [9, 7]];
      return (
        <g className="clock-face-lines">
          {links.map(([a, b], i) => <line key={i} x1={s[a][0]} y1={s[a][1]} x2={s[b][0]} y2={s[b][1]} />)}
          {s.map(([x, y], i) => <circle key={`s${i}`} cx={x} cy={y} r={i % 3 ? 5 : 8} className="clock-face-dot" />)}
        </g>
      );
    }
    case "rays":
      return (
        <g className="clock-face-lines">
          {Array.from({ length: 16 }, (_, i) => { const [x, y] = pt(205, i * 22.5); return <line key={i} x1={C} y1={C} x2={x} y2={y} />; })}
          <circle cx={C} cy={C} r={70} />
        </g>
      );
    case "grid":
      return (
        <g className="clock-face-lines">
          {Array.from({ length: 9 }, (_, i) => <line key={`v${i}`} x1={140 + i * 40} y1={90} x2={140 + i * 40} y2={510} />)}
          {Array.from({ length: 9 }, (_, i) => <line key={`h${i}`} x1={90} y1={140 + i * 40} x2={510} y2={140 + i * 40} />)}
        </g>
      );
    default:
      return (
        <g className="clock-face-lines">
          {Array.from({ length: 12 }, (_, i) => { const [x, y] = pt(186, i * 30); return <circle key={i} cx={x} cy={y} r={3} className="clock-face-dot" />; })}
        </g>
      );
  }
}

export default function SectionClock({ section = "dashboard" }) {
  const { hour, face } = SECTIONS[section] || SECTIONS.dashboard;
  const target = hour * 30;
  // start where the hand was on the previous page, then sweep forward
  const start = useMemo(() => (lastAngle == null ? target : lastAngle), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [angle, setAngle] = useState(start);

  useEffect(() => {
    let next = target;
    while (next < angle - 0.01) next += 360; // always move clockwise
    if (next - angle > 360) next -= 360;
    const id = requestAnimationFrame(() => setAngle(next));
    lastAngle = next % 3600;
    return () => cancelAnimationFrame(id);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  const ticks = useMemo(() => Array.from({ length: 60 }, (_, i) => {
    const big = i % 5 === 0;
    const [x1, y1] = pt(big ? 234 : 247, i * 6);
    const [x2, y2] = pt(258, i * 6);
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={big ? "tick tick--hour" : "tick"} />;
  }), []);

  return (
    <div className="section-clock" aria-hidden="true" data-face={face}>
      <svg viewBox="0 0 600 600" focusable="false">
        <defs>
          <clipPath id="clock-face-clip"><circle cx={C} cy={C} r={222} /></clipPath>
        </defs>
        <g clipPath="url(#clock-face-clip)" className="clock-face"><Face kind={face} /></g>
        <circle cx={C} cy={C} r={280} className="clock-rim" />
        <circle cx={C} cy={C} r={222} className="clock-inner" />
        <g className="clock-ticks">{ticks}</g>
        <g className="clock-hand" style={{ transform: `rotate(${angle}deg)` }}>
          <line x1={C} y1={C + 20} x2={C} y2={96} />
          <path d="M300 62 C322 80 322 104 300 120 C278 104 278 80 300 62Z" />
        </g>
        <circle cx={C} cy={C} r={10} className="clock-pin" />
      </svg>
    </div>
  );
}
