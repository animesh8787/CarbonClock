/**
 * Real device location via the browser Geolocation API (works in every
 * modern mobile and desktop browser over HTTPS). Two tools:
 *
 *   captureLocation()   one fix - used to stamp a QR scan with "where"
 *   TripRecorder        continuous fixes for a whole trip - the trace the
 *                       server re-analyses (distance, duration, speed) to
 *                       verify a transport claim
 *
 * The recorder persists its points in localStorage so switching pages,
 * locking the phone briefly or an accidental refresh never loses a trip.
 */

const hasGeo = () => typeof navigator !== "undefined" && "geolocation" in navigator;

const friendly = (err) => {
  if (!err) return "Could not get your location";
  if (err.code === 1) return "Location permission was denied - allow it in your browser settings to verify trips";
  if (err.code === 2) return "Your location is unavailable right now - try near a window or outdoors";
  if (err.code === 3) return "Getting your location took too long - try again";
  return err.message || "Could not get your location";
};

export const captureLocation = ({ timeout = 12000 } = {}) =>
  new Promise((resolve, reject) => {
    if (!hasGeo()) {
      reject(new Error("This browser does not support location"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy || 0),
        }),
      (err) => reject(new Error(friendly(err))),
      { enableHighAccuracy: true, timeout, maximumAge: 15000 }
    );
  });

/** Same as captureLocation but never throws - returns null when unavailable. */
export const tryLocation = async (opts) => {
  try {
    return await captureLocation(opts);
  } catch {
    return null;
  }
};

export const haversineKm = (a, b) => {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat));
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Client-side preview of what the server will compute (the server re-does it). */
export const summariseTrace = (points) => {
  let km = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversineKm(points[i - 1], points[i]);
    const dt = (points[i].t - points[i - 1].t) / 3600000;
    if (dt > 0 && d / dt > 250 && d > 0.5) continue; // same teleport rule as the server
    if (d * 1000 < Math.max(points[i].acc || 0, points[i - 1].acc || 0, 8)) continue;
    km += d;
  }
  const minutes = points.length > 1 ? (points.at(-1).t - points[0].t) / 60000 : 0;
  return {
    km,
    minutes,
    kmh: minutes > 0 ? km / (minutes / 60) : 0,
    count: points.length,
    lastAccuracy: points.at(-1)?.acc ?? null,
  };
};

const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  },
  set(key, v) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* private mode / full - recording still works in memory */
    }
  },
  del(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

const MIN_INTERVAL_MS = 4000;
const MAX_POINTS = 3000;

/**
 * Continuous trip recorder. One instance per storage key (e.g. "calc" or a
 * transaction id). Survives page changes: on construction it resumes any
 * recording that was running under the same key.
 */
export class TripRecorder {
  constructor(key, onChange) {
    this.id = key;
    this.key = `cc_trip_${key}`;
    this.listeners = new Set();
    this.onChange = (snap) => {
      onChange?.(snap);
      this.listeners.forEach((fn) => fn(snap));
      notifyGlobal();
    };
    const saved = store.get(this.key);
    this.points = saved?.points || [];
    this.running = Boolean(saved?.running);
    this.error = null;
    this.watchId = null;
    if (this.running) this._watch();
  }

  _persist() {
    store.set(this.key, { running: this.running, points: this.points });
    this.onChange(this.snapshot());
  }

  _watch() {
    if (!hasGeo()) {
      this.error = "This browser does not support location";
      this.running = false;
      this._persist();
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const p = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          t: pos.timestamp || Date.now(),
          acc: Math.round(pos.coords.accuracy || 0),
        };
        const last = this.points.at(-1);
        if (last && p.t - last.t < MIN_INTERVAL_MS) return;
        if (this.points.length >= MAX_POINTS) return;
        this.points.push(p);
        this.error = null;
        this._persist();
      },
      (err) => {
        this.error = friendly(err);
        // permission refused: no fix will ever arrive, so end the recording
        if (err.code === 1) this.stop();
        else this.onChange(this.snapshot());
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }
    );
  }

  start() {
    this.points = [];
    this.running = true;
    this.error = null;
    this._watch();
    this._persist();
  }

  stop() {
    if (this.watchId !== null && hasGeo()) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null;
    this.running = false;
    this._persist();
    return this.points.slice();
  }

  reset() {
    this.stop();
    this.points = [];
    store.del(this.key);
    this.onChange(this.snapshot());
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  snapshot() {
    return { running: this.running, error: this.error, points: this.points, ...summariseTrace(this.points) };
  }
}

/* ---- One recorder per key for the whole app session ----
 * The GPS watch keeps running while the user moves between pages, so a trip
 * started on the Calculator keeps recording on the Dashboard. */
const recorders = new Map();
const globalListeners = new Set();
function notifyGlobal() {
  globalListeners.forEach((fn) => fn(activeTrips()));
}

export const getRecorder = (key) => {
  if (!recorders.has(key)) recorders.set(key, new TripRecorder(key));
  return recorders.get(key);
};

export const activeTrips = () => [...recorders.values()].filter((r) => r.running).map((r) => r.id);

export const onActiveTripsChange = (fn) => {
  globalListeners.add(fn);
  return () => globalListeners.delete(fn);
};

/** Resume any trip left running before a reload. */
export const resumeSavedTrips = () => {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("cc_trip_") && store.get(k)?.running) getRecorder(k.slice(8));
    }
  } catch {
    /* storage unavailable */
  }
};

/** Sign-out: stop GPS and forget every unsent trip, so the next person on this phone starts clean. */
export const discardAllTrips = () => {
  for (const r of recorders.values()) { try { r.reset(); } catch { /* ignore */ } }
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith("cc_trip_")) keys.push(k); }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked */ }
};
