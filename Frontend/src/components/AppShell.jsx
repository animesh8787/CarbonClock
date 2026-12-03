import { useCallback, useEffect, useRef, useState } from "react";
import UiIcon from "./Icon";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { transactionApi, carbonApi } from "../api";
import PillNav from "./PillNav";
import FeedbackWidget from "./FeedbackWidget";
import SectionClock, { sectionOf } from "./SectionClock";
import { initTabGliders, initReveal } from "../utils/motion";
import QrScanner from "./QrScanner";
import ThemeSwitch, { ThemeToggle } from "./ThemeSwitch";
import usePwaInstall from "../hooks/usePwaInstall";
import { tryLocation, activeTrips, onActiveTripsChange } from "../utils/geo";
import { onOpenScanner, openGlobalScanner, emitDataChanged, openFeedback } from "../utils/appEvents";
import navLogo from "../assets/navMark.png";
import { useT, LanguageSwitch } from "../i18n/LanguageContext";

/**
 * Shared shell for every authenticated page.
 *
 * Laptop / desktop: the same PillNav as the landing page (one visual language).
 * Phone: a compact top bar + a thumb-reachable bottom tab bar with a central
 * Scan button - the action people use most on a phone (QR check-ins, rides).
 *
 * The shell also owns the app-wide QR scanner, so a code can be scanned from
 * any page, and shows a "trip recording" pill while GPS is running.
 */
const NAV_ITEMS = [
  { key: "nav.dashboard", href: "/dashboard" },
  { key: "nav.calculator", href: "/calculator" },
  { key: "nav.timebank", href: "/marketplace" },
  { key: "nav.insights", href: "/insights" },
  { key: "nav.circles", href: "/circles" },
  { key: "nav.leaderboard", href: "/leaderboard" },
];

const parse = (text) => {
  const p = String(text || "").split(":");
  return p.length === 6 && p[0] === "CCPROOF" ? { kind: p[2], id: p[3], phase: p[4], code: p[5] } : null;
};

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ICONS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  log: "M12 3v18M3 12h18",
  bank: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  more: "M4 6h16M4 12h16M4 18h16",
  scan: "M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10",
};

export default function AppShell({ children, wide = false }) {
  const { user, logout, refreshUser } = useAuth();
  const { t } = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const pwa = usePwaInstall();

  const [scanOpen, setScanOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [trips, setTrips] = useState(activeTrips());
  const [refreshKey, setRefreshKey] = useState(0);
  const [spinning, setSpinning] = useState(false);

  /** Logo click = refresh: re-mounts the page (every section reloads its data),
   *  refreshes the credit balance in the bar, and tells listeners to re-fetch.
   *  A running GPS trip is untouched (it lives outside the page). */
  const refreshAll = useCallback(() => {
    setRefreshKey((k) => k + 1);
    setSpinning(true);
    setTimeout(() => setSpinning(false), 800);
    refreshUser?.();
    emitDataChanged({ type: "refresh" });
    toast.success(t("common.refreshed"), { id: "refresh", duration: 1800 });
  }, [refreshUser, t]);

  useEffect(() => onOpenScanner(() => setScanOpen(true)), []);

  // motion layer: sliding tab highlight + cards rising in on scroll
  const rootRef = useRef(null);
  useEffect(() => {
    const stopGliders = initTabGliders(rootRef.current);
    const stopReveal = initReveal(rootRef.current);
    return () => { stopGliders(); stopReveal(); };
  }, []);

  // credits pill ticks with a floating "+10" / "−10" when the balance changes
  const prevCredits = useRef(user?.credits);
  const [creditDelta, setCreditDelta] = useState(null);
  useEffect(() => {
    const before = prevCredits.current, now = user?.credits;
    prevCredits.current = now;
    if (typeof before !== "number" || typeof now !== "number" || before === now) return undefined;
    setCreditDelta({ d: now - before, k: Date.now() });
    const id = setTimeout(() => setCreditDelta(null), 1800);
    return () => clearTimeout(id);
  }, [user?.credits]);
  useEffect(() => onActiveTripsChange(setTrips), []);
  useEffect(() => { setMoreOpen(false); }, [location.pathname]);
  // "Scan a QR" home-screen shortcut (manifest) opens the scanner directly
  useEffect(() => {
    if (new URLSearchParams(location.search).get("scan") === "1") setScanOpen(true);
  }, [location.search]);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const handleScan = useCallback(async (text, opts = {}) => {
    setScanOpen(false);
    if (opts.manual) {
      toast("To type a code, open the exchange in Time Bank → My exchanges, or the ride in Calculator → Shared ride.", { icon: "ℹ️", duration: 7000 });
      return;
    }
    const p = parse(text);
    if (!p) {
      toast.error("That QR isn't a CarbonClock code.");
      return;
    }
    const loc = await tryLocation({ timeout: 6000 });
    try {
      if (p.kind === "txn") {
        const res = await transactionApi.scanQr(text, loc || undefined);
        toast.success(res.message, { duration: 6000 });
        emitDataChanged({ type: "txn", id: p.id });
        if (!location.pathname.startsWith("/marketplace")) navigate("/marketplace?tab=activity");
      } else if (p.kind === "ride") {
        const res = await carbonApi.joinRide({ qr: text, location: loc || undefined });
        toast.success(res.message, { duration: 7000 });
        emitDataChanged({ type: "ride", id: p.id });
      } else {
        toast.error("Unknown CarbonClock code.");
      }
    } catch (err) {
      toast.error(err.message, { duration: 7000 });
    }
  }, [location.pathname, navigate]);

  const section = sectionOf(location.pathname);
  const initial = (user?.firstName || "?").charAt(0).toUpperCase();
  const installButton = (className = "") =>
    pwa.canPrompt ? (
      <button className={`btn btn--ghost btn--sm ${className}`} onClick={() => pwa.install()}>⤓ {t("nav.install")}</button>
    ) : pwa.showIosHint ? (
      <button className={`btn btn--ghost btn--sm ${className}`}
        onClick={() => toast("On iPhone: tap the Share button, then “Add to Home Screen”.", { icon: <UiIcon name="phone" />, duration: 8000 })}>
        ⤓ {t("nav.install")}
      </button>
    ) : null;

  return (
    <div className="cc-root" data-sec={section} ref={rootRef}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className="orb orb-1" />
      <div className="orb orb-2" />

      <div className={wide ? "page page--wide" : "page"}>
        <SectionClock section={section} />
        <header className="app-topbar">
          <Link to={location.pathname} className={`app-mobile-brand ${spinning ? "is-spinning" : ""}`} aria-label="Refresh this page"
            onClick={(e) => { e.preventDefault(); refreshAll(); }}>
            <img src={navLogo} alt="" width="34" height="34" />
            <span>CarbonClock</span>
          </Link>

          <PillNav
            logo={navLogo}
            logoAlt="CarbonClock"
            items={NAV_ITEMS.map((n) => ({ label: t(n.key), href: n.href }))}
            activeHref={location.pathname}
            className="app-nav"
            ease="power2.easeOut"
            baseColor="var(--nav-base)"
            pillColor="var(--nav-pill)"
            hoveredPillTextColor="var(--nav-hover-ink)"
            pillTextColor="var(--nav-ink)"
            initialLoadAnimation={false}
            onLogoClick={refreshAll}
          />

          <div className="app-topbar-right">
            <button className="nav-icon-btn desktop-only" onClick={() => openGlobalScanner()} title="Scan a CarbonClock QR" aria-label="Scan QR">
              <Icon d={ICONS.scan} />
            </button>
            {installButton("desktop-only")}
            <ThemeToggle className="desktop-only" />
            <LanguageSwitch />
            <Link to="/marketplace?tab=credits" className={`nav-credit-pill${creditDelta ? " is-ticking" : ""}`} title="Your time credits — open statement">
              {creditDelta && <span key={creditDelta.k} className={`credit-float ${creditDelta.d > 0 ? "is-up" : "is-down"}`} aria-hidden="true">{creditDelta.d > 0 ? "+" : "−"}{Math.abs(creditDelta.d)}</span>}
              <span className="nav-dot" />
              {user?.credits ?? 0}<span className="nav-credit-unit"> {t("nav.credits")}</span>
              {user?.heldCredits > 0 && <span className="nav-credit-held" title="Reserved for accepted exchanges">+{user.heldCredits}<UiIcon name="lock" size={11} /></span>}
            </Link>
            <Link to="/profile" className="nav-mini-avatar" title={user?.name || "Account"} aria-label="Your profile">
              {user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initial}
            </Link>
            <button className="nav-logout desktop-only" onClick={handleLogout} aria-label="Sign out" title="Sign out"><UiIcon name="power" size={17} /></button>
          </div>
        </header>

        {trips.length > 0 && (
          <Link to={trips.some((k) => k.startsWith("txn_")) ? "/marketplace?tab=activity" : "/calculator"} className="trip-pill" role="status">
            <span className="trip-dot" /> Trip recording — tap to view or stop
          </Link>
        )}

        <main id="main" className="app-main" key={refreshKey}>{children}</main>

        <footer className="app-footer">
          <span className="app-footer-brand">CarbonClock — Track · Act · Sustain</span>
          <nav className="app-footer-links" aria-label="Secondary">
            <Link to="/profile">Profile</Link>
            <Link to="/circles">Circles</Link>
            <Link to="/contact">Contact &amp; support</Link>
            {user?.isAdmin && <Link to="/admin">Admin analytics</Link>}
            <Link to="/home">Main site</Link>
          </nav>
        </footer>
      </div>

      {/* ---------- Phone: bottom tab bar ---------- */}
      <nav className="bottom-nav" aria-label="Main">
        <NavLink to="/dashboard" className="bn-item"><Icon d={ICONS.home} /><span>{t("nav.home")}</span></NavLink>
        <NavLink to="/calculator" className="bn-item"><Icon d={ICONS.log} /><span>{t("nav.log")}</span></NavLink>
        <button className="bn-scan" onClick={() => setScanOpen(true)} aria-label="Scan QR"><Icon d={ICONS.scan} /></button>
        <NavLink to="/marketplace" className="bn-item"><Icon d={ICONS.bank} /><span>{t("nav.timebank")}</span></NavLink>
        <button className={`bn-item ${moreOpen ? "active" : ""}`} onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen}>
          <Icon d={ICONS.more} /><span>{t("nav.more")}</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="More">
            <span className="sheet-grip" aria-hidden="true" />
            <div className="sheet-grid">
              <Link to="/insights" className="sheet-item"><UiIcon name="insights" size={20} /><span>{t("nav.insights")}</span></Link>
              <Link to="/circles" className="sheet-item"><UiIcon name="circles" size={20} /><span>{t("nav.circles")}</span></Link>
              <Link to="/leaderboard" className="sheet-item"><UiIcon name="leaderboard" size={20} /><span>{t("nav.leaderboard")}</span></Link>
              <Link to="/profile" className="sheet-item"><UiIcon name="profile" size={20} /><span>{t("nav.profile")}</span></Link>
              <Link to="/contact" className="sheet-item"><UiIcon name="mail" size={20} /><span>{t("nav.support")}</span></Link>
              <button className="sheet-item" onClick={() => { setMoreOpen(false); openFeedback(); }}><UiIcon name="chat" size={20} /><span>{t("nav.feedback")}</span></button>
              {user?.isAdmin && <Link to="/admin" className="sheet-item"><UiIcon name="admin" size={20} /><span>{t("nav.admin")}</span></Link>}
              <Link to="/home" className="sheet-item"><UiIcon name="globe" size={20} /><span>{t("nav.site")}</span></Link>
              <button className="sheet-item" onClick={handleLogout}><UiIcon name="logout" size={20} /><span>{t("nav.signout")}</span></button>
            </div>
            <div className="sheet-lang"><span>{t("nav.language")}</span><LanguageSwitch /></div>
            <div className="sheet-lang"><span>Appearance</span><ThemeSwitch /></div>
            {installButton("btn--full")}
          </div>
        </div>
      )}

      <QrScanner
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onResult={handleScan}
        title="Scan a CarbonClock QR"
        manualHint="Session and ride QRs can be scanned here. To type a code, open that exchange or ride."
      />
      <FeedbackWidget />
    </div>
  );
}
