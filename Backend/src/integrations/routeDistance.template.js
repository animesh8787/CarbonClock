/**
 * TEMPLATE - NOT CONNECTED. Integrate from your side (needs your key/account).
 *
 * Purpose (design board: "Distance API, with a fallback to another API"):
 * road distance between two places the user types ("Thapar Institute" ->
 * "Patiala bus stand"). Today the app needs no maps API at all: distance comes
 * from the phone's GPS trip (recomputed on the server), the km typed, or
 * straight-line distance between coordinates x a road factor.
 *
 * Fallback order below: Google Distance Matrix -> Mapbox Directions -> OSRM
 * (self-hosted) -> null (the app then uses the existing haversine path).
 *
 * To enable:
 *  1. Set one or more of GOOGLE_MAPS_API_KEY, MAPBOX_TOKEN, OSRM_URL.
 *  2. Rename to routeDistance.js and call roadDistanceMetres(from, to) inside
 *     resolveDistance() in controllers/carbon.controller.js BEFORE the
 *     haversine fallback. Keep the existing 2,000 km and daily caps.
 *  3. Geocoding of typed addresses needs GOOGLE_MAPS_API_KEY or a Nominatim
 *     server (public Nominatim allows 1 request/second - not for production).
 */
const get = async (url, opts = {}) => {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

const providers = [
  async (a, b) => {
    if (!process.env.GOOGLE_MAPS_API_KEY) return null;
    const d = await get(`https://maps.googleapis.com/maps/api/distancematrix/json?origins=${a.lat},${a.lng}&destinations=${b.lat},${b.lng}&key=${process.env.GOOGLE_MAPS_API_KEY}`);
    return d?.rows?.[0]?.elements?.[0]?.distance?.value ?? null;
  },
  async (a, b) => {
    if (!process.env.MAPBOX_TOKEN) return null;
    const d = await get(`https://api.mapbox.com/directions/v5/mapbox/driving/${a.lng},${a.lat};${b.lng},${b.lat}?access_token=${process.env.MAPBOX_TOKEN}&overview=false`);
    return d?.routes?.[0]?.distance ?? null;
  },
  async (a, b) => {
    if (!process.env.OSRM_URL) return null;
    const d = await get(`${process.env.OSRM_URL.replace(/\/$/, "")}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`);
    return d?.routes?.[0]?.distance ?? null;
  },
];

/** Road distance in metres, or null so the caller falls back to haversine. */
export const roadDistanceMetres = async (from, to) => {
  for (const p of providers) {
    try { const m = await p(from, to); if (Number.isFinite(m) && m > 0) return Math.round(m); } catch { /* try the next one */ }
  }
  return null;
};
