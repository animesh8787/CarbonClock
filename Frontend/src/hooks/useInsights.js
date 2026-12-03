import { useCallback, useEffect, useRef, useState } from "react";
import { insightsApi } from "../api";
import { onDataChanged } from "../utils/appEvents";

/**
 * One source of truth for AI suggestions, shared by the Calculator and the
 * AI Insights page (previously each had its own copy of this logic).
 *
 *  - loads on open, and again whenever data changes anywhere in the app
 *    (a log, an undo, a scanned ride/exchange) or the app comes back into focus;
 *  - while the answer is a fallback (cached / rule tips / phone copy) it keeps
 *    trying the live engine quietly - 10 s, 10 s, 10 s, then every 30 s - and
 *    the counter resets as soon as a live answer arrives, so a later outage is
 *    handled the same way;
 *  - the server itself tries the engine first on every request, so a manual
 *    refresh always reaches the engine if it is up.
 */
export default function useInsights() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const alive = useRef(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await insightsApi.get(); // never throws for engine trouble: falls back
      if (!alive.current) return;
      setData(res);
      if (res?.source === "linucb_engine") setAttempt(0);
    } catch {
      if (alive.current) setData((d) => d || { source: "error", insights: [] });
    } finally {
      if (alive.current && !silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    const off = onDataChanged(() => load(true));
    const onVis = () => document.visibilityState === "visible" && load(true);
    document.addEventListener("visibilitychange", onVis);
    return () => { alive.current = false; off?.(); document.removeEventListener("visibilitychange", onVis); };
  }, [load]);

  const isFallback = Boolean(data) && data.source !== "linucb_engine";
  useEffect(() => {
    if (!isFallback) return undefined;
    const id = setTimeout(() => { setAttempt((n) => n + 1); load(true); }, attempt < 3 ? 10000 : 30000);
    return () => clearTimeout(id);
  }, [isFallback, attempt, load]);

  return { data, loading, reload: load, isFallback, attempts: attempt };
}
