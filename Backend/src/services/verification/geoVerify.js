import { haversineMetres } from "../../utils/units.js";

/**
 * GPS EVIDENCE ANALYSIS - pure functions, no database, fully unit-tested.
 *
 * A "trace" is what the phone's browser records with the Geolocation API
 * while a trip is running: [{ lat, lng, t (ms epoch), acc (metres) }, ...].
 *
 * We never trust a single number the client sends. From the raw points the
 * server recomputes distance, duration and speeds itself, then checks them
 * against what is physically plausible for the claimed mode.
 */

export const MAX_ACCURACY_M = 80; // ignore fixes worse than this (indoor / cell-tower fixes)
export const MAX_POINTS = 3000;
const TELEPORT_KMH = 250; // a jump faster than this between two fixes is a spoof or a glitch

/**
 * Average-speed bands per mode (km/h, door to door, including stops).
 * Deliberately generous: we flag the impossible, not the unusual.
 */
export const MODE_SPEED_BANDS = {
  walk_cycle: { min: 1.5, max: 32 },
  public_transit: { min: 4, max: 75 },
  rail_metro: { min: 8, max: 130 },
  auto_rickshaw: { min: 4, max: 60 },
  two_wheeler: { min: 4, max: 100 },
  petrol_car: { min: 4, max: 130 },
  diesel_car: { min: 4, max: 130 },
  cng_car: { min: 4, max: 120 },
  electric_vehicle: { min: 4, max: 130 },
  shared_ride: { min: 4, max: 130 },
  e_rickshaw: { min: 3, max: 35 },
  electric_two_wheeler: { min: 4, max: 90 },
};

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** Drops malformed / inaccurate / duplicate points and sorts by time. */
export const cleanTrace = (points) => {
  if (!Array.isArray(points)) return [];
  const out = points
    .slice(0, MAX_POINTS)
    .map((p) => ({ lat: Number(p?.lat), lng: Number(p?.lng), t: Number(p?.t), acc: Number(p?.acc ?? 0) }))
    .filter(
      (p) =>
        isNum(p.lat) && isNum(p.lng) && isNum(p.t) &&
        Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 &&
        (!isNum(p.acc) || p.acc <= MAX_ACCURACY_M)
    )
    .sort((a, b) => a.t - b.t);

  const dedup = [];
  for (const p of out) {
    const last = dedup[dedup.length - 1];
    if (last && p.t === last.t) continue;
    dedup.push(p);
  }
  return dedup;
};

/**
 * Recomputes distance/duration/speed from raw points and judges plausibility.
 * verdict: "verified" | "flagged" | "insufficient"
 */
export const analyseTrace = (rawPoints, mode) => {
  const points = cleanTrace(rawPoints);
  const reasons = [];

  if (points.length < 3) {
    return {
      verdict: "insufficient",
      reasons: ["Fewer than 3 usable GPS fixes - keep the app open during the trip"],
      pointCount: points.length,
      distanceMetres: 0,
      durationSec: 0,
      avgKmh: 0,
      maxSegmentKmh: 0,
    };
  }

  let distance = 0;
  let maxSeg = 0;
  let jumps = 0;
  for (let i = 1; i < points.length; i++) {
    const d = haversineMetres(points[i - 1], points[i]);
    const dt = (points[i].t - points[i - 1].t) / 1000;
    if (dt <= 0) continue;
    const kmh = (d / 1000) / (dt / 3600);
    if (kmh > TELEPORT_KMH && d > 500) {
      jumps += 1; // do not add the jump to the distance
      continue;
    }
    // ignore jitter while standing still (both fixes inside each other's error circle)
    if (d < Math.max(points[i].acc || 0, points[i - 1].acc || 0, 8)) continue;
    distance += d;
    if (dt >= 5) maxSeg = Math.max(maxSeg, kmh);
  }

  const durationSec = Math.round((points[points.length - 1].t - points[0].t) / 1000);
  const avgKmh = durationSec > 0 ? (distance / 1000) / (durationSec / 3600) : 0;
  const band = MODE_SPEED_BANDS[mode] || { min: 0, max: 140 };

  let verdict = "verified";
  if (durationSec < 60) {
    verdict = "insufficient";
    reasons.push("Trip recorded for under a minute");
  }
  if (distance < 200) {
    verdict = "insufficient";
    reasons.push("Less than 200 m of movement recorded");
  }
  if (verdict === "verified") {
    if (jumps > 2) {
      verdict = "flagged";
      reasons.push(`${jumps} impossible location jumps (possible GPS spoofing)`);
    }
    if (avgKmh > band.max) {
      verdict = "flagged";
      reasons.push(`Average ${avgKmh.toFixed(0)} km/h is too fast for ${String(mode).replace(/_/g, " ")}`);
    }
    if (avgKmh < band.min) {
      verdict = "flagged";
      reasons.push(`Average ${avgKmh.toFixed(1)} km/h is too slow for ${String(mode).replace(/_/g, " ")}`);
    }
  }
  if (verdict === "verified") {
    reasons.push(`${(distance / 1000).toFixed(2)} km in ${Math.round(durationSec / 60)} min (${avgKmh.toFixed(0)} km/h) - plausible`);
  }

  return {
    verdict,
    reasons,
    pointCount: points.length,
    distanceMetres: Math.round(distance),
    durationSec,
    avgKmh: Number(avgKmh.toFixed(1)),
    maxSegmentKmh: Number(maxSeg.toFixed(1)),
    start: { lat: points[0].lat, lng: points[0].lng, t: points[0].t },
    end: { lat: points.at(-1).lat, lng: points.at(-1).lng, t: points.at(-1).t },
  };
};

/**
 * Are two people standing together? Accuracy-aware: two phones 60 m apart
 * with 30 m accuracy each are plausibly together; 2 km apart is not.
 */
export const colocated = (a, b) => {
  if (!a || !b || ![a.lat, a.lng, b.lat, b.lng].every((v) => isNum(Number(v)))) {
    return { known: false, ok: false, separationMetres: null };
  }
  const sep = haversineMetres(
    { lat: Number(a.lat), lng: Number(a.lng) },
    { lat: Number(b.lat), lng: Number(b.lng) }
  );
  // A phone's claimed accuracy only widens the tolerance up to MAX_ACCURACY_M
  // each (QA 29 Nov: "acc: 1e9" made 350 m count as together).
  const accOf = (p) => Math.min(MAX_ACCURACY_M, Math.max(0, Number(p.acc) || 0));
  const tolerance = Math.max(150, accOf(a) + accOf(b) + 60);
  return { known: true, ok: sep <= tolerance, separationMetres: sep, toleranceMetres: tolerance };
};

/** Validates a single location object coming from a client. */
export const sanitiseLocation = (loc) => {
  if (!loc) return null;
  const lat = Number(loc.lat);
  const lng = Number(loc.lng);
  if (!isNum(lat) || !isNum(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const acc = Number(loc.acc);
  return { lat, lng, acc: isNum(acc) ? Math.round(acc) : null, at: new Date() };
};
