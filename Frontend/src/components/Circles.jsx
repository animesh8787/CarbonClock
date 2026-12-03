import { useEffect, useState } from "react";
import Icon, { IconTile } from "./Icon";
import toast from "react-hot-toast";
import { gamificationApi } from "../api";
import { useAuth } from "../context/AuthContext";
import AppShell from "./AppShell";
import { spotlightMove } from "../utils/spotlight";
import { SkeletonList } from "./Skeleton";
import { useT } from "../i18n/LanguageContext";

/**
 * Friend circles - create, invite, join, leave.
 *
 * Previously the only group action anywhere in the product was "join with a
 * code", with no way to CREATE a circle or find your own code to share -
 * which made the whole social layer undiscoverable.
 */
export default function Circles() {
  const { refreshUser } = useAuth();
  const { t } = useT();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(null);

  const load = async () => {
    try {
      setLoading(true);
      setGroups(await gamificationApi.listGroups());
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Give your circle a name.");
    try {
      setBusy(true);
      const g = await gamificationApi.createGroup(form);
      toast.success(`"${g.name}" created — share code ${g.inviteCode}`);
      setForm({ name: "", description: "" });
      setShowCreate(false);
      await load();
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const join = async (e) => {
    e.preventDefault();
    if (!joinCode.trim()) return toast.error("Enter an invite code.");
    try {
      setBusy(true);
      const res = await gamificationApi.joinGroup(joinCode.trim().toUpperCase());
      toast.success(res.message || "Joined the circle.", { duration: 6000 });
      setJoinCode("");
      await load();
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const makeActive = async (g) => {
    try {
      await gamificationApi.setActiveGroup(g.id);
      toast.success(`“${g.name}” is now your active circle — new services post here and the leaderboard shows it.`);
      await load();
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const leave = async (g) => {
    try {
      await gamificationApi.leaveGroup(g.id);
      toast.success(`Left "${g.name}"`);
      await load();
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      toast.success("Invite code copied");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error("Couldn't copy — select the code manually.");
    }
  };

  const active = groups.find((g) => g.isActive) || groups[0];

  const share = async (g) => {
    const text = `Join my CarbonClock circle "${g.name}" — use invite code ${g.inviteCode}`;
    if (navigator.share) {
      try { await navigator.share({ title: "CarbonClock", text }); return; } catch { /* cancelled */ }
    }
    copyCode(g.inviteCode);
  };

  return (
    <AppShell wide>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{t("circ.eyebrow")}</p>
          <h1 className="page-title">{t("circ.title")}</h1>
          <p className="page-sub">
            Time banking works within small, trusted groups of 5–50 people. Create a circle, share its
            6-character code, and swap services with people you actually know. Leaderboards unlock at 5 members.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn--primary" onClick={() => setShowCreate(true)}>
            + {t("circ.create")}
          </button>
        </div>
      </div>

      <form className="join-strip panel spotlight" onMouseMove={spotlightMove} onSubmit={join}>
        <div className="join-strip-copy">
          <p className="join-strip-title">{t("circ.join")}</p>
          <p className="field-hint">Enter it here to join a friend's circle.</p>
        </div>
        <div className="join-strip-action">
          <input
            className="field code-input"
            aria-label="Invite code"
            autoCapitalize="characters"
            placeholder="K7QM2P"
            maxLength={6}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
          />
          <button className="btn btn--primary" disabled={busy}>Join</button>
        </div>
      </form>

      <div className="circles-layout">
      <div className="circles-main">
      <div className="section-label"><span>Your circles</span></div>

      {loading ? (
        <SkeletonList count={2} />
      ) : groups.length === 0 ? (
        <div className="empty-state">
          <IconTile name="circles" size={26} className="empty-state-icon" />
          <h3>You're not in any circle yet</h3>
          <p>Create one and invite friends, or join an existing circle with a code.</p>
          <div className="empty-actions">
            <button className="btn btn--primary" onClick={() => setShowCreate(true)}>Create a circle</button>
          </div>
        </div>
      ) : (
        <div className="tile-grid">
          {groups.map((g) => (
            <article key={g.id} className="tile spotlight" onMouseMove={spotlightMove}>
              <div className="tile-head">
                <h3 className="tile-title">{g.name}</h3>
                <span style={{ display: "flex", gap: 6 }}>
                  {g.isActive && <span className="chip chip--green" title="New services post here; leaderboard shows this circle"><span className="live-dot" aria-hidden="true" /> active</span>}
                  {g.isOwner && <span className="chip">owner</span>}
                </span>
              </div>
              <p className="tile-desc">
                {g.description || "No description yet."}
              </p>

              <div className="circle-code-block">
                <span className="circle-code-label">Invite code</span>
                <div className="circle-code-row">
                  <code className="circle-code">{g.inviteCode}</code>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => copyCode(g.inviteCode)}
                  >
                    {copied === g.inviteCode ? <><Icon name="check" size={13} /> Copied</> : "Copy"}
                  </button>
                </div>
              </div>

              <div className="circle-members">
                {g.members.slice(0, 6).map((m) => (
                  <span key={m.id} className="circle-avatar" title={m.name}>
                    {m.avatarUrl
                      ? <img src={m.avatarUrl} alt="" />
                      : m.name.charAt(0).toUpperCase()}
                  </span>
                ))}
                {g.memberCount > 6 && <span className="circle-avatar circle-avatar--more">+{g.memberCount - 6}</span>}
              </div>

              <div className="tile-meta">
                <span>{g.memberCount} / 50 members</span>
                <span className="member-meter" aria-hidden="true"><span style={{ width: `${(g.memberCount / 50) * 100}%` }} /></span>
                <span>{g.status === "ACTIVE" ? "Leaderboards live" : `${Math.max(0, 5 - g.memberCount)} more to unlock`}</span>
              </div>

              <div className="circle-actions">
                <button className="btn btn--primary btn--sm" onClick={() => share(g)}>Invite friends</button>
                {!g.isActive && (
                  <button className="btn btn--ghost btn--sm" onClick={() => makeActive(g)}>Make active</button>
                )}
                {!g.isOwner && (
                  <button className="btn btn--ghost btn--sm" onClick={() => leave(g)}>Leave</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      </div>

      <aside className="circles-side">
        {active && (
          <div className="panel circle-glance">
            <p className="card-label" style={{ margin: 0 }}>Active circle</p>
            <h3 className="circle-glance-name">{active.name}</h3>
            <div className="unlock-ring" style={{ "--p": Math.min(1, active.memberCount / 5) }}>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="52" className="ring-bg" />
                <circle cx="60" cy="60" r="52" className="ring-fg" pathLength="100" strokeDasharray={`${Math.min(100, (active.memberCount / 5) * 100)} 100`} />
              </svg>
              <div><strong>{Math.min(active.memberCount, 5)}</strong><span>/ 5</span></div>
            </div>
            <p className="field-hint" style={{ textAlign: "center", margin: "0 0 14px" }}>
              {active.memberCount >= 5 ? "Leaderboards are live for this circle." : `${5 - active.memberCount} more ${5 - active.memberCount === 1 ? "member" : "members"} to unlock full leaderboards.`}
            </p>
            <ul className="glance-members">
              {active.members.slice(0, 8).map((m) => (
                <li key={m.id}>
                  <span className="circle-avatar">{m.avatarUrl ? <img src={m.avatarUrl} alt="" /> : m.name.charAt(0).toUpperCase()}</span>
                  <span>{m.name}</span>
                </li>
              ))}
              {active.memberCount > 8 && <li className="field-hint">+{active.memberCount - 8} more</li>}
            </ul>
            <button className="btn btn--primary btn--full btn--sm" onClick={() => share(active)}>
              <Icon name="link" size={14} /> Invite with code {active.inviteCode}
            </button>
          </div>
        )}
        <div className="panel how-circles">
          <p className="card-label" style={{ margin: "0 0 12px" }}>How circles work</p>
          <ol>
            <li><IconTile name="plus" size={15} /><div><strong>Create or join</strong><span>Each circle has a 6-character code.</span></div></li>
            <li><IconTile name="handshake" size={15} /><div><strong>Swap time</strong><span>Services and "Ask for help" go to your active circle first.</span></div></li>
            <li><IconTile name="leaderboard" size={15} /><div><strong>Compare at 5</strong><span>Leaderboards unlock when 5 people have joined.</span></div></li>
          </ol>
        </div>
      </aside>
      </div>

      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={create}>
            <h3>{t("circ.create")}</h3>
            <p className="field-hint" style={{ marginBottom: 4 }}>
              You'll get a unique 6-character invite code to share. Circles hold 5–50 people; leaderboards unlock at 5.
              The new circle becomes your active one.
            </p>

            <label className="field-label">Circle name</label>
            <input
              className="field"
              placeholder="e.g. Hostel Block C"
              value={form.name}
              maxLength={60}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />

            <label className="field-label">Description (optional)</label>
            <textarea
              className="field"
              rows="3"
              placeholder="What's this circle for?"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />

            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn--primary" disabled={busy}>
                {busy ? "Creating…" : "Create circle"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
