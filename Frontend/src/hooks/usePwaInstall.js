import { useEffect, useState } from "react";

/**
 * "Install app" support for the Progressive Web App.
 *  - Chrome / Edge / Samsung Internet / Android: capture the browser's
 *    beforeinstallprompt event and show our own Install button.
 *  - iOS Safari has no prompt API: we show the "Share -> Add to Home Screen"
 *    instruction instead.
 *  - Already installed (running standalone): nothing is shown.
 */
let deferred = null;
const listeners = new Set();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((fn) => fn());
  });
}

const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);

const isIos = () =>
  typeof navigator !== "undefined" &&
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !/crios|fxios/i.test(navigator.userAgent);

export default function usePwaInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  const installed = isStandalone();
  return {
    installed,
    canPrompt: !installed && Boolean(deferred),
    showIosHint: !installed && !deferred && isIos(),
    install: async () => {
      if (!deferred) return false;
      deferred.prompt();
      const { outcome } = await deferred.userChoice.catch(() => ({ outcome: "dismissed" }));
      deferred = null;
      listeners.forEach((f) => f());
      return outcome === "accepted";
    },
  };
}
