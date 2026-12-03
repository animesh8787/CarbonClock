import { useCallback, useEffect, useMemo, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { listingApi, transactionApi, gamificationApi } from "../api";
import { useAuth } from "../context/AuthContext";
import AppShell from "./AppShell";
import ProofSession from "./ProofSession";
import CreditStatement from "./CreditStatement";
import HelpWanted from "./HelpWanted";
import { spotlightMove } from "../utils/spotlight";
import { SkeletonGrid } from "./Skeleton";
import { openGlobalScanner, onDataChanged } from "../utils/appEvents";
import { useT } from "../i18n/LanguageContext";

const LINKED = new Set(["ride_share", "shared_errand", "home_repair", "digital_help", "tutoring_remote"]);
const NEEDS_DISTANCE = new Set(["ride_share", "shared_errand"]);
const REMOTE = new Set(["tutoring_remote", "digital_help"]);

const STATUS_LABEL = {
  REQUESTED: "Awaiting acceptance", ACCEPTED: "Ready to start", IN_PROGRESS: "In progress",
  EXECUTED: "Awaiting confirmation", COMPLETED: "Completed", DISPUTED: "Disputed", CANCELLED: "Cancelled",
};
const STATUS_CHIP = {
  REQUESTED: "amber", ACCEPTED: "cyan", IN_PROGRESS: "cyan", EXECUTED: "cyan",
  COMPLETED: "green", DISPUTED: "red", CANCELLED: "red",
};
const LEVEL = {
  none: { label: "Self-reported", chip: "amber" },
  qr: { label: "QR verified", chip: "green" },
  qr_colocated: { label: "QR + location verified", chip: "green" },
  qr_gps: { label: "QR + GPS trip verified", chip: "green" },
};
const ACTIVE = new Set(["REQUESTED", "ACCEPTED", "IN_PROGRESS", "EXECUTED"]);
const TABS = ["browse", "help", "post", "activity", "credits"];

export default function Marketplace() {
  const { user, config, refreshUser } = useAuth();
  const { t: tr } = useT();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get("tab")) ? params.get("tab") : "browse";
  const setTab = (t) => setParams((p) => { const n = new URLSearchParams(p); n.set("tab", t); return n; }, { replace: true });

  const [listings, setListings] = useState([]);
  const [matches, setMatches] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);

  const [form, setForm] = useState({ title: "", description: "", category: "", estimatedHours: 1, groupId: "" });
  const [groups, setGroups] = useState([]);
  const [requestFor, setRequestFor] = useState(null);
  const [requestData, setRequestData] = useState({ hours: 1, distanceKm: "", participants: 2 });
  const [disputeFor, setDisputeFor] = useState(null);
  const [cancelFor, setCancelFor] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [sessionFor, setSessionFor] = useState(null);
  const [confirmFor, setConfirmFor] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const categories = config.serviceCategories || [];

  const load = useCallback(async ({ quiet = false } = {}) => {
    try {
      if (!quiet) setLoading(true);
      const [l, t] = await Promise.all([listingApi.browse(), transactionApi.list()]);
      setListings(l);
      setTransactions(t);
      return t;
    } catch (err) {
      if (!quiet) toast.error(err.message);
      return null;
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    listingApi.matches().then(setMatches).catch(() => setMatches([]));
    gamificationApi.listGroups().then(setGroups).catch(() => setGroups([]));
  }, [load]);

  // Global scanner / other pages changed something -> refresh quietly
  useEffect(() => onDataChanged(() => { load({ quiet: true }); refreshUser(); }), [load, refreshUser]);

  // Live updates while any exchange is in flight (the other person may act)
  const hasActive = transactions.some((t) => ACTIVE.has(t.status));
  useEffect(() => {
    if (!hasActive || sessionFor) return undefined;
    const id = setInterval(() => load({ quiet: true }), 8000);
    return () => clearInterval(id);
  }, [hasActive, sessionFor, load]);

  const isMine = (t, role) => String(t[role]?._id || t[role]) === String(user?.id || user?._id);

  const createListing = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.category) return toast.error("Give your service a title and a category.");
    try {
      setBusy("create");
      await listingApi.create(form);
      toast.success("Service posted to your circle.");
      setForm({ title: "", description: "", category: "", estimatedHours: 1, groupId: "" });
      setTab("browse");
      load();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(null); }
  };

  const submitRequest = async (e) => {
    e.preventDefault();
    try {
      setBusy("request");
      await transactionApi.request({
        listingId: requestFor._id, hours: Number(requestData.hours),
        distanceKm: requestData.distanceKm ? Number(requestData.distanceKm) : undefined,
      });
      toast.success("Request sent — the provider needs to accept it.");
      setRequestFor(null);
      setRequestData({ hours: 1, distanceKm: "", participants: 2 });
      setTab("activity");
      load(); refreshUser();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(null); }
  };

  const submitDispute = async (e) => {
    e.preventDefault();
    if (!disputeReason.trim()) return toast.error("Give a reason for the dispute.");
    try {
      setBusy(disputeFor._id);
      await transactionApi.dispute(disputeFor._id, disputeReason);
      toast.success("Transaction disputed — no credits were moved.");
      setDisputeFor(null); setDisputeReason("");
      load();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(null); }
  };

  const submitCancel = async (e) => {
    e.preventDefault();
    const t = cancelFor;
    const committed = t.status !== "REQUESTED";
    if (committed && cancelReason.trim().length < 3) return toast.error("Tell them why in a few words - they were counting on it.");
    try {
      setBusy(t._id);
      await transactionApi.cancel(t._id, cancelReason.trim() || undefined);
      toast.success("Cancelled - any reserved credits were returned");
      setCancelFor(null); setCancelReason("");
      await load({ quiet: true }); await refreshUser();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(null); }
  };

  const extend = async (t, hours) => {
    try {
      setBusy(t._id);
      const r = await transactionApi.extend(t._id, hours);
      toast.success(r.message || "Deadline extended");
      await load({ quiet: true });
    } catch (err) { toast.error(err.message); }
    finally { setBusy(null); }
  };

  const submitConfirm = async (e) => {
    e.preventDefault();
    const t = confirmFor;
    try {
      setBusy(t._id);
      const res = await transactionApi.confirm(t._id, isMine(t, "receiver") ? { rating, comment } : {});
      const d = res.data?.data;
      toast.success(res.data?.message || "Confirmed", { duration: 6000 });
      if (d?.completed && d.transaction?.pointsNote) toast(d.transaction.pointsNote, { icon: <Icon name={d.transaction.pointsEligible ? "medal" : "info"} />, duration: 7000 });
      setConfirmFor(null); setComment(""); setRating(5);
      await load({ quiet: true }); await refreshUser();
    } catch (err) { toast.error(err.message, { duration: 8000 }); }
    finally { setBusy(null); }
  };

  const act = async (fn, id, successMsg) => {
    try {
      setBusy(id);
      const res = await fn(id);
      toast.success(res?.data?.message || successMsg);
      await load({ quiet: true }); await refreshUser();
    } catch (err) { toast.error(err.message, { duration: 8000 }); }
    finally { setBusy(null); }
  };

  const onSessionChanged = useCallback(async (updated) => {
    const list = await load({ quiet: true });
    const fresh = list?.find((t) => t._id === updated?._id);
    if (fresh && ["ACCEPTED", "IN_PROGRESS"].includes(fresh.status)) setSessionFor(fresh);
    else {
      setSessionFor(null);
      if (fresh?.status === "EXECUTED" && isMine(fresh, "receiver")) setConfirmFor(fresh);
    }
    refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, refreshUser]);

  const counts = useMemo(() => ({
    active: transactions.filter((t) => ACTIVE.has(t.status)).length,
  }), [transactions]);

  return (
    <AppShell wide>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{tr("bank.eyebrow")}</p>
          <h1 className="page-title">{tr("bank.title")}</h1>
          <p className="page-sub">One hour equals {config.creditsPerHour} credits, whatever the skill. Sessions are verified by a QR scan between your phones.</p>
        </div>
        <div className="page-head-actions">
          <button className="btn btn--ghost" onClick={() => openGlobalScanner()}><Icon name="scan" size={16} /> {tr("nav.scan")}</button>
          <button className="btn btn--primary" onClick={() => setTab("post")}>{tr("bank.offer")}</button>
        </div>
      </div>

      <div className="tab-row" role="tablist">
        <button role="tab" aria-selected={tab === "browse"} className={`tab ${tab === "browse" ? "is-active" : ""}`} onClick={() => setTab("browse")}>{tr("bank.browse")}</button>
        <button role="tab" aria-selected={tab === "help"} className={`tab ${tab === "help" ? "is-active" : ""}`} onClick={() => setTab("help")}><Icon name="hand" size={15} /> {tr("help.tab")}</button>
        <button role="tab" aria-selected={tab === "post"} className={`tab ${tab === "post" ? "is-active" : ""}`} onClick={() => setTab("post")}>{tr("bank.post")}</button>
        <button role="tab" aria-selected={tab === "activity"} className={`tab ${tab === "activity" ? "is-active" : ""}`} onClick={() => setTab("activity")}>
          {tr("bank.mine")} {counts.active > 0 && <span className="tab-badge">{counts.active}</span>}
        </button>
        <button role="tab" aria-selected={tab === "credits"} className={`tab ${tab === "credits" ? "is-active" : ""}`} onClick={() => setTab("credits")}>{tr("bank.statement")}</button>
      </div>

      {user?.suspended && (
        <div className="notice notice--warn" role="status">
          <Icon name="suspend" size={18} />
          <span>Your Time Bank access is paused while an admin reviews recent activity. You can still browse and see your statement. <a href="/contact">Contact support</a></span>
        </div>
      )}
      <div className="bank-layout">
      <div className="bank-main">
      {loading && <SkeletonGrid count={3} />}

      {tab === "help" && <HelpWanted groups={groups} onTaken={() => { setTab("activity"); load({ quiet: true }); }} />}

      {!loading && tab === "browse" && matches.length > 0 && (
        <>
          <div className="section-label"><span>{tr("bank.matched")}</span></div>
          <div className="tile-grid match-grid">
            {matches.map((m) => (
              <article key={m.id} className="tile match-tile spotlight" onMouseMove={spotlightMove}>
                <span className="match-badge"><Icon name="insights" size={12} /> Matched</span>
                <div className="tile-head"><h3 className="tile-title">{m.title}</h3></div>
                <p className="tile-desc">{m.description || "No description given."}</p>
                <p className="match-reason">{m.reason}</p>
                <div className="tile-meta">
                  <span>{m.provider.name}</span>
                  <span>{m.estimatedHours}h · {Math.round(m.estimatedHours * config.creditsPerHour)} cr</span>
                </div>
                <button className="btn btn--primary btn--full" onClick={() => {
                  const [first, ...rest] = m.provider.name.split(" ");
                  setRequestFor({ _id: m.id, title: m.title, category: m.category, estimatedHours: m.estimatedHours,
                    provider: { _id: m.provider.id, firstName: first, lastName: rest.join(" ") } });
                  setRequestData((d) => ({ ...d, hours: m.estimatedHours }));
                }}>{tr("bank.request")}</button>
              </article>
            ))}
          </div>
          <div className="section-label"><span>{tr("bank.all")}</span></div>
        </>
      )}

      {!loading && tab === "browse" && (
        listings.length === 0 ? (
          <div className="how-it-works">
            <div className="empty-state">
              <IconTile name="handshake" size={26} className="empty-state-icon" />
              <h3>No services offered yet</h3>
              <p>Nobody in your circle has posted a service. Be the first — it takes about a minute.</p>
              <div className="empty-actions">
                <button className="btn btn--primary" onClick={() => setTab("post")}>Post a service</button>
                <Link to="/circles" className="btn btn--ghost">Invite friends</Link>
              </div>
            </div>
            <HowItWorks creditsPerHour={config.creditsPerHour} />
          </div>
        ) : (
          <>
            <div className="tile-grid">
              {listings.map((l) => (
                <article key={l._id} className="tile spotlight" onMouseMove={spotlightMove}>
                  <div className="tile-head">
                    <h3 className="tile-title">{l.title}</h3>
                    {LINKED.has(l.category) && <span className="chip chip--green" title="Completing this also creates a carbon record">carbon linked</span>}
                  </div>
                  <p className="tile-desc">{l.description || "No description given."}</p>
                  <div className="tile-meta">
                    <span>{l.provider?.firstName} {l.provider?.lastName}
                      {l.provider?.reliability && <span className={`rel-chip ${l.provider.reliability.pct == null ? "" : l.provider.reliability.pct >= 85 ? "is-good" : l.provider.reliability.pct < 60 ? "is-low" : ""}`}
                        title="Exchanges delivered vs dropped after accepting">{l.provider.reliability.label}</span>}</span>
                    <span>{l.estimatedHours}h · {Math.round(l.estimatedHours * config.creditsPerHour)} cr</span>
                  </div>
                  <button className="btn btn--primary btn--full"
                    onClick={() => { setRequestFor(l); setRequestData((d) => ({ ...d, hours: l.estimatedHours })); }}>
                    {tr("bank.request")}
                  </button>
                </article>
              ))}
            </div>
            <HowItWorks creditsPerHour={config.creditsPerHour} />
          </>
        )
      )}

      {!loading && tab === "post" && (
        <div className="post-layout">
        <form className="panel" onSubmit={createListing}>
          <label className="field-label" htmlFor="l-title">Title</label>
          <input id="l-title" className="field" value={form.title} placeholder="e.g. Python tutoring" maxLength={80}
            onChange={(e) => setForm({ ...form, title: e.target.value })} />

          {groups.length > 1 && (
            <>
              <label className="field-label" htmlFor="l-grp">Who can see it</label>
              <select id="l-grp" className="field" value={form.groupId || groups.find((g) => g.isActive)?.id || ""}
                onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name} · {g.memberCount} member{g.memberCount === 1 ? "" : "s"}{g.isActive ? " (active)" : ""}</option>)}
              </select>
              {(groups.find((g) => g.id === (form.groupId || groups.find((x) => x.isActive)?.id))?.memberCount || 0) < 2 && (
                <p className="field-hint field-hint--warn">Only you are in this circle — pick a circle your friends are in, or invite them first.</p>
              )}
            </>
          )}

          <label className="field-label" htmlFor="l-cat">Category</label>
          <select id="l-cat" className="field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            <option value="">Choose a category…</option>
            {categories.map((c) => (
              <option key={c.key} value={c.key}>{c.label}{c.linked ? " — carbon linked" : ""}</option>
            ))}
          </select>
          {form.category && (
            <p className="field-hint field-hint--accent">
              {LINKED.has(form.category) ? "Completing this creates a carbon record for the receiver. " : ""}
              {REMOTE.has(form.category)
                ? "Verified with a QR scan at the start and end of the call (share your screen)."
                : NEEDS_DISTANCE.has(form.category)
                ? "Verified with QR scans when you meet and arrive, plus an optional GPS trip recording."
                : "Verified with QR scans in person at the start and end."}
            </p>
          )}

          <label className="field-label" htmlFor="l-desc">Description</label>
          <textarea id="l-desc" className="field" rows="3" value={form.description} maxLength={500}
            placeholder="What exactly are you offering?"
            onChange={(e) => setForm({ ...form, description: e.target.value })} />

          <label className="field-label" htmlFor="l-hours">Typical duration (hours)</label>
          <input id="l-hours" className="field" type="number" min="0.25" max="8" step="0.25" value={form.estimatedHours}
            onChange={(e) => setForm({ ...form, estimatedHours: e.target.value })} />
          <p className="field-hint">Worth {Math.round((Number(form.estimatedHours) || 0) * config.creditsPerHour)} credits.</p>

          <div className="form-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setTab("browse")}>← Back to services</button>
            <button className="btn btn--primary" disabled={busy === "create"}>{busy === "create" ? "Posting…" : "Post service"}</button>
          </div>
        </form>
        <div className="post-preview" aria-label="Preview of your listing">
          <p className="card-label" style={{ margin: "0 0 10px" }}>Preview · how friends will see it</p>
          <article className="tile">
            <div className="tile-head">
              <h3 className="tile-title">{form.title.trim() || "Your service title"}</h3>
              {form.category && LINKED.has(form.category) && <span className="chip chip--green">carbon linked</span>}
            </div>
            <p className="tile-desc">{form.description.trim() || "A short description of what you're offering appears here."}</p>
            <p className="match-reason">
              <Icon name={REMOTE.has(form.category) ? "phone" : "location"} size={13} />{" "}
              {form.category ? (categories.find((c) => c.key === form.category)?.label || form.category) : "Pick a category"}
              {REMOTE.has(form.category) ? " · online" : form.category ? " · in person" : ""}
            </p>
            <div className="tile-meta">
              <span>{user?.name}</span>
              <span>{Number(form.estimatedHours) || 0}h · {Math.round((Number(form.estimatedHours) || 0) * config.creditsPerHour)} cr</span>
            </div>
            <span className="btn btn--primary btn--full" aria-hidden="true">Request this</span>
          </article>
          <ul className="post-tips">
            <li><Icon name="check" size={14} /> Say exactly what you'll do and for how long.</li>
            <li><Icon name="check" size={14} /> Friends pay only for the time measured between the two QR scans.</li>
            <li><Icon name="check" size={14} /> Remote categories get a private meeting link automatically.</li>
          </ul>
        </div>
        </div>
      )}

      {!loading && tab === "credits" && <div className="panel"><CreditStatement /></div>}

      {!loading && tab === "activity" && (
        transactions.length === 0 ? (
          <div className="empty-state">
            <IconTile name="hourglass" size={26} className="empty-state-icon" />
            <h3>No exchanges yet</h3>
            <p>Once you request or provide a service it appears here with its full status and verification.</p>
            <div className="empty-actions">
              <button className="btn btn--primary" onClick={() => setTab("browse")}>Browse services</button>
              <button className="btn btn--ghost" onClick={() => setTab("post")}>Offer one instead</button>
            </div>
          </div>
        ) : (
          <div className="row-list">
            {transactions.map((t) => {
              const provider = isMine(t, "provider");
              const other = provider ? t.receiver : t.provider;
              const canAct = ACTIVE.has(t.status);
              const level = LEVEL[t.proof?.level || "none"];
              const iConfirmed = provider ? t.providerConfirmed : t.receiverConfirmed;
              return (
                <article key={t._id} className="row txn-row">
                  <div className="row-main">
                    <p className="row-title">
                      {t.listing?.title || t.title || t.category.replace(/_/g, " ")}
                      {t.helpRequest && <span className="chip chip--muted">asked for help</span>}
                      <span className={`chip chip--${STATUS_CHIP[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                      {(t.proof?.level && t.proof.level !== "none") || t.status === "COMPLETED" ? (
                        <span className={`chip chip--${level.chip}`}>{level.label}</span>
                      ) : null}
                    </p>
                    <p className="row-meta">
                      {provider ? "You provide for" : "Provided by"} {other?.firstName} {other?.lastName}
                      {" · "}{t.hours}h · {t.credits} credits
                      {t.proof?.measuredMinutes != null && ` · measured ${t.proof.measuredMinutes} min`}
                      {t.proof?.trace?.distanceMetres ? ` · GPS ${(t.proof.trace.distanceMetres / 1000).toFixed(1)} km` : ""}
                    </p>
                    {t.status === "COMPLETED" && t.pointsNote && <p className="row-note">{t.pointsNote}</p>}
                    {t.linkedCarbonActivity && <p className="row-note"><Icon name="sprout" size={14} /> A carbon record was created automatically from this exchange.</p>}
                    {t.status === "ACCEPTED" && (
                      <p className="row-note">
                        {provider ? "When you meet, tap “Start session” and let them scan your QR." : "When you meet, tap “Scan start QR” and scan their screen."}
                      </p>
                    )}
                    {t.meetingUrl && ["ACCEPTED", "IN_PROGRESS"].includes(t.status) && (
                      <p className="row-note"><Icon name="link" size={14} /> <a href={t.meetingUrl} target="_blank" rel="noopener noreferrer">{tr("help.join")}</a> — read out the code from the QR screen on the call to start and end the session.</p>
                    )}
                    {t.scheduledFor && ["ACCEPTED", "IN_PROGRESS"].includes(t.status) && new Date(t.scheduledFor) > new Date() && (
                      <p className="row-note"><Icon name="clock" size={14} /> Due {new Date(t.scheduledFor).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{t.extensions ? ` · extended ${t.extensions}×` : ""}</p>
                    )}
                    {t.scheduledFor && ["ACCEPTED", "IN_PROGRESS"].includes(t.status) && new Date(t.scheduledFor) <= new Date() && (
                      <div className="overdue-box" role="status">
                        <p><Icon name="warn" size={15} /> {provider ? "The deadline has passed - finish the session with the QR, or tell them if you can't make it." : tr("help.overdue")}</p>
                        {!provider && (
                          <div className="overdue-actions">
                            <button className="btn btn--primary btn--sm" onClick={() => setSessionFor(t)}>{tr("help.done")}</button>
                            {(t.extensions || 0) < 3 && <>
                              <button className="btn btn--ghost btn--sm" disabled={busy === t._id} onClick={() => extend(t, 24)}>{tr("help.extend")}: +1 day</button>
                              <button className="btn btn--ghost btn--sm" disabled={busy === t._id} onClick={() => extend(t, 72)}>+3 days</button>
                            </>}
                            {!t.proof?.checkOut?.at && <button className="btn btn--ghost btn--sm" onClick={() => { setCancelFor(t); setCancelReason(""); }}>{tr("help.notDone")}</button>}
                          </div>
                        )}
                      </div>
                    )}
                    {t.status === "CANCELLED" && t.cancelReason && (
                      <p className="row-note">Cancelled{String(t.cancelledBy) === String(user?.id || user?._id) ? " by you" : ""}: {t.cancelReason}</p>
                    )}
                    {t.status === "DISPUTED" && (
                      <p className="row-note"><Icon name="lock" size={14} /> {t.escrow?.state === "held" ? `${t.escrow.amount} credits frozen until an admin resolves this (auto-refund after 14 days). ` : ""}Reason: {t.disputeReason}</p>
                    )}
                    {t.hoursReducedBy === "receiver" && t.status === "EXECUTED" && (
                      <p className="row-note row-note--warn"><Icon name="clock" size={14} /> {provider
                        ? `${t.receiver?.firstName || "They"} confirmed ${t.hours} h instead of the agreed time. Confirm to accept it, or raise a dispute.`
                        : `You confirmed ${t.hours} h - waiting for ${t.provider?.firstName || "the provider"} to agree.`}</p>
                    )}
                    {t.escrow?.state === "held" && t.status !== "DISPUTED" && (
                      <p className="row-note"><Icon name="lock" size={14} /> {t.escrow.amount} credits reserved {provider ? "for you" : "from your balance"} — paid only for measured time.</p>
                    )}
                  </div>

                  <div className="row-actions">
                    {t.status === "REQUESTED" && provider && (
                      <button className="btn btn--primary btn--sm" disabled={busy === t._id}
                        onClick={() => act(transactionApi.accept, t._id, "Request accepted")}>{tr("bank.accept")}</button>
                    )}
                    {["ACCEPTED", "IN_PROGRESS"].includes(t.status) && (
                      <button className="btn btn--primary btn--sm" onClick={() => setSessionFor(t)}>
                        <Icon name={provider ? (t.status === "ACCEPTED" ? "play" : "stop") : "camera"} size={15} />{" "}
                        {t.status === "ACCEPTED"
                          ? provider ? tr("bank.start") : tr("bank.scanStart")
                          : provider ? tr("bank.end") : tr("bank.scanEnd")}
                      </button>
                    )}
                    {t.status === "EXECUTED" && !iConfirmed && (
                      <button className="btn btn--primary btn--sm" disabled={busy === t._id} onClick={() => setConfirmFor(t)}>
                        {provider ? tr("common.confirm") : tr("bank.confirmRate")}
                      </button>
                    )}
                    {t.status === "ACCEPTED" && provider && (
                      <button className="btn btn--ghost btn--sm" disabled={busy === t._id} title="Without QR proof the exchange earns no points"
                        onClick={() => act(transactionApi.execute, t._id, "Marked as delivered")}>Done without QR</button>
                    )}
                    {canAct && (
                      <details className="row-more">
                        <summary className="btn btn--ghost btn--sm" aria-label="More actions">⋯</summary>
                        <div className="row-more-menu">
                          {/* a dispute needs something to have happened; before that, cancelling returns the credits */}
                          {!(provider && t.status === "ACCEPTED" && !t.proof?.checkIn?.at) && (
                            <button className="btn btn--danger btn--sm" disabled={busy === t._id} onClick={() => setDisputeFor(t)}>Dispute</button>
                          )}
                          {/* once the session started (or was marked delivered) the receiver disputes instead of cancelling */}
                          {!t.proof?.checkOut?.at && (provider || !(t.proof?.checkIn?.at || (t.status === "EXECUTED" && t.providerConfirmed))) && (
                            <button className="btn btn--ghost btn--sm" disabled={busy === t._id}
                              onClick={() => { setCancelFor(t); setCancelReason(""); }}>Cancel exchange</button>
                          )}
                        </div>
                      </details>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      </div>
      <BankAside user={user} groups={groups} transactions={transactions} onTab={setTab} />
      </div>

      {requestFor && (
        <div className="modal-backdrop" onClick={() => setRequestFor(null)}>
          <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={submitRequest}>
            <h3>Request: {requestFor.title}</h3>
            <p className="modal-sub">from {requestFor.provider?.firstName} {requestFor.provider?.lastName}</p>

            <label className="field-label" htmlFor="r-hours">Hours</label>
            <input id="r-hours" className="field" type="number" min="0.25" max="8" step="0.25" value={requestData.hours}
              onChange={(e) => setRequestData({ ...requestData, hours: e.target.value })} />
            <p className="field-hint">
              Up to {Math.round((Number(requestData.hours) || 0) * config.creditsPerHour)} credits (you have {user?.credits ?? 0}).
              You only pay for the time measured between the two QR scans.
            </p>

            {NEEDS_DISTANCE.has(requestFor.category) && (
              <>
                <label className="field-label" htmlFor="r-km">Expected trip distance (km)</label>
                <input id="r-km" className="field" type="number" min="0" step="0.5" value={requestData.distanceKm}
                  placeholder="e.g. 12" onChange={(e) => setRequestData({ ...requestData, distanceKm: e.target.value })} />
                <p className="field-hint field-hint--accent">An estimate: it counts at most what fits the time measured between the QR scans. Record the trip with GPS and the measured distance is used instead.</p>
              </>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setRequestFor(null)}>Cancel</button>
              <button className="btn btn--primary" disabled={busy === "request"}>{busy === "request" ? "Sending…" : "Send request"}</button>
            </div>
          </form>
        </div>
      )}

      {cancelFor && (
        <div className="modal-backdrop" onClick={() => setCancelFor(null)}>
          <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={submitCancel}>
            <h3>Cancel: {cancelFor.listing?.title || cancelFor.title || cancelFor.category.replace(/_/g, " ")}</h3>
            <p className="modal-sub">Any reserved credits go straight back. {cancelFor.status !== "REQUESTED" && isMine(cancelFor, "provider") ? "Dropping out after accepting counts against your reliability, and a help request goes back on the board for someone else." : ""}</p>
            <div className="chip-row">
              {["Can't make it in time", "Not needed any more", "Couldn't reach them", "Found another way"].map((r) => (
                <button key={r} type="button" className={`chip-btn ${cancelReason === r ? "is-on" : ""}`} onClick={() => setCancelReason(r)}>{r}</button>
              ))}
            </div>
            <label className="field-label" htmlFor="c-reason">Reason {cancelFor.status === "REQUESTED" ? "(optional)" : "(shown to them)"}</label>
            <input id="c-reason" className="field" maxLength={300} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setCancelFor(null)}>Keep it</button>
              <button className="btn btn--danger" disabled={busy === cancelFor._id}>{busy === cancelFor._id ? "Cancelling…" : "Cancel exchange"}</button>
            </div>
          </form>
        </div>
      )}

      {confirmFor && (
        <div className="modal-backdrop" onClick={() => setConfirmFor(null)}>
          <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={submitConfirm}>
            <h3>{isMine(confirmFor, "receiver") ? "Confirm & rate" : "Confirm delivery"}</h3>
            <p className="modal-sub">
              {confirmFor.proof?.measuredMinutes != null
                ? `Measured session: ${confirmFor.proof.measuredMinutes} min. Credits are based on this (max ${confirmFor.hours} h).`
                : "No QR scans were made, so this is a self-reported exchange: credits move but no points are earned."}
            </p>
            {isMine(confirmFor, "receiver") && (
              <>
                <label className="field-label">How was it?</label>
                <div className="star-row" role="radiogroup" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button type="button" key={n} role="radio" aria-checked={rating === n}
                      className={`star ${n <= rating ? "is-on" : ""}`} onClick={() => setRating(n)} aria-label={`${n} star${n > 1 ? "s" : ""}`}><Icon name="star" size={22} fill="currentColor" /></button>
                  ))}
                </div>
                <label className="field-label" htmlFor="c-comment">Comment (optional)</label>
                <textarea id="c-comment" className="field" rows="2" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} />
              </>
            )}
            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setConfirmFor(null)}>Not yet</button>
              <button className="btn btn--primary" disabled={busy === confirmFor._id}>{busy === confirmFor._id ? "Confirming…" : "Confirm"}</button>
            </div>
          </form>
        </div>
      )}

      {disputeFor && (
        <div className="modal-backdrop" onClick={() => setDisputeFor(null)}>
          <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={submitDispute}>
            <h3>Dispute: {disputeFor.listing?.title || disputeFor.title || disputeFor.category}</h3>
            <p className="modal-sub">No credits will move while this is disputed.</p>
            <label className="field-label" htmlFor="d-reason">Reason</label>
            <textarea id="d-reason" className="field" rows="3" value={disputeReason}
              placeholder="What went wrong?" onChange={(e) => setDisputeReason(e.target.value)} />
            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setDisputeFor(null)}>Cancel</button>
              <button className="btn btn--danger" disabled={busy === disputeFor._id}>{busy === disputeFor._id ? "Submitting…" : "Submit dispute"}</button>
            </div>
          </form>
        </div>
      )}

      {sessionFor && (
        <ProofSession
          key={`${sessionFor._id}-${sessionFor.status}`}
          txn={sessionFor}
          role={isMine(sessionFor, "provider") ? "provider" : "receiver"}
          onClose={() => { setSessionFor(null); load({ quiet: true }); }}
          onChanged={onSessionChanged}
        />
      )}
    </AppShell>
  );
}

function HowItWorks({ creditsPerHour }) {
  return (
    <>
      <div className="section-label"><span>How a verified exchange works</span></div>
      <div className="how-grid">
        <div className="how-card spotlight" onMouseMove={spotlightMove}>
          <span className="how-step">1</span>
          <h4>Request &amp; accept</h4>
          <p>Pick a service from your circle. Every hour is worth {creditsPerHour} credits, whatever the skill.</p>
        </div>
        <div className="how-card spotlight" onMouseMove={spotlightMove}>
          <span className="how-step">2</span>
          <h4>Scan to start</h4>
          <p>When you meet, the provider shows a QR that changes every 30 s; the receiver scans it. Both locations are checked.</p>
        </div>
        <div className="how-card spotlight" onMouseMove={spotlightMove}>
          <span className="how-step">3</span>
          <h4>Scan to finish</h4>
          <p>A second scan ends the session. Credits follow the measured time — never more than agreed.</p>
        </div>
        <div className="how-card spotlight" onMouseMove={spotlightMove}>
          <span className="how-step">4</span>
          <h4>Carbon is logged for you</h4>
          <p>Ride shares, errands, repairs and remote help create a verified carbon saving automatically.</p>
        </div>
      </div>
    </>
  );
}

/** Right-hand summary on wide screens: balance, escrow, open exchanges and the
 *  active circle with its invite code - the things people check most. */
function BankAside({ user, groups, transactions, onTab }) {
  const { t } = useT();
  const active = groups.find((g) => g.isActive) || groups[0];
  const open = transactions.filter((x) => ["REQUESTED", "ACCEPTED", "IN_PROGRESS", "EXECUTED"].includes(x.status)).length;
  const done = transactions.filter((x) => x.status === "COMPLETED").length;
  const copy = async () => {
    try { await navigator.clipboard.writeText(active.inviteCode); toast.success("Invite code copied"); } catch { /* ignore */ }
  };
  return (
    <aside className="bank-aside" aria-label={t("bank.summary")}>
      <div className="panel aside-card">
        <p className="aside-title">{t("bank.summary")}</p>
        <div className="aside-balance">
          <div><strong className="count-up">{user?.credits ?? 0}</strong><span>{t("bank.spendable")}</span></div>
          <div><strong>{user?.heldCredits ?? 0}</strong><span><Icon name="lock" size={12} /> {t("bank.reserved")}</span></div>
        </div>
        <div className="aside-row"><span>{t("bank.open")}</span><strong>{open}</strong></div>
        <div className="aside-row"><span>Completed</span><strong>{done}</strong></div>
        <div className="aside-row"><span>Hours given = credits</span><strong>1 h = 10</strong></div>
        <button className="btn btn--ghost btn--sm btn--full" onClick={() => onTab("credits")}>{t("bank.statement")} →</button>
      </div>
      {active && (
        <div className="panel aside-card">
          <p className="aside-title">{t("bank.circle")}</p>
          <p className="aside-circle">{active.name}</p>
          <div className="member-meter" aria-hidden="true"><span style={{ width: `${(active.memberCount / 50) * 100}%` }} /></div>
          <p className="field-hint">{active.memberCount} / 50 {t("bank.members")} · {active.memberCount >= 5 ? "leaderboards live" : `${5 - active.memberCount} more to unlock leaderboards`}</p>
          <div className="aside-code">
            <span>{t("bank.invite")}</span>
            <button type="button" className="circle-code" onClick={copy} title="Copy">{active.inviteCode}</button>
          </div>
          <Link to="/circles" className="btn btn--ghost btn--sm btn--full">Manage circles →</Link>
        </div>
      )}
    </aside>
  );
}
