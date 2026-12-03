import { useEffect, useState } from "react";
import { getRecorder } from "../utils/geo";

/**
 * React view of a shared TripRecorder. Leaving the page does NOT stop the
 * trip - the GPS watch lives for the whole app session (and resumes after a
 * reload), so nothing is lost when the user navigates.
 */
export default function useTripRecorder(key) {
  const rec = getRecorder(key);
  const [snap, setSnap] = useState(rec.snapshot());

  useEffect(() => {
    const r = getRecorder(key);
    setSnap(r.snapshot());
    const unsub = r.subscribe(setSnap);
    const tick = setInterval(() => r.running && setSnap(r.snapshot()), 5000);
    return () => {
      unsub();
      clearInterval(tick);
    };
  }, [key]);

  return {
    ...snap,
    start: () => getRecorder(key).start(),
    stop: () => getRecorder(key).stop(),
    reset: () => getRecorder(key).reset(),
  };
}
