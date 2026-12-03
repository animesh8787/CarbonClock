import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Link, useNavigate } from "react-router-dom";
import { profileApi, authApi, carbonApi } from "../api";
import { useAuth } from "../context/AuthContext";
import { REGIONS } from '../utils/regions';
import ThemeSwitch from "./ThemeSwitch";
import AppShell from "./AppShell";
import Icon, { IconTile } from "./Icon";
import { labelOf } from "./QuickLog";
import { useT, LanguageSwitch } from "../i18n/LanguageContext";
import { spotlightMove } from "../utils/spotlight";
import { TIERS, tierProgress } from "../utils/tiers";

export { TIERS, tierProgress } from "../utils/tiers";

const DOMAIN_ICON = { transportation: "transportation", electricity: "electricity", cooking_fuel: "cooking_fuel", food: "food", consumption: "consumption" };

export default function Profile() {
  const { user, config, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [endingAll, setEndingAll] = useState(false);
  const signOutEverywhere = async () => {
    if (endingAll) return;
    setEndingAll(true);
    try {
      await authApi.logoutAll();
      logout();
      toast.success("Signed out on all your devices.");
      navigate("/login", { replace: true });
    } catch (err) { toast.error(err.message); setEndingAll(false); }
  };
  const { t } = useT();
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [region, setRegion] = useState(user?.region || "IN-PB");
  const [ownsEV, setOwnsEV] = useState(Boolean(user?.ownsEV));
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState(null);
  const [recent, setRecent] = useState(null);

  useEffect(() => {
    let alive = true;
    carbonApi.summary().then((s) => alive && setSummary(s)).catch(() => {});
    carbonApi.history({ limit: 4 }).then((r) => alive && setRecent(Array.isArray(r) ? r.slice(0, 4) : [])).catch(() => alive && setRecent([]));
    return () => { alive = false; };
  }, []);

  const initial = (user?.firstName || "?").charAt(0).toUpperCase();
  const tier = tierProgress(user?.points ?? summary?.points ?? 0);
  const since = user?.createdAt ? new Date(user.createdAt).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : null;
  const rel = user?.reliability;

  const pickFile = () => fileRef.current?.click();

  const onFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error("Avatar must be under 5MB.");

    setUploading(true);
    try {
      await profileApi.uploadAvatar(file);
      toast.success("Avatar updated");
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const removeAvatar = async () => {
    setUploading(true);
    try {
      await profileApi.deleteAvatar();
      toast.success("Avatar removed");
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await authApi.updateProfile({ region, ownsEV });
      toast.success("Settings saved");
      await refreshUser();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const stats = [
    { icon: "hourglass", label: "Time credits", value: user?.credits ?? 0, unit: "cr", tone: "time" },
    { icon: "sprout", label: "CO₂ saved", value: summary ? summary.savedKg : "…", unit: "kg", tone: "carbon" },
    { icon: "handshake", label: "Exchanges", value: summary ? summary.completedTransactions : "…", unit: "", tone: "time" },
    { icon: "verified", label: "Reliability", value: rel?.pct != null ? `${rel.pct}%` : "New", unit: "", tone: "circle", hint: rel?.label },
  ];

  return (
    <AppShell wide>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">Account</p>
          <h1 className="page-title">{t("prof.title")}</h1>
          <p className="page-sub">Your progress at a glance, and the settings that shape your carbon numbers.</p>
        </div>
      </div>

      <div className="profile-layout">
        {/* ---------- left: who you are ---------- */}
        <aside className="panel profile-id spotlight" onMouseMove={spotlightMove}>
          <div className="profile-id-top">
            <div className="avatar-circle profile-avatar">
              {user?.avatarUrl ? <img src={user.avatarUrl} alt="Avatar" /> : initial}
            </div>
            <div className="profile-id-name">
              <h2>{user?.name}</h2>
              <p>{user?.email}</p>
              <div className="profile-chips">
                <span className="chip chip--green"><Icon name="leaf" size={13} /> {tier.cur.label}</span>
                {since && <span className="chip"><Icon name="calendar" size={13} /> Member since {since}</span>}
                {user?.isVerified && <span className="chip"><Icon name="verified" size={13} /> Email verified</span>}
              </div>
            </div>
          </div>

          <div className="avatar-actions profile-avatar-actions">
            <input ref={fileRef} type="file" className="avatar-file-input" accept="image/jpeg,image/png,image/webp" onChange={onFileChange} />
            <button className="btn btn--ghost btn--sm" onClick={pickFile} disabled={uploading}>
              <Icon name="camera" size={15} /> {uploading ? "Uploading…" : "Upload new photo"}
            </button>
            {user?.avatarUrl && (
              <button className="btn btn--ghost btn--sm" onClick={removeAvatar} disabled={uploading}>Remove photo</button>
            )}
            <span className="field-hint">JPEG, PNG, or WEBP. Max 5MB.</span>
          </div>

          <div className="tier-track" aria-label="Level progress">
            <div className="tier-track-head">
              <span>{tier.next ? <>{tier.toGo} points to <strong>{tier.next.label}</strong></> : <>Top level reached</>}</span>
              <strong>{user?.points ?? 0} pts</strong>
            </div>
            <div className="tier-bar"><span style={{ width: `${tier.pct}%` }} /></div>
            <ol className="tier-steps">
              {TIERS.map((s, i) => (
                <li key={s.key} className={i < tier.index ? "is-done" : i === tier.index ? "is-now" : ""} title={`${s.label} · ${s.at} pts`}>
                  <span className="tier-dot" /><small>{s.label}</small>
                </li>
              ))}
            </ol>
          </div>

          <div className="profile-stats">
            {stats.map((s) => (
              <div key={s.label} className={`profile-stat tone-${s.tone}`} title={s.hint || undefined}>
                <IconTile name={s.icon} size={16} />
                <strong>{s.value}<em>{s.unit}</em></strong>
                <span>{s.label}</span>
              </div>
            ))}
          </div>

          <div className="profile-recent">
            <div className="profile-recent-head">
              <p className="panel-title" style={{ margin: 0 }}>Recent activity</p>
              <Link to="/calculator" className="text-link">Log more <Icon name="up" size={13} /></Link>
            </div>
            {recent === null ? <p className="field-hint">Loading…</p> : recent.length === 0 ? (
              <p className="field-hint">Nothing logged yet — your latest entries will show here.</p>
            ) : (
              <ul>
                {recent.map((a) => (
                  <li key={a._id}>
                    <IconTile name={DOMAIN_ICON[a.domain] || "leaf"} size={14} />
                    <span className="profile-recent-name">{labelOf(config, a)}</span>
                    <span className="profile-recent-kg">{((a.emissionsGrams || 0) / 1000).toFixed(2)} kg</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* ---------- right: settings ---------- */}
        <div className="profile-settings">
          <div className="panel spotlight" onMouseMove={spotlightMove}>
            <div className="panel-head-row">
              <IconTile name="region" size={18} />
              <div>
                <p className="panel-title" style={{ margin: 0 }}>Carbon Context</p>
                <p className="field-hint" style={{ margin: 0 }}>Language, your state's grid, and your vehicle.</p>
              </div>
            </div>
            <form onSubmit={saveSettings}>
              <label className="field-label">Language / भाषा</label>
              <div style={{ margin: "4px 0 10px" }}><LanguageSwitch /></div>

              <span className="field-label">Appearance</span>
              <p className="field-hint">Auto follows your phone or computer.</p>
              <div style={{ margin: "4px 0 10px" }}><ThemeSwitch /></div>

              <label className="field-label" htmlFor="p-region">State / UT</label>
              <p className="field-hint">Shows your regional grid and is used for EV and electricity estimates.</p>
              <select id="p-region" className="field" value={region} onChange={(e) => setRegion(e.target.value)}>
                {["NR", "WR", "SR", "ER", "NER"].map((g) => (
                  <optgroup key={g} label={REGIONS.find((r) => r.grid === g)?.gridName}>
                    {REGIONS.filter((r) => r.grid === g).map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </optgroup>
                ))}
              </select>
              <p className="field-hint field-hint--accent">
                {REGIONS.find((r) => r.key === region)?.gridName || "National grid"} · 675 g CO₂e/kWh (CEA v22.0, FY 2025-26 —
                one official factor for India's single synchronised grid).
              </p>

              <label className="checkbox-label">
                <input type="checkbox" checked={ownsEV} onChange={(e) => setOwnsEV(e.target.checked)} />
                I own an electric vehicle
              </label>

              <button className="btn btn--primary" style={{ marginTop: 20 }} disabled={saving}>
                {saving ? "Saving…" : "Save settings"}
              </button>
            </form>
          </div>

          <div className="panel spotlight" onMouseMove={spotlightMove}>
            <div className="panel-head-row">
              <IconTile name="lock" size={18} />
              <div>
                <p className="panel-title" style={{ margin: 0 }}>Security</p>
                <p className="field-hint" style={{ margin: 0 }}>Sessions on your devices.</p>
              </div>
            </div>
            <p className="field-hint">Lost a phone or signed in on a shared computer? This ends every session, including this one. Changing your password does the same automatically.</p>
            <button type="button" className="btn btn--ghost" style={{ marginTop: 12 }} disabled={endingAll} onClick={signOutEverywhere}>
              {endingAll ? "Signing out…" : "Sign out of all devices"}
            </button>
          </div>

          <div className="panel profile-links">
            <Link to="/marketplace?tab=credits" className="profile-link"><IconTile name="wallet" size={16} /><span>Credit statement</span><Icon name="up" size={14} /></Link>
            <Link to="/circles" className="profile-link"><IconTile name="circles" size={16} /><span>Your circles</span><Icon name="up" size={14} /></Link>
            <Link to="/contact" className="profile-link"><IconTile name="mail" size={16} /><span>Contact &amp; support</span><Icon name="up" size={14} /></Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
