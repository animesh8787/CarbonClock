import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import Icon, { IconTile } from "./Icon";
import { helpApi } from "../api";
import { useAuth } from "../context/AuthContext";
import { useT } from "../i18n/LanguageContext";

/**
 * Ask for help: post what you need and by when; friends tap "I can help" and
 * the first one gets it. It then appears in My exchanges as a normal exchange
 * (credits reserved, QR check-in, measured time).
 */
const pad = (n) => String(n).padStart(2, "0");
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const defaultDeadline = () => { const d = new Date(Date.now() + 86400000); d.setHours(18, 0, 0, 0); return toLocalInput(d); };
const dueIn = (iso) => {
  const ms = new Date(iso) - Date.now();
  if (ms <= 0) return "past the deadline";
  const h = ms / 3600000;
  return h < 1 ? `due in ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `due in ${Math.round(h)} h` : `due in ${Math.round(h / 24)} days`;
};
const STATUS = { OPEN: ["Waiting for a helper", "amber"], TAKEN: ["Taken", "green"], CANCELLED: ["Closed", "muted"], EXPIRED: ["Expired - nobody took it", "muted"] };

export default function HelpWanted({ groups = [], onTaken }) {
  const { user, config, refreshUser } = useAuth();
  const { t } = useT();
  const categories = config.serviceCategories || [];
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [form, setForm] = useState({ title: "", description: "", category: "", hours: 1, deadline: defaultDeadline(), groupId: "", audience: "circle" });
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    try { setData(await helpApi.list()); } catch (err) { setData((d) => d || { open: [], mine: [] }); toast.error(err.message); }
  }, []);
  useEffect(() => { load(); const id = setInterval(load, 20000); return () => clearInterval(id); }, [load]);

  const post = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.category) return toast.error("Say what you need and pick a category.");
    try {
      setBusy("post");
      const r = await helpApi.create({ ...form, hours: Number(form.hours), deadline: new Date(form.deadline).toISOString(), groupId: form.groupId || undefined });
      toast.success(r.message || "Posted to your circle");
      setForm((f) => ({ ...f, title: "", description: "" }));
      load();
    } catch (err) { toast.error(err.message, { duration: 7000 }); } finally { setBusy(null); }
  };

  const take = async (p) => {
    if (inFlight.current) return; // a double tap must not send two claims
    inFlight.current = true; setBusy(p.id);
    try {
      const r = await helpApi.accept(p.id);
      toast.success(r.message || "It's yours", { duration: 6000 });
      if (p.fromExtended) toast("You're helping outside your circle, so this one is completed with the QR check-in.", { icon: <Icon name="info" size={16} />, duration: 7000 });
      refreshUser(); onTaken?.();
    } catch (err) { toast.error(err.message, { duration: 7000 }); load(); }
    finally { inFlight.current = false; setBusy(null); }
  };

  const close = async (p) => {
    try { setBusy(p.id); await helpApi.cancel(p.id, "Closed by owner"); toast.success("Request closed"); load(); }
    catch (err) { toast.error(err.message); } finally { setBusy(null); }
  };

  const credits = Math.round((Number(form.hours) || 0) * (config.creditsPerHour || 10));

  return (
    <div className="help-wanted">
      <form className="panel help-form" onSubmit={post}>
        <p className="panel-title"><Icon name="hand" size={17} /> {t("help.ask")}</p>
        <p className="field-hint">{t("help.askHint")}</p>
        <label className="field-label" htmlFor="h-title">{t("help.what")}</label>
        <input id="h-title" className="field" maxLength={80} value={form.title} placeholder="e.g. Fix my cycle's puncture"
          onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <div className="help-grid">
          <div>
            <label className="field-label" htmlFor="h-cat">Category</label>
            <select id="h-cat" className="field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="">Choose…</option>
              {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="h-hours">Hours</label>
            <input id="h-hours" className="field" type="number" min="0.25" max="8" step="0.25" value={form.hours}
              onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          </div>
          <div>
            <label className="field-label" htmlFor="h-dl">{t("help.deadline")}</label>
            <input id="h-dl" className="field" type="datetime-local" value={form.deadline} min={toLocalInput(new Date(Date.now() + 1800000))}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </div>
        </div>
        <label className="field-label" htmlFor="h-desc">Details (optional)</label>
        <textarea id="h-desc" className="field" rows={2} maxLength={400} value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })} />
        {groups.length > 1 && (
          <>
            <label className="field-label" htmlFor="h-grp">Which circle</label>
            <select id="h-grp" className="field" value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
              <option value="">My active circle</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </>
        )}
        <label className="checkbox-label">
          <input type="checkbox" checked={form.audience === "extended"} onChange={(e) => setForm({ ...form, audience: e.target.checked ? "extended" : "circle" })} />
          {t("help.extended")}
        </label>
        <p className="field-hint">Up to {credits} credits are reserved only when someone takes it (you have {user?.credits ?? 0}). You pay only for measured time.</p>
        <button className="btn btn--primary" disabled={busy === "post"}>{busy === "post" ? "Posting…" : t("help.post")}</button>
      </form>

      <div className="section-label"><span>{t("help.friendsNeed")}</span></div>
      {!data ? <div className="skeleton" style={{ height: 120, borderRadius: 14 }} /> : data.open.length === 0 ? (
        <div className="empty-state"><IconTile name="handshake" size={26} className="empty-state-icon" /><h3>{t("help.none")}</h3><p>{t("help.noneHint")}</p></div>
      ) : (
        <div className="tile-grid">
          {data.open.map((p) => (
            <article key={p.id} className="tile help-tile">
              <div className="tile-head"><h3 className="tile-title">{p.title}</h3></div>
              <p className="tile-desc">{p.description || (categories.find((c) => c.key === p.category)?.label ?? p.category)}</p>
              <p className="help-due"><Icon name="clock" size={14} /> {dueIn(p.deadline)} · {p.hours} h · {p.credits} credits
                {p.fromExtended && <span className="chip chip--cyan">friend of a friend</span>}</p>
              <div className="tile-meta"><span>{p.owner?.name}</span></div>
              <button className="btn btn--primary btn--full" disabled={!!busy} onClick={() => take(p)}>
                {busy === p.id ? "Taking it…" : t("help.canHelp")}
              </button>
            </article>
          ))}
        </div>
      )}

      {data?.mine?.length > 0 && (
        <>
          <div className="section-label"><span>{t("help.mine")}</span></div>
          <div className="row-list">
            {data.mine.map((p) => (
              <article key={p.id} className="row">
                <div className="row-main">
                  <p className="row-title">{p.title} <span className={`chip chip--${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
                    {p.audience === "extended" && <span className="chip chip--muted">friends of friends</span>}</p>
                  <p className="row-meta">{p.status === "OPEN" ? dueIn(p.deadline) : new Date(p.deadline).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {p.hours} h
                    {p.takenBy && ` · taken by ${p.takenBy.name} (${p.takenBy.reliability?.label || "new helper"})`}
                    {p.reopenedCount > 0 && ` · reopened ${p.reopenedCount}×`}</p>
                </div>
                {p.status === "OPEN" && (
                  <div className="row-actions"><button className="btn btn--ghost btn--sm" disabled={busy === p.id} onClick={() => close(p)}>Close</button></div>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
