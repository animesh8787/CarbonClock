import axios from "axios";
import { clearSessionData } from "../utils/session";
import { sget } from "../utils/safeStorage";

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1";

const axiosClient = axios.create({
  baseURL: BASE_URL,
  headers: { "Content-Type": "application/json" },
  // Never leave a spinner forever: a hung request fails after 30 s (GETs are
  // then retried below; a sleeping free-tier server wakes within that window).
  timeout: 30000,
});

/**
 * A random id this install generates once and keeps. The server stores only a
 * keyed hash of it - it is how one phone is stopped from both showing and
 * scanning the same Time Bank QR. Not a fingerprint: clearing site data
 * simply makes a new one.
 */
let memoryId = null; // private browsing: storage is blocked, keep one id for this session
export const deviceId = () => {
  try {
    let id = localStorage.getItem("cc_device");
    if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
      id = (crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}-${Math.random().toString(36).slice(2, 14)}`);
      localStorage.setItem("cc_device", id);
    }
    return id;
  } catch {
    memoryId = memoryId || (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}-x`);
    return memoryId;
  }
};

// Attach the JWT (and the install id) to every request
axiosClient.interceptors.request.use((config) => {
  const token = sget("stbct_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const dev = deviceId();
  if (dev) config.headers["X-Device-Id"] = dev;
  return config;
});

// Free hosting tiers sleep when idle; the first request after a nap can fail
// with a network error or 502/503 while the server wakes. Safe (GET) requests
// (and writes marked idempotent, e.g. logging with a one-time id)
// are retried quietly with back-off so the user sees a short wait, not an error.
const RETRYABLE = new Set([502, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One place to handle expired sessions, so no component needs its own 401 logic
axiosClient.interceptors.response.use(
  (res) => res,
  async (err) => {
    const status = err.response?.status;
    const cfg = err.config;
    // The phone itself is offline: retrying can't help, so say so at once
    // instead of showing "Logging..." for ten seconds.
    const deviceOffline = !err.response && typeof navigator !== "undefined" && navigator.onLine === false;
    if (cfg && !deviceOffline && ((cfg.method || "get").toLowerCase() === "get" || cfg.idempotent) && (!err.response || RETRYABLE.has(status))) {
      cfg.__retries = (cfg.__retries || 0) + 1;
      if (cfg.__retries <= (cfg.retry ?? 3)) {
        await sleep(1500 * cfg.__retries);
        return axiosClient(cfg);
      }
    }
    if (status === 401 && sget("stbct_token")) {
      clearSessionData();
      if (!window.location.pathname.match(/^\/(login|SignUp|)$/i)) {
        window.location.href = "/login";
      }
    }
    // Normalise the error shape so callers can always read err.message,
    // and preserve any application-level error code (e.g. "EMAIL_NOT_VERIFIED")
    // the backend attaches, so components can react to specific error types.
    const message = deviceOffline
      ? "You're offline - nothing was saved. Connect to the internet and try again."
      : !err.response
      ? "Can't reach CarbonClock right now - check your connection (the server may be waking up; try again in a few seconds)."
      : err.response?.data?.message || err.message || "Something went wrong. Please try again.";
    const normalised = new Error(message);
    normalised.code = err.response?.data?.code;
    normalised.status = status;
    return Promise.reject(normalised);
  }
);

export default axiosClient;
