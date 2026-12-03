import {
  createActivity,
  reverseActivity,
  calculate,
} from "../services/carbonTracking/carbonCalculationEngine.js";
import { getSummary, getActivityHistory, getCircleComparison } from "../services/carbonTracking/dashboardAggregator.js";
import * as rides from "../services/carbonTracking/rideSessionService.js";
import { analyseTrace } from "../services/verification/geoVerify.js";
import { billEvidence, ticketEvidence } from "../services/verification/documentEvidence.js";
import { asyncHandler, ok, created, badRequest, conflict } from "../utils/ApiError.js";
import CarbonActivity from "../models/CarbonActivity.js";
import { withKeyLock } from "../utils/keyedLock.js";
import { kmToMetres, haversineMetres, ROAD_CIRCUITY_FACTOR, strictNumber } from "../utils/units.js";

/**
 * Distance resolution with a three-tier fallback:
 *   explicit km -> haversine from coordinates -> error.
 * The method used is recorded so accuracy stays auditable.
 */
const CLIENT_FIELDS = ["participants", "startTime", "endTime", "kwh", "scm", "cylinders", "cylinderKg", "servings", "quantity"];

const resolveDistance = (payload) => {
  if (payload.distanceKm !== undefined && payload.distanceKm !== null) {
    const km = strictNumber(payload.distanceKm);
    if (!(km > 0)) throw badRequest("Distance must be a number of kilometres greater than 0, e.g. 12 or 4.5");
    return { distanceMetres: kmToMetres(km), distanceSource: "manual" };
  }
  if (payload.from && payload.to) {
    const ok = (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
    if (!ok(payload.from) || !ok(payload.to)) throw badRequest("from/to must be valid coordinates");
    const straight = haversineMetres(payload.from, payload.to);
    return {
      distanceMetres: Math.round(straight * ROAD_CIRCUITY_FACTOR),
      distanceSource: "haversine",
    };
  }
  return { distanceMetres: 0, distanceSource: "n/a" };
};

// One log at a time per person (and per scanned bill/ticket across everyone):
// the "already logged?" checks below and the write that follows can't race,
// even on a database without unique indexes (QA 29 Nov, FerretDB / standalone).
export const logActivity = asyncHandler(async (req, res) => withKeyLock(`log:${req.user._id}`, () => logActivityLocked(req, res)));

const logActivityLocked = async (req, res) => {
  const { domain, subtype, occurredAt, trace, evidence, clientRef: ref, ...rest } = req.body;
  if (!domain || !subtype) throw badRequest("domain and subtype are required");

  // Retry-safe: the same tap (same clientRef) never creates a second record
  const clientRef = typeof ref === "string" && /^[A-Za-z0-9-]{8,64}$/.test(ref) ? ref : undefined;
  if (clientRef) {
    const seen = await CarbonActivity.findOne({ user: req.user._id, clientRef });
    if (seen) return ok(res, seen, "Already logged");
  }

  // Only the fields a person can actually type are read from the request.
  // Everything else (verification flags, sources, regions, savings) is the
  // server's job - a crafted body can't mark itself "verified".
  let payload = Object.fromEntries(CLIENT_FIELDS.filter((k) => rest[k] !== undefined).map((k) => [k, rest[k]]));
  if (payload.participants !== undefined) {
    const n = strictNumber(payload.participants);
    if (!Number.isInteger(n) || n < 2 || n > 6) throw badRequest("A shared ride has 2 to 6 people");
    payload.participants = n;
  }
  for (const k of ["startTime", "endTime"]) {
    if (payload[k] !== undefined && (typeof payload[k] !== "string" || Number.isNaN(Date.parse(payload[k])))) delete payload[k];
  }
  let precomputed = null;

  if (domain === "transportation") {
    if (Array.isArray(trace) && trace.length) {
      // GPS-TRACKED TRIP: the server recomputes distance and speed from the raw
      // fixes - the distance the client displayed is never trusted.
      if (trace.length > 5000) throw badRequest("GPS trip has too many points - record trips under a few hours");
      const analysis = analyseTrace(trace, subtype);
      // A trace must be a trip that just happened: not invented with old or future times
      const endT = analysis.end?.t, startT = analysis.start?.t;
      if (analysis.verdict !== "insufficient" && (!(endT <= Date.now() + 120000) || Date.now() - endT > 24 * 3600000 || endT - startT > 12 * 3600000)) {
        throw badRequest("GPS trip times don't match a trip taken in the last 24 hours - record it again or enter the distance");
      }
      if (analysis.verdict === "insufficient") {
        throw badRequest(`GPS trip too short to verify: ${analysis.reasons.join("; ")}. Enter the distance manually instead.`);
      }
      payload = {
        ...payload,
        distanceMetres: analysis.distanceMetres,
        distanceSource: "gps",
        region: req.user.region,
        gps: {
          pointCount: analysis.pointCount,
          durationSec: analysis.durationSec,
          avgKmh: analysis.avgKmh,
        },
        startTime: new Date(analysis.start.t).toISOString(),
        endTime: new Date(analysis.end.t).toISOString(),
      };
      const result = calculate({ domain, subtype, payload, user: req.user });
      if (subtype === "shared_ride") {
        // a GPS trace proves the trip, not that it was shared - that needs the co-rider's QR scan
        result.verificationStatus = "unverified";
        result.verificationNote = "Trip GPS-verified; use 'Share ride QR' so co-riders can verify the sharing";
      } else {
        result.verificationStatus = analysis.verdict; // verified | flagged
        result.verificationNote = `GPS trace: ${analysis.reasons.join("; ")}`;
      }
      result.verificationMethod = "gps_trace";
      precomputed = result;
    } else {
      const { distanceMetres, distanceSource } = resolveDistance(rest);
      if (distanceMetres > 2_000_000) throw badRequest("Distance exceeds plausible daily travel (2000 km)");
      if (!distanceMetres) throw badRequest("Provide distanceKm, or from/to coordinates");
      payload = { ...payload, distanceMetres, distanceSource, region: req.user.region };
      if (rest.startTime && rest.endTime) payload.verificationMethod = "timestamps";
    }
  }

  /* ---- Scanned documents (on-device OCR, confirmed by the user) ---- */
  if (evidence?.kind === "bill") {
    if (domain !== "electricity") throw badRequest("A bill can only back an electricity entry");
    const b = billEvidence(evidence);
    payload = { ...payload, kwh: b.kwh, periodDays: b.periodDays, evidence: b.evidence };
    const result = calculate({ domain, subtype, payload, user: req.user });
    precomputed = { ...result, verificationStatus: b.verified ? "verified" : "unverified", verificationMethod: "bill_ocr", verificationNote: b.note };
  } else if (evidence?.kind === "ticket") {
    if (domain !== "transportation") throw badRequest("A ticket can only back a transport entry");
    const km = (payload.distanceMetres || 0) / 1000;
    const t = ticketEvidence(evidence, { subtype, km });
    payload = { ...payload, evidence: t.evidence };
    const base = precomputed || calculate({ domain, subtype, payload, user: req.user });
    if (precomputed?.verificationMethod === "gps_trace") {
      // GPS already proves the trip; the ticket proves the MODE - strongest combination
      precomputed = { ...base, verificationNote: `${base.verificationNote} · ${t.note}`, verificationStatus: t.status === "flagged" ? "flagged" : base.verificationStatus };
    } else {
      precomputed = { ...base, verificationStatus: t.status, verificationMethod: "ticket_ocr", verificationNote: t.note };
    }
  } else if (evidence) {
    throw badRequest("Unknown evidence type");
  }

  const save = async () => {
  // Defence in depth: check the fingerprint here too (the unique index still
  // catches the race of two simultaneous submissions on MongoDB).
  if (payload.evidence?.fingerprint) {
    const used = await CarbonActivity.exists({ "evidence.fingerprint": payload.evidence.fingerprint, isReversal: false });
    if (used) throw conflict(`This ${payload.evidence.kind} has already been logged (each bill or ticket can be used once)`);
  }

  const activity = await createActivity({
    user: req.user,
    domain,
    subtype,
    payload,
    occurredAt,
    source: "manual",
    precomputed,
    clientRef,
  });

  if (activity.$locals?.replayed) return ok(res, activity, "Already logged");
  created(res, activity, "Activity logged");
  };
  return payload.evidence?.fingerprint ? withKeyLock(`fp:${payload.evidence.fingerprint}`, save) : save();
};

export const summary = asyncHandler(async (req, res) => {
  ok(res, await getSummary(req.user._id));
});

export const history = asyncHandler(async (req, res) => {
  ok(res, await getActivityHistory(req.user._id, req.query));
});

export const reverse = asyncHandler(async (req, res) => {
  const rev = await reverseActivity({
    user: req.user,
    activityId: req.params.id,
    reason: req.body.reason,
  });
  ok(res, rev, "Activity reversed - a compensating record was written and points adjusted");
});

/* ---- Shared rides outside the time bank: driver shows QR, riders scan ---- */

export const rideStart = asyncHandler(async (req, res) => {
  // Only these fields are read from the request; who the ride belongs to
  // always comes from the signed-in session, never from the body.
  const { distanceKm, trace, participants, location } = req.body || {};
  created(res, await rides.startRide({ distanceKm, trace, participants, location, user: req.user, deviceHash: req.deviceHash }), "Ride open - show the QR to your co-riders");
});

export const rideCode = asyncHandler(async (req, res) => {
  ok(res, await rides.refreshRideCode({ user: req.user, rideId: req.params.id, location: req.body?.location }));
});

export const rideJoin = asyncHandler(async (req, res) => {
  const { rideId, code, qr, location } = req.body || {};
  const result = await rides.joinRide({ rideId, code, qr, location, user: req.user, deviceHash: req.deviceHash });
  created(res, result, result.note);
});

export const rideStatus = asyncHandler(async (req, res) => {
  ok(res, await rides.rideStatus({ user: req.user, rideId: req.params.id }));
});

/** Me vs my friend circle, month by month (emissions or savings). */
export const compare = asyncHandler(async (req, res) => {
  ok(res, await getCircleComparison(req.user._id, {
    metric: req.query.metric, months: req.query.months, groupId: req.query.groupId,
  }));
});
