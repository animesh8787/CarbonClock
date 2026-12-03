import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import Icon, { IconTile } from "./Icon";
import { adminApi } from "../api";
import { fmtIstTime } from "../utils/format";

/**
 * Admin: Time Bank risk signals + moderation + audit trail.
 * Signals never block anyone on their own - they remove points automatically
 * and surface here so a human decides. Every admin action is written to the
 * audit log, and admins can't act on themselves or on another admin.
 */
export default function RiskDesk() {
  const [risk, setRisk] = useState(null);
  const [audit, setAudit] = useState(null);
  const [acting, setActing] = useState(null); // { id, name, suspend: bool }
  const [days, setDays] = useState("7"); // "" = until lifted
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    adminApi.risk().then(setRisk).catch(() => setRisk({ pairs: [], flaggedTrips: [], openDisputes: 0 }));
    adminApi.audit().then(setAudit).catch(() => setAudit([]));
  };
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (acting.suspend && reason.trim().length < 5) return toast.error("Give a short reason — it goes in the audit log.");
    try {
      setBusy(true);
      const r = acting.suspend ? await adminApi.suspend(acting.id, reason.trim(), days ? Number(days) : undefined) : await adminApi.unsuspend(acting.id, reason.trim());
      toast.success(r.message);
      setActing(null); setReason("");
      load();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const UserBtn = ({ u }) => (
    <button type="button" className={`chip-btn ${u.suspended ? "is-warn" : ""}`}
      onClick={() => { setActing({ id: u.id, name: u.name, suspend: !u.suspended }); setReason(""); }}>
      <Icon name={u.suspended ? "unsuspend" : "suspend"} size={14} /> {u.name}{u.suspended ? " · suspended" : ""}
    </button>
  );

  return (
    <>
      <div className="section-label"><span>Time Bank risk signals · last 30 days</span></div>
      <section className="panel">
        {!risk ? <div className="skeleton" style={{ height: 90 }} /> : (
          <>
            <div className="risk-kpis">
              <div><IconTile name="risk" size={18} /><span><strong>{risk.pairs.length}</strong> flagged pairs</span></div>
              <div><IconTile name="location" size={18} /><span><strong>{risk.flaggedTrips.length}</strong> users with 3+ flagged trips</span></div>
              <div><IconTile name="warn" size={18} /><span><strong>{risk.openDisputes}</strong> open disputes</span></div>
            </div>
            {risk.pairs.length === 0 && risk.flaggedTrips.length === 0 ? (
              <p className="field-hint">Nothing suspicious. Exchanges on a shared phone, with identical GPS fixes, under 10 minutes, or going round in a circle show up here automatically (and earn no points).</p>
            ) : (
              <div className="row-list">
                {risk.pairs.map((p, i) => (
                  <article key={i} className="row">
                    <div className="row-main">
                      <p className="row-title">{p.users.map((u) => <UserBtn key={u.id} u={u} />)}</p>
                      <p className="row-meta">{p.exchanges} flagged exchange{p.exchanges === 1 ? "" : "s"} · last {fmtIstTime(p.last)}</p>
                      <p className="row-note">{p.flags.map((f) => `${f.label} ×${f.count}`).join(" · ")}</p>
                    </div>
                    <span className="chip chip--red">score {p.score}</span>
                  </article>
                ))}
                {risk.flaggedTrips.map((u) => (
                  <article key={u.id} className="row">
                    <div className="row-main">
                      <p className="row-title"><UserBtn u={u} /></p>
                      <p className="row-meta">{u.count} carbon trips flagged (speed / distance / ticket checks)</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {acting && (
          <form className="risk-action" onSubmit={submit}>
            <p><strong>{acting.suspend ? "Suspend" : "Lift suspension for"} {acting.name}</strong> — {acting.suspend
              ? "they can still sign in and read, but can't post, request, accept, scan or confirm in the Time Bank."
              : "they can use the Time Bank again."}</p>
            <input className="field" value={reason} maxLength={300} autoFocus onChange={(e) => setReason(e.target.value)}
              placeholder={acting.suspend ? "Reason (recorded in the audit log)" : "Note (optional)"} />
            {acting.suspend && (
              <label className="field-label" style={{ marginTop: 10 }}>How long
                <select className="field" value={days} onChange={(e) => setDays(e.target.value)}>
                  <option value="1">1 day</option>
                  <option value="3">3 days</option>
                  <option value="7">1 week (lifts by itself)</option>
                  <option value="30">30 days</option>
                  <option value="">Until I lift it</option>
                </select>
              </label>
            )}
            <div className="modal-actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setActing(null)}>Cancel</button>
              <button className={`btn btn--sm ${acting.suspend ? "btn--danger" : "btn--primary"}`} disabled={busy}>
                {busy ? "Saving…" : acting.suspend ? "Suspend" : "Lift suspension"}
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="section-label"><span>Admin audit log</span></div>
      <section className="panel">
        {!audit ? <div className="skeleton" style={{ height: 60 }} /> : audit.length === 0 ? (
          <p className="field-hint">No admin actions yet. Every dispute resolution, suspension and reinstatement is recorded here with who did it and why.</p>
        ) : (
          <ol className="audit-list">
            {audit.map((a) => (
              <li key={a.id}>
                <IconTile name={a.action === "suspend_user" ? "suspend" : a.action === "unsuspend_user" ? "unsuspend" : "handshake"} size={14} />
                <span><strong>{a.admin}</strong> {a.action.replace(/_/g, " ")} · {a.target}{a.detail ? ` — “${a.detail}”` : ""}</span>
                <time>{fmtIstTime(a.at)}</time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
