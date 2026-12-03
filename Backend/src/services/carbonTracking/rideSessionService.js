import RideSession from "../../models/RideSession.js";
import { createActivity } from "./carbonCalculationEngine.js";
import { calcSharedRide } from "./transport.js";
import { currentCode, verifyCode, qrPayload, parseQrPayload, randomCode } from "../verification/proofCodes.js";
import { analyseTrace, colocated, sanitiseLocation } from "../verification/geoVerify.js";
import { kmToMetres, strictNumber } from "../../utils/units.js";
import { rememberDevice, shareADevice } from "../verification/deviceTrust.js";
import { badRequest, notFound, forbidden, conflict } from "../../utils/ApiError.js";

/**
 * SHARED RIDE VERIFICATION (outside the time bank).
 *
 *  1. Driver opens a ride: distance comes from a GPS trace recorded during the
 *     trip (preferred) or is typed in. The driver's location is stamped.
 *  2. The driver's phone shows a QR that rotates every 30 s.
 *  3. Each co-rider scans it with their camera. The server checks the code,
 *     that the rider is not the driver, that they have not already joined,
 *     that seats remain, and that the two phones are within ~150 m.
 *  4. Rider AND driver each get a shared-ride record (emissions split by
 *     the number of people). Verified only if co-location was proven.
 *
 * Sessions live in MongoDB with a TTL, so a restart never loses a ride.
 */

const RIDE_TTL_MS = 30 * 60 * 1000;
export const MAX_SHARED_RIDE_M = 300_000; // 300 km: a long inter-city share, not a cross-country claim
const PHASE = "join";

const codeBundle = (ride) => {
  const { code, refreshAt, stepMs } = currentCode(ride._id, PHASE);
  return {
    rideId: String(ride._id),
    shortCode: ride.shortCode,
    code,
    refreshAt,
    stepMs,
    qr: qrPayload({ kind: "ride", id: String(ride._id), phase: PHASE, code }),
    seatsLeft: Math.max(0, ride.participants - 1 - ride.riders.length),
    riders: ride.riders.length,
    distanceKm: Number((ride.distanceMetres / 1000).toFixed(2)),
    distanceSource: ride.distanceSource,
    expiresAt: ride.expiresAt,
  };
};

export const startRide = async ({ user, distanceKm, trace, participants, location, deviceHash = null }) => {
  let distanceMetres;
  let distanceSource = "manual";
  if (Array.isArray(trace) && trace.length) {
    const a = analyseTrace(trace, "shared_ride");
    if (a.verdict !== "verified") throw badRequest(`GPS trip not usable: ${a.reasons.join("; ")}`);
    distanceMetres = a.distanceMetres;
    distanceSource = "gps";
  } else {
    const km = strictNumber(distanceKm);
    if (!(km > 0)) throw badRequest("Enter the trip distance or track it with GPS");
    distanceMetres = kmToMetres(km);
  }
  if (distanceMetres > MAX_SHARED_RIDE_M) throw badRequest(`A shared ride can be at most ${MAX_SHARED_RIDE_M / 1000} km - log longer journeys as separate legs`);

  // Same rule as a typed shared ride: 2-6 people. A wrong count is refused,
  // not quietly changed, so the driver knows what was recorded.
  const seats = participants === undefined || participants === null || participants === "" ? 2 : strictNumber(participants);
  if (!Number.isInteger(seats) || seats < 2 || seats > 6) throw badRequest("A shared ride has 2 to 6 people (you included)");
  const ride = await RideSession.create({
    driver: user._id,
    shortCode: randomCode(8),
    distanceMetres,
    distanceSource,
    participants: seats,
    driverLoc: sanitiseLocation(location) || undefined,
    expiresAt: new Date(Date.now() + RIDE_TTL_MS),
  });
  await rememberDevice(user._id, deviceHash).catch(() => {});
  return codeBundle(ride);
};

export const refreshRideCode = async ({ user, rideId, location }) => {
  const ride = await RideSession.findById(rideId);
  if (!ride || ride.expiresAt < new Date()) throw notFound("This ride has expired - start a new one");
  if (String(ride.driver) !== String(user._id)) throw forbidden("Only the driver shows the ride QR");
  const loc = sanitiseLocation(location);
  if (loc) {
    ride.driverLoc = loc;
    await ride.save();
  }
  return codeBundle(ride);
};

export const rideStatus = async ({ user, rideId }) => {
  const ride = await RideSession.findById(rideId).populate("riders.user", "firstName lastName");
  if (!ride) throw notFound("Ride not found");
  if (String(ride.driver) !== String(user._id)) throw forbidden("Only the driver can view this ride");
  return {
    ...codeBundle(ride),
    riderList: ride.riders.map((r) => ({
      name: r.user ? `${r.user.firstName} ${r.user.lastName}` : "Rider",
      colocated: r.colocated,
      separationMetres: r.separationMetres,
    })),
  };
};

/** A typed distance (no GPS) is believed up to a typical city ride. */
export const MAX_TYPED_VERIFIED_M = 30_000;

const recordFor = async ({ user, ride, verified, separation, role, people, note }) => {
  // QA 29 Nov: split by the people who actually scanned in (driver + riders so
  // far), never by the seats the driver claimed; a long typed distance needs
  // GPS before it counts as verified.
  const longTyped = ride.distanceSource !== "gps" && ride.distanceMetres > MAX_TYPED_VERIFIED_M;
  verified = verified && !longTyped;
  const calc = calcSharedRide({
    distanceMetres: ride.distanceMetres,
    participants: people,
    qrVerified: verified,
  });
  return createActivity({
    user,
    domain: "transportation",
    subtype: "shared_ride",
    payload: {
      distanceMetres: ride.distanceMetres,
      distanceSource: ride.distanceSource,
      participants: people,
      qrVerified: verified,
      role,
      sourceRide: ride._id,
    },
    source: "manual",
    precomputed: {
      ...calc,
      verificationStatus: verified ? "verified" : "unverified",
      verificationMethod: verified ? "qr_colocated" : "qr",
      verificationNote: verified
        ? `Ride QR scanned in person (${separation} m apart)${ride.distanceSource === "gps" ? ", distance from GPS" : ""} · ${people} people`
        : note || (longTyped
          ? `Ride QR scanned, but ${Math.round(ride.distanceMetres / 1000)} km was typed - record long rides with GPS to verify them`
          : "Ride QR scanned, but location was not shared or phones were far apart - unverified"),
    },
  });
};

export const joinRide = async ({ user, rideId, code, qr, location, deviceHash = null }) => {
  if (qr) {
    const parsed = parseQrPayload(qr);
    if (!parsed || parsed.kind !== "ride") throw badRequest("That is not a CarbonClock ride QR");
    rideId = parsed.id;
    code = parsed.code;
  }
  if (!rideId || !code) throw badRequest("Scan the driver's QR, or enter the ride id and code");

  let ride = await RideSession.findById(rideId).catch(() => null);
  if (!ride) ride = await RideSession.findOne({ shortCode: String(rideId).toUpperCase() });
  if (!ride || ride.expiresAt < new Date()) throw notFound("This ride has expired or does not exist");
  if (String(ride.driver) === String(user._id)) throw badRequest("You cannot verify your own ride");
  if (ride.riders.some((r) => String(r.user) === String(user._id)))
    throw conflict("You have already joined this ride");
  if (ride.riders.length >= ride.participants - 1) throw conflict("This ride is already full");
  if (!verifyCode(ride._id, PHASE, code))
    throw badRequest("Code expired - ask the driver to keep the QR open and scan again");

  const driverLoc = Number.isFinite(ride.driverLoc?.lat) ? ride.driverLoc : null; // nested path is never null in Mongoose
  const where = colocated(driverLoc, sanitiseLocation(location));
  // the same phone (or two accounts ever used on one phone) can't vouch for itself
  await rememberDevice(user._id, deviceHash).catch(() => {});
  const samePhone = await shareADevice(ride.driver, user._id).catch(() => false);
  const verified = where.known && where.ok && !samePhone;
  const note = samePhone ? "Driver and rider accounts have been used on the same phone - logged, unverified" : null;

  // Claim the seat atomically so two riders cannot take the last seat at once
  const claimed = await RideSession.findOneAndUpdate(
    {
      _id: ride._id,
      "riders.user": { $ne: user._id },
      // seats = participants - 1; the ride is full once index (seats - 1) exists
      [`riders.${ride.participants - 2}`]: { $exists: false },
    },
    {
      $push: {
        riders: { user: user._id, at: new Date(), separationMetres: where.separationMetres, colocated: verified },
      },
    },
    { new: true }
  );
  if (!claimed) throw conflict("This ride was just filled or you already joined");

  const people = claimed.riders.length + 1; // the driver + everyone who has scanned in so far
  const activity = await recordFor({ user, ride: claimed, verified, separation: where.separationMetres, role: "rider", people, note });

  // The driver gets their share once, on the first verified (or first) rider
  let driverMissed = false;
  if (!claimed.driverActivity) {
    const driverUser = { _id: claimed.driver };
    try {
      const driverAct = await recordFor({
        user: driverUser,
        ride: claimed,
        verified,
        separation: where.separationMetres,
        role: "driver",
        people,
        note,
      });
      await RideSession.updateOne({ _id: claimed._id, driverActivity: null }, { $set: { driverActivity: driverAct._id } });
    } catch (err) {
      // The rider is already logged, so the join must not fail. 409 = already
      // recorded; anything else (e.g. the driver's daily km cap) is left for the
      // next rider to retry.
      if (err.statusCode !== 409) {
        driverMissed = true;
        console.warn(`[ride] driver share not logged for ${claimed._id}: ${err.message}`);
      }
    }
  }

  return {
    activity,
    verified: verified && activity.verificationStatus === "verified",
    separationMetres: where.separationMetres,
    note: note ? note : activity.verificationStatus !== "verified" && verified ? activity.verificationNote : verified
      ? `Verified - you were ${where.separationMetres} m from the driver. Shared ride logged for ${driverMissed ? "you (the driver's share couldn't be added)" : "both of you"}.`
      : where.known
      ? `Logged, but you were ${where.separationMetres} m from the driver, so it is unverified.`
      : "Logged without location, so it is unverified. Allow location next time to verify.",
  };
};
