import mongoose from "mongoose";
import { withKeyLock } from "../../utils/keyedLock.js";
import { startOfIstDay } from "../../utils/ist.js";
import CarbonActivity from "../../models/CarbonActivity.js";
import { transportCalculators } from "./transport.js";
import {
  electricityFactor,
  foodFactorGramsPerServing,
  consumptionFactor,
  getVersion,
} from "./emissionFactorService.js";
import { kWhToWh, strictNumber } from "../../utils/units.js";
import { badRequest, conflict, notFound } from "../../utils/ApiError.js";
import { eventBus, EVENTS } from "../../events/eventBus.js";
import { TRANSPORT_MODE_KEYS } from "../../config/constants.js";
import { COOKING_FUEL, FOOD, CONSUMPTION } from "../../data/scientificEmissionFactors.js";

const MAX_BACKDATE_DAYS = 7;

/**
 * Plausibility over a whole IST day (manual entries only). One entry can look
 * fine while ten of them are clearly made up - e.g. 300 km of "walking" a day
 * to farm CO2 savings. Limits are generous for real life and stop invented totals.
 */
export const DAILY_KM_LIMIT = {
  walk_cycle: 60, e_rickshaw: 80, auto_rickshaw: 150, two_wheeler: 400, electric_two_wheeler: 200,
  public_transit: 600, rail_metro: 1500, shared_ride: 1200, petrol_car: 1200, diesel_car: 1200,
  cng_car: 1000, electric_vehicle: 800,
};
export const DAILY_FOOD_SERVINGS = 20;
export const LPG_KG_PER_30_DAYS = 60; // ~4 domestic cylinders; a household gets 12 a year
export const DAILY_KWH_LIMIT = 200; // typed units per day (a big house with 3 ACs is ~60)
export const BILLS_PER_25_DAYS = 3; // a home has one or two meters
export const DAILY_ITEMS = 50;
export const PNG_SCM_PER_30_DAYS = 150; // a household uses ~10-30 SCM a month

const assertPlausibleDay = async ({ user, domain, subtype, payload, result, when }) => {
  const dayStart = startOfIstDay(when);
  const dayEnd = new Date(dayStart.getTime() + 86400000);
  const base = { user: user._id, domain, isReversal: false, reversedBy: null };
  if (domain === "transportation") {
    const limit = DAILY_KM_LIMIT[subtype];
    if (!limit) return;
    const rows = await CarbonActivity.find({ ...base, subtype, occurredAt: { $gte: dayStart, $lt: dayEnd } }).select("inputs").lean();
    const km = rows.reduce((s, r) => s + (r.inputs?.distanceMetres || 0), 0) / 1000 + (payload.distanceMetres || 0) / 1000;
    if (km > limit) throw badRequest(`That would make ${Math.round(km)} km by ${subtype.replace(/_/g, " ")} in one day - more than ${limit} km isn't plausible. Check the distance.`);
  } else if (domain === "food") {
    const rows = await CarbonActivity.find({ ...base, occurredAt: { $gte: dayStart, $lt: dayEnd } }).select("inputs").lean();
    const n = rows.reduce((s, r) => s + (Number(r.inputs?.servings) || 1), 0) + (Number(payload.servings) || 1);
    if (n > DAILY_FOOD_SERVINGS) throw badRequest(`More than ${DAILY_FOOD_SERVINGS} servings in one day isn't plausible for one person.`);
  } else if (domain === "electricity" && !payload.periodDays) {
    // typed / estimated daily units (a scanned bill covers its own billing period)
    const rows = await CarbonActivity.find({ ...base, occurredAt: { $gte: dayStart, $lt: dayEnd }, "inputs.periodDays": { $exists: false } }).select("inputs").lean();
    const kwh = rows.reduce((s, r) => s + (Number(r.inputs?.kwh) || 0), 0) + (Number(strictNumber(payload.kwh)) || 0);
    if (kwh > DAILY_KWH_LIMIT) throw badRequest(`That would make ${Math.round(kwh)} kWh in one day - more than ${DAILY_KWH_LIMIT} kWh isn't plausible for a home. Scan your bill for monthly units.`);
  } else if (domain === "electricity" && payload.periodDays) {
    const recent = await CarbonActivity.countDocuments({ ...base, verificationMethod: "bill_ocr", occurredAt: { $gte: new Date(when.getTime() - 25 * 86400000) } });
    if (recent >= BILLS_PER_25_DAYS) throw badRequest(`You've already logged ${recent} electricity bills this month - one per meter is enough.`);
  } else if (domain === "consumption") {
    const rows = await CarbonActivity.find({ ...base, occurredAt: { $gte: dayStart, $lt: dayEnd } }).select("inputs").lean();
    const n = rows.reduce((s, r) => s + (Number(r.inputs?.quantity) || 1), 0) + (Number(strictNumber(payload.quantity)) || 1);
    if (n > DAILY_ITEMS) throw badRequest(`More than ${DAILY_ITEMS} purchased items in one day - log a bulk purchase as one entry with a quantity.`);
  } else if (domain === "cooking_fuel" && subtype === "png") {
    const rows = await CarbonActivity.find({ ...base, subtype, occurredAt: { $gte: new Date(when.getTime() - 30 * 86400000) } }).select("inputs").lean();
    const scm = rows.reduce((s, r) => s + (Number(r.inputs?.scm) || 0), 0) + (Number(strictNumber(payload.scm)) || 0);
    if (scm > PNG_SCM_PER_30_DAYS) throw badRequest(`More than ${PNG_SCM_PER_30_DAYS} SCM of piped gas in 30 days isn't plausible for a home.`);
  } else if (domain === "cooking_fuel" && subtype === "lpg_cylinder") {
    const rows = await CarbonActivity.find({ ...base, subtype, occurredAt: { $gte: new Date(when.getTime() - 30 * 86400000) } }).select("inputs").lean();
    const lpg = rows.reduce((s, r) => s + (Number(r.inputs?.lpgKg) || 0), 0) + (result.extraInputs?.lpgKg || 0);
    if (lpg > LPG_KG_PER_30_DAYS) throw badRequest(`More than ${LPG_KG_PER_30_DAYS} kg of LPG (about 4 domestic cylinders) in 30 days isn't plausible for a home.`);
  }
};
const DUPLICATE_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours

/** Validates occurredAt: no future entries, no ancient backdating. */
const validateOccurredAt = (occurredAt) => {
  const when = occurredAt ? new Date(occurredAt) : new Date();
  if (Number.isNaN(when.getTime())) throw badRequest("Invalid date for occurredAt");
  const now = Date.now();
  if (when.getTime() > now + 60000) throw badRequest("Activity cannot be in the future");
  if (now - when.getTime() > MAX_BACKDATE_DAYS * 86400000)
    throw badRequest(`Activities cannot be backdated more than ${MAX_BACKDATE_DAYS} days`);
  return when;
};

/** Routes a payload to the right domain calculator. Pure - no DB writes. */
export const calculate = ({ domain, subtype, payload = {}, user }) => {
  switch (domain) {
    case "transportation": {
      if (!TRANSPORT_MODE_KEYS.includes(subtype))
        throw badRequest(`Unknown transport mode: ${subtype}`);
      if (!payload.distanceMetres || payload.distanceMetres <= 0)
        throw badRequest("distance is required for transport activities");
      if (payload.distanceMetres > 2_000_000)
        throw badRequest("Distance exceeds plausible daily travel (2000 km)");

      const calc = transportCalculators[subtype];
      return calc({
        mode: subtype,
        distanceMetres: payload.distanceMetres,
        participants: payload.participants,
        qrVerified: payload.qrVerified,
        startTime: payload.startTime,
        endTime: payload.endTime,
        region: payload.region || user?.region,
      });
    }

    case "electricity": {
      const kwh = strictNumber(payload.kwh);
      if (!(kwh > 0)) throw badRequest("Units (kWh) must be a number greater than 0, e.g. 4.5");
      // A bill covers a billing period (typically 30 or 60 days in India)
      const days = payload.periodDays ? Math.round(strictNumber(payload.periodDays)) : 1;
      if (!(days >= 1 && days <= 92)) throw badRequest("Billing period must be between 1 and 92 days");
      if (kwh > 200 * days)
        throw badRequest(days === 1 ? "Daily electricity above 200 kWh is implausible" : `More than 200 kWh a day over ${days} days is implausible for a household`);
      return {
        emissionsGrams: Math.round(kwh * electricityFactor()),
        savedGrams: 0,
        verificationStatus: "unverified",
        extraInputs: { watthours: kWhToWh(kwh) },
      };
    }

    case "food": {
      const servings = payload.servings === undefined || payload.servings === null ? 1 : strictNumber(payload.servings);
      if (!Number.isFinite(servings) || servings < 0.5 || servings > 20) throw badRequest("servings must be between 0.5 and 20");
      if (typeof subtype !== "string" || !Object.hasOwn(FOOD, subtype)) throw badRequest("Unknown food item - pick one from the list");
      return {
        emissionsGrams: Math.round(foodFactorGramsPerServing(subtype) * servings),
        savedGrams: 0,
        verificationStatus: "unverified",
      };
    }

    case "cooking_fuel": {
      // LPG: number of cylinders (and size) used up; PNG: SCM from the gas bill
      if (subtype === "lpg_cylinder") {
        const size = String(payload.cylinderKg || "14.2");
        const kgPerCyl = COOKING_FUEL.cylinders[size];
        if (!Object.hasOwn(COOKING_FUEL.cylinders, size)) throw badRequest("Cylinder size must be 14.2, 5 or 19 kg");
        const cylinders = strictNumber(payload.cylinders);
        if (!(cylinders > 0 && cylinders <= 6)) throw badRequest("Enter between 0 and 6 cylinders (more than 0)");
        const lpgKg = cylinders * kgPerCyl;
        return {
          emissionsGrams: Math.round(lpgKg * COOKING_FUEL.lpg_kg_co2_per_kg * 1000),
          savedGrams: 0,
          verificationStatus: "unverified",
          verificationNote: `${cylinders} x ${size} kg LPG = ${lpgKg.toFixed(1)} kg fuel x ${COOKING_FUEL.lpg_kg_co2_per_kg} kg CO2/kg (IPCC 2006)`,
          extraInputs: { lpgKg },
        };
      }
      if (subtype === "png") {
        const scm = strictNumber(payload.scm);
        if (!(scm > 0 && scm <= PNG_SCM_PER_30_DAYS)) throw badRequest(`Enter the gas used in SCM (up to ${PNG_SCM_PER_30_DAYS}), as printed on your PNG bill`);
        return {
          emissionsGrams: Math.round(scm * COOKING_FUEL.png_kg_co2_per_scm * 1000),
          savedGrams: 0,
          verificationStatus: "unverified",
          verificationNote: `${scm} SCM x ${COOKING_FUEL.png_kg_co2_per_scm} kg CO2/SCM (IPCC 2006 natural gas)`,
        };
      }
      throw badRequest("Cooking fuel must be lpg_cylinder or png");
    }

    case "consumption": {
      const quantity = payload.quantity === undefined || payload.quantity === null ? 1 : strictNumber(payload.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 50) throw badRequest("quantity must be more than 0 and at most 50");
      if (typeof subtype !== "string" || !Object.hasOwn(CONSUMPTION, subtype)) throw badRequest("Unknown item type - pick one from the list");
      return {
        emissionsGrams: Math.round(consumptionFactor(subtype) * quantity),
        // Savings are never taken from the client: a crafted request could
        // otherwise claim any amount and top the CO2-saved leaderboard.
        savedGrams: 0,
        verificationStatus: "unverified",
      };
    }

    default:
      throw badRequest(`Unknown carbon domain: ${domain}`);
  }
};

/**
 * Creates a carbon activity record. Single entry point used by BOTH
 * manual user input and the time-banking linkage registry.
 */
export const createActivity = async ({
  user,
  domain,
  subtype,
  payload = {},
  occurredAt,
  source = "manual",
  sourceTransaction = null,
  session = null,
  precomputed = null,
  clientRef = undefined,
  // Inside a DB transaction the caller must emit AFTER commit, otherwise
  // points could be awarded for a record that is then rolled back.
  deferEvent = false,
}) => {
  const when = validateOccurredAt(occurredAt);

  const result = precomputed || calculate({ domain, subtype, payload, user });
  // Daily plausibility applies to EVERY entry a person logs - typed, GPS,
  // ticket or bill alike (evidence proves an entry, not that 40 of them in a
  // day are plausible).
  if (source === "manual") await assertPlausibleDay({ user, domain, subtype, payload, result, when });

  // Duplicate guard: a linked activity that overlaps an existing manual entry
  if (source === "time_bank_linked") {
    const existing = await CarbonActivity.findOne({
      user: user._id,
      domain,
      isReversal: false,
      occurredAt: {
        $gte: new Date(when.getTime() - DUPLICATE_WINDOW_MS),
        $lte: new Date(when.getTime() + DUPLICATE_WINDOW_MS),
      },
      source: "manual",
    });
    if (existing) {
      result.verificationStatus = "flagged";
      result.verificationNote =
        "Possible duplicate of a manual entry logged within 2 hours - review before counting";
    }
  }

  const doc = {
    user: user._id,
    domain,
    subtype,
    emissionsGrams: result.emissionsGrams,
    savedGrams: result.savedGrams || 0,
    inputs: { ...payload, evidence: undefined, ...(result.extraInputs || {}) },
    emissionFactorVersion: getVersion(),
    distanceSource: payload.distanceSource || (domain === "transportation" ? "manual" : "n/a"),
    source,
    sourceTransaction,
    verificationStatus: result.verificationStatus || "unverified",
    verificationNote: result.verificationNote,
    verificationMethod: result.verificationMethod || payload.verificationMethod || "self_reported",
    evidence: payload.evidence || undefined,
    sourceRide: payload.sourceRide || undefined,
    occurredAt: when,
    ...(clientRef ? { clientRef } : {}),
  };

  let activity;
  try {
    const arr = await CarbonActivity.create(session ? [doc] : [doc], session ? { session } : {});
    activity = arr[0];
  } catch (err) {
    // Unique index on (sourceTransaction, user) - blocks double claiming a shared ride
    if (err.code === 11000 && clientRef && !doc.evidence?.fingerprint && !doc.sourceRide && !sourceTransaction) {
      // Same tap arrived twice at the same moment: hand back the first one
      const first = await CarbonActivity.findOne({ user: user._id, clientRef });
      if (first) { first.$locals.replayed = true; return first; }
    }
    if (err.code === 11000) {
      throw conflict(
        doc.evidence?.fingerprint
          ? `This ${doc.evidence.kind} has already been logged (each bill or ticket can be used once)`
          : doc.sourceRide
          ? "You have already logged this shared ride"
          : "You have already logged a carbon activity for this transaction"
      );
    }
    throw err;
  }

  const event = {
    userId: user._id,
    activityId: activity._id,
    savedGrams: activity.savedGrams,
    verificationStatus: activity.verificationStatus,
    domain,
    source,
  };
  if (deferEvent) activity.$locals.carbonEvent = event;
  else eventBus.emit(EVENTS.CARBON_LOGGED, event);

  return activity;
};

/**
 * Append-only edit: writes a compensating reversal, then a new record.
 * Never mutates history, so points clawback has a full audit trail.
 */
export const reverseActivity = (args) => withKeyLock(`reverse:${args.activityId}`, () => reverseActivityUnlocked(args));

const reverseActivityUnlocked = async ({ user, activityId, reason = "user_edit" }) => {
  if (!mongoose.isValidObjectId(activityId)) throw badRequest("Invalid activity id");
  const original = await CarbonActivity.findOne({ _id: activityId, user: user._id });
  if (!original) throw notFound("Activity not found");
  if (original.isReversal) throw badRequest("Cannot reverse a reversal record");
  if (original.reversedBy) throw badRequest("Activity has already been reversed");
  if (original.source === "time_bank_linked")
    throw badRequest(
      "Linked activities cannot be removed directly - void the parent transaction instead"
    );

  // Claim the original atomically BEFORE writing the compensating record.
  // Two quick taps on "Undo" (or two tabs) used to both pass the check above
  // and write two reversals - the footprint went negative and points were
  // deducted twice. Only the request that wins this update continues.
  const reversalId = new mongoose.Types.ObjectId();
  // An undone bill/ticket is released (its fingerprint is retired), so the
  // user can scan the same bill again after fixing a misread - undo then
  // re-log gains nothing, so this opens no loophole.
  const fp = original.evidence?.fingerprint;
  const claimed = await CarbonActivity.updateOne(
    { _id: original._id, user: user._id, reversedBy: { $in: [null] } },
    { $set: { reversedBy: reversalId, ...(fp ? { "evidence.fingerprint": `${fp}:undone:${reversalId}` } : {}) } }
  );
  if (!claimed.modifiedCount) throw conflict("Activity has already been reversed");

  let reversal;
  try {
    reversal = await CarbonActivity.create({
      _id: reversalId,
      user: user._id,
      domain: original.domain,
      subtype: original.subtype,
      emissionsGrams: -original.emissionsGrams,
      savedGrams: -original.savedGrams,
      inputs: { reason },
      isReversal: true,
      reverses: original._id,
      occurredAt: original.occurredAt,
      source: original.source,
    });
  } catch (err) {
    // undo the claim so the user can try again
    await CarbonActivity.updateOne({ _id: original._id, reversedBy: reversalId }, { $unset: { reversedBy: 1 }, ...(fp ? { $set: { "evidence.fingerprint": fp } } : {}) });
    throw err;
  }

  eventBus.emit(EVENTS.CARBON_REVERSED, {
    userId: user._id,
    activityId: original._id,
    savedGrams: original.savedGrams,
  });

  return reversal;
};
