import { useEffect, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { gamificationApi, carbonApi } from "../api";
import { useAuth } from "../context/AuthContext";
import AppShell from "./AppShell";
import { useT } from "../i18n/LanguageContext";
import { spotlightMove } from "../utils/spotlight";
import { SkeletonList } from "./Skeleton";

const BOARDS = [
  { key: "points", label: "Points", icon: "medal",
    blurb: "Total points earned from completed service exchanges and logged carbon activity." },
  { key: "absolute", label: "Lowest footprint", icon: "sprout",
    blurb: "Smallest footprint per logged day over the last 30 days, across transport, electricity, food and consumption. You're ranked once you've logged on 7 days, so a single entry can't top the board." },
  { key: "improvement", label: "Most improved", icon: "trend",
    blurb: "Biggest drop in your footprint per logged day, this month against last month — so everyone can win here, not just people who already had a low footprint. Logging less doesn't count as improving." },
  { key: "consistency", label: "Most consistent", icon: "calendar",
    blurb: "Days you logged out of the last 30 — the day you actually opened the app, not the date typed on an entry. Rewards showing up, not one-off bursts." },
];

const MEDAL_TONE = ["gold", "silver", "bronze"];

export default function Leaderboard() {
  const { user } = useAuth();
  const { t } = useT();
  const [board, setBoard] = useState("points");
  const [data, setData] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [noCircle, setNoCircle] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      setNoCircle(false);
      const [boards, sum] = await Promise.all([
        // 400 here only means "not in a circle yet": a normal state for a new account, not an error
        gamificationApi.leaderboards().catch((err) => {
          if (err.status !== 400) throw err;
          setNoCircle(true);
          return null;
        }),
        carbonApi.summary().catch(() => null),
      ]);
      setData(boards);
      setSummary(sum);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const join = async (e) => {
    e.preventDefault();
    if (!joinCode.trim()) return toast.error("Enter an invite code.");
    try {
      setBusy(true);
      await gamificationApi.joinGroup(joinCode.trim().toUpperCase());
      toast.success("Joined — leaderboards will update.");
      setJoinCode("");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const rows = data?.[board] || [];
  const active = BOARDS.find((b) => b.key === board);
  const myRow = rows.find((r) => String(r.userId) === String(user?.id));

  const renderValue = (r) => {
    if (board === "points") return `${r.points} pts`;
    if (board === "absolute") return r.noData ? (r.daysLogged ? `${r.daysLogged}/7 days logged` : "no data yet") : `${r.perDayKg ?? r.emissionsKg} kg/day`;
    if (board === "improvement")
      return r.insufficientData ? "building baseline" : `${r.percentChange > 0 ? "−" : "+"}${Math.abs(r.percentChange)}%`;
    return `${r.activeDays}/${r.outOf} days`;
  };

  return (
    <AppShell wide>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">Your circle</p>
          <h1 className="page-title">{t("lb.title")}</h1>
          <p className="page-sub">
            Four separate boards, deliberately. A single ranking would always reward
            whoever started with the lowest footprint — these let different kinds of
            effort win.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn--ghost" onClick={load}>Refresh</button>
          <Link to="/circles" className="btn btn--primary">Manage circles</Link>
        </div>
      </div>

      {/* Personal standing strip — always present, so the page never opens empty */}
      <div className="standing-grid">
        <div className="standing-card spotlight" onMouseMove={spotlightMove}>
          <IconTile name="medal" size={20} className="standing-icon" />
          <div>
            <p className="standing-label">Your points</p>
            <p className="standing-value">{summary?.points ?? 0}</p>
          </div>
        </div>
        <div className="standing-card spotlight" onMouseMove={spotlightMove}>
          <IconTile name="leaf" size={20} className="standing-icon" />
          <div>
            <p className="standing-label">CO₂ saved</p>
            <p className="standing-value">{summary?.savedKg ?? 0}<em>kg</em></p>
          </div>
        </div>
        <div className="standing-card spotlight" onMouseMove={spotlightMove}>
          <IconTile name="target" size={20} className="standing-icon" />
          <div>
            <p className="standing-label">Your rank</p>
            <p className="standing-value">{myRow ? `#${myRow.rank}` : "—"}</p>
          </div>
        </div>
        <div className="standing-card spotlight" onMouseMove={spotlightMove}>
          <IconTile name="award" size={20} className="standing-icon" />
          <div>
            <p className="standing-label">Tier</p>
            <p className="standing-value standing-value--sm">{summary?.badge?.label ?? "Seedling"}</p>
          </div>
        </div>
      </div>

      {loading && <SkeletonList count={4} />}

      {!loading && noCircle && (
        <div className="empty-state">
          <IconTile name="circles" size={26} className="empty-state-icon" />
          <h3>You're not in any circle yet</h3>
          <p>Leaderboards compare you with friends. Create a circle or join one with a code.</p>
          <div className="empty-actions">
            <Link to="/circles" className="btn btn--primary">Create or join a circle</Link>
          </div>
        </div>
      )}

      {!loading && data?.isProvisional && (
        <>
          <div className="section-label"><span>Unlocking leaderboards</span></div>
          <div className="unlock-panel panel spotlight" onMouseMove={spotlightMove}>
            <div className="unlock-copy">
              <h3>Provisional standings — {data.membersNeeded} more {data.membersNeeded === 1 ? "member" : "members"} to unlock fully</h3>
              <p>
                Your boards below are live and show real data. With fewer than five
                members a ranking isn't statistically meaningful yet, so treat these as
                provisional — they become full leaderboards once your circle reaches five.
              </p>
              <form className="unlock-join" onSubmit={join}>
                <input className="field code-input" placeholder="ABC123" maxLength={6}
                  value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
                <button className="btn btn--primary" disabled={busy}>Join a circle</button>
                <Link to="/circles" className="btn btn--ghost">Create your own</Link>
              </form>
            </div>
            <div className="unlock-progress">
              <div className="unlock-ring">
                <svg viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="52" className="unlock-ring-track" />
                  <circle cx="60" cy="60" r="52" className="unlock-ring-fill"
                    style={{ strokeDasharray: 327, strokeDashoffset: 327 - (327 * Math.min(1, (data.memberCount || 1) / 5)) }} />
                </svg>
                <span className="unlock-ring-text">{data.memberCount || 1}<em>/5</em></span>
              </div>
              <p className="field-hint">members in your circle</p>
            </div>
          </div>
        </>
      )}

      {!loading && data && (
        <>
          <div className="section-label"><span>Rankings</span></div>

          <div className="tab-row">
            {BOARDS.map((b) => (
              <button key={b.key} className={`tab ${board === b.key ? "is-active" : ""}`}
                onClick={() => setBoard(b.key)}>
                <Icon name={b.icon} size={15} /> {b.label}
              </button>
            ))}
          </div>

          <div className="board-explainer panel spotlight" onMouseMove={spotlightMove}>
            <IconTile name={active?.icon} size={20} className="board-explainer-icon" />
            <p>{active?.blurb}</p>
          </div>

          <div className="row-list">
            {rows.map((r) => {
              const isMe = String(r.userId) === String(user?.id);
              return (
                <article key={`${board}-${r.userId}`}
                  className={`row spotlight ${isMe ? "row--me" : ""}`} onMouseMove={spotlightMove}>
                  <div className={`row-rank ${r.rank <= 3 ? "row-rank--medal" : ""}`}>
                    {r.rank <= 3 ? <span className={`medal medal--${MEDAL_TONE[r.rank - 1]}`} aria-label={`Rank ${r.rank}`}><Icon name="medal" size={15} />{r.rank}</span> : r.rank}
                  </div>
                  <div className="row-main">
                    <p className="row-title">
                      {r.name}{isMe && <span className="chip chip--green">you</span>}
                    </p>
                    {board === "improvement" && !r.insufficientData && (
                      <p className="row-meta">{r.baselineKg} → {r.currentKg} kg per logged day (last month vs the month before)</p>
                    )}
                    {board === "absolute" && r.noData && r.daysNeeded > 0 && (
                      <p className="row-meta">Ranked after {r.daysNeeded} more day{r.daysNeeded === 1 ? "" : "s"} of logging - one entry isn't a footprint</p>
                    )}
                    {board === "absolute" && !r.noData && r.savedKg > 0 && (
                      <p className="row-meta">{r.daysLogged} days logged · {r.savedKg} kg saved this month</p>
                    )}
                    {board === "consistency" && (
                      <div className="streak-track">
                        <div className="streak-fill" style={{ width: `${(r.activeDays / r.outOf) * 100}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="row-value">{renderValue(r)}</div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {!loading && (
        <>
          <div className="section-label"><span>How ranking works</span></div>
          <div className="board-legend">
            {BOARDS.map((b) => (
              <div key={b.key} className="legend-card spotlight" onMouseMove={spotlightMove}>
                <IconTile name={b.icon} size={16} className="legend-icon" />
                <h4>{b.label}</h4>
                <p>{b.blurb}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </AppShell>
  );
}
