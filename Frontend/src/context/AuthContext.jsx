import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { authApi, configApi } from "../api";
import { clearSessionData } from "../utils/session";
import { sget, sset } from "../utils/safeStorage";
// Note: this project uses react-router-dom (v7), not the standalone
// "react-router" package. Every component below imports from
// "react-router-dom" to match Frontend/package.json.

const AuthContext = createContext(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    // A damaged or edited saved login (storage cleaner, old version, private
    // mode) must never crash the app to a blank page: drop it and sign in again.
    try {
      const raw = localStorage.getItem("stbct_user");
      const u = raw ? JSON.parse(raw) : null;
      if (u && typeof u === "object" && localStorage.getItem("stbct_token")) return u;
    } catch { /* fall through */ }
    try { clearSessionData(); } catch { /* storage blocked */ }
    return null;
  });
  const [config, setConfig] = useState({ creditsPerHour: 10, serviceCategories: [], transportModes: [] });
  const [loading, setLoading] = useState(true);

  const persist = (token, u) => {
    sset("stbct_token", token);
    sset("stbct_user", JSON.stringify(u));
    setUser(u);
  };

  const login = useCallback(async (email, password) => {
    const { token, user: u } = await authApi.login({ email, password });
    persist(token, u);
    return u;
  }, []);

  /** Used by VerifyEmail.jsx once /auth/verify-email returns a fresh token+user. */
  const establishSession = useCallback((token, u) => {
    persist(token, u);
    return u;
  }, []);

  const register = useCallback(async (payload) => {
    // Registration now requires email verification - no token is issued yet.
    // Returns { requiresVerification: true, email, group } for the caller
    // (SignUp.jsx) to redirect to the check-email page.
    return authApi.register(payload);
  }, []);

  const logout = useCallback(() => {
    clearSessionData();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { user: u } = await authApi.me();
      sset("stbct_user", JSON.stringify(u));
      setUser(u);
      return u;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    // Config is supplementary (business constants for labels/dropdowns) and
    // must NEVER gate rendering - fetch it in the background and let the UI
    // paint with the defaults in the meantime. Blocking on it here was a
    // direct cause of the loading screen flashing on every page load.
    // The catalogue (foods, transport modes, factors) is needed by every
    // form. If the server is still waking up, keep trying with back-off
    // (5 s, 10 s, 20 s, then every 40 s) and again when the phone reconnects.
    let cfgTimer = null, cfgTries = 0, cfgDone = false;
    const loadConfig = () => {
      if (cancelled || cfgDone) return;
      clearTimeout(cfgTimer);
      configApi.get()
        .then((cfg) => { if (!cancelled) { cfgDone = true; setConfig(cfg); } })
        .catch(() => { if (!cancelled) cfgTimer = setTimeout(loadConfig, Math.min(40000, 5000 * 2 ** cfgTries++)); });
    };
    loadConfig();
    window.addEventListener("online", loadConfig);
    const stopConfig = () => { clearTimeout(cfgTimer); window.removeEventListener("online", loadConfig); };

    const token = sget("stbct_token");

    // No token = definitively logged out. Resolve synchronously so
    // ProtectedRoute can redirect immediately instead of flashing a spinner.
    if (!token) {
      setUser(null);
      setLoading(false);
      return () => { cancelled = true; stopConfig(); };
    }

    // We have a token AND a cached user (read during useState init), so the
    // UI can render the real, correct page straight away. The /auth/me call
    // below still runs to validate the token and refresh the profile, but it
    // happens silently in the background - the user never sees a loading
    // state for it. This is what removes the flicker on navigation.
    const cachedUser = sget("stbct_user");
    if (cachedUser) setLoading(false);

    authApi
      .me()
      .then(({ user: u }) => {
        if (cancelled) return;
        sset("stbct_user", JSON.stringify(u));
        setUser(u);
      })
      .catch((err) => {
        if (cancelled) return;
        // Only a real "session expired/invalid" answer signs you out. A phone
        // that is offline, or a server still waking up, keeps the saved
        // session - the next request simply tries again.
        if (err?.status === 401 || err?.status === 403) {
          clearSessionData();
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; stopConfig(); };
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, config, loading, login, register, logout, refreshUser, establishSession, isAuthed: Boolean(user) }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default AuthContext;
