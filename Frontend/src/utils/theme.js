/**
 * Light / dark theme for the app, auth and contact screens (the landing page
 * has its own fixed look). "system" follows the phone or laptop setting.
 * The same few lines run inline in index.html so there is no flash on load.
 */
import { useEffect, useSyncExternalStore } from "react";

const KEY = "cc-theme";
const CHANGED = "cc:theme";
export const THEMES = ["system", "light", "dark"];
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export function getPref() {
  try {
    const v = localStorage.getItem(KEY);
    return THEMES.includes(v) ? v : "system";
  } catch { return "system"; }
}

export const resolveTheme = (pref = getPref()) => (pref === "system" ? (media().matches ? "dark" : "light") : pref);

export function applyTheme() {
  const theme = resolveTheme();
  document.documentElement.dataset.theme = theme;
  // the browser bar matches the page; the landing page is always dark olive
  const landing = /^\/(home)?$/i.test(window.location.pathname);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" && !landing ? "#f4f3ea" : "#2f3a1b");
  window.dispatchEvent(new Event(CHANGED));
}

export function setPref(pref) {
  try { localStorage.setItem(KEY, THEMES.includes(pref) ? pref : "system"); } catch { /* private mode: applies until reload */ }
  applyTheme();
}

const subscribe = (fn) => {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
};

export const useThemePref = () => useSyncExternalStore(subscribe, getPref);
export const useResolvedTheme = () => useSyncExternalStore(subscribe, () => resolveTheme());

/** Mounted once in App: keeps the page in step with the system setting, other tabs and the current route. */
export function useThemeSync(pathname) {
  useEffect(() => { applyTheme(); }, [pathname]);
  useEffect(() => {
    const m = media();
    m.addEventListener("change", applyTheme);
    window.addEventListener("storage", applyTheme);
    return () => { m.removeEventListener("change", applyTheme); window.removeEventListener("storage", applyTheme); };
  }, []);
}
