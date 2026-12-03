import crypto from "crypto";
import { badRequest } from "../../utils/ApiError.js";
import { IST_OFFSET_MS } from "../../utils/ist.js";

/**
 * DOCUMENT EVIDENCE: electricity bills and bus / metro / rail tickets, read by
 * on-device OCR and confirmed by the user. The server never sees the photo;
 * it validates the extracted fields and fingerprints the document so it can
 * be used exactly once across ALL users (a friend can't log your bill, you
 * can't log the same metro ticket every day).
 */
const sha = (...parts) => crypto.createHash("sha256").update(parts.join("|")).digest("hex");
const clean = (v, n = 32) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, n);
const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
const istToday = (now = Date.now()) => new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

export const TICKET_MODES = new Set(["public_transit", "rail_metro"]);
export const MAX_TICKET_KM = { public_transit: 80, rail_metro: 70 }; // one city/suburban ticket

/** Validates a bill and returns { evidence, kwh, periodDays, verified, note }. */
export const billEvidence = (ev) => {
  const units = Number(ev.units);
  if (!(units > 0 && units < 20000)) throw badRequest("Enter the units (kWh) shown on the bill");
  const days = ev.days ? Math.round(Number(ev.days)) : 30;
  if (!(days >= 1 && days <= 92)) throw badRequest("Billing period must be 1-92 days");
  const consumerNo = clean(ev.consumerNo, 20);
  const billDate = isoDate(ev.billDate) || isoDate(ev.periodEnd);
  const imageHash = /^[a-f0-9]{64}$/.test(String(ev.imageHash || "")) ? ev.imageHash : null;
  if (billDate && dayDiff(billDate, istToday()) > 120) throw badRequest("This bill is more than 4 months old");
  if (billDate && dayDiff(billDate, istToday()) < 0) throw badRequest("The bill date is in the future");

  const fingerprint = consumerNo && billDate ? sha("bill", consumerNo, billDate) : imageHash ? sha("img", imageHash) : null;
  if (!fingerprint) throw badRequest("Couldn't identify this bill - make sure the consumer number and bill date are visible");

  // verified = the key fields were READ from the document and not hand-edited
  const verified = Boolean(consumerNo && billDate && !ev.edited);
  return {
    kwh: units,
    periodDays: days,
    verified,
    note: verified
      ? `From ${ev.discom || "electricity"} bill${consumerNo ? ` (consumer …${consumerNo.slice(-4)})` : ""}: ${units} kWh over ${days} days (${(units / days).toFixed(1)} kWh/day)`
      : `From a bill, but key fields were typed or edited - self-reported`,
    evidence: {
      kind: "bill",
      fingerprint,
      fields: { units, days, billDate, consumerTail: consumerNo.slice(-4) || null, discom: ev.discom || null, state: ev.state || null, edited: Boolean(ev.edited) },
    },
  };
};

/** Validates a transit ticket for a bus / metro / rail trip of `km` km. */
export const ticketEvidence = (ev, { subtype, km }) => {
  if (!TICKET_MODES.has(subtype)) throw badRequest("A ticket can only back a bus, metro or rail trip");
  const date = isoDate(ev.date);
  const today = istToday();
  if (date) {
    const age = dayDiff(date, today);
    if (age > 1) throw badRequest(`This ticket is dated ${date}; only today's or yesterday's tickets can be used`);
    if (age < 0) throw badRequest("The ticket date is in the future");
  }
  const ticketNo = clean(ev.ticketNo, 24);
  const operator = String(ev.operator || "").slice(0, 60);
  const imageHash = /^[a-f0-9]{64}$/.test(String(ev.imageHash || "")) ? ev.imageHash : null;
  const fingerprint = ticketNo ? sha("ticket", clean(operator), ticketNo, date || today) : imageHash ? sha("img", imageHash) : null;
  if (!fingerprint) throw badRequest("Couldn't identify this ticket - make sure the ticket number is visible");

  const reasons = [];
  let status = ticketNo && date && operator && !ev.edited ? "verified" : "unverified";
  if (ev.mode && ev.mode !== subtype) { status = "flagged"; reasons.push(`ticket looks like ${ev.mode === "rail_metro" ? "metro/rail" : "bus"} but trip was logged as ${subtype === "rail_metro" ? "metro/rail" : "bus"}`); }
  if (km > MAX_TICKET_KM[subtype]) { status = "flagged"; reasons.push(`${km.toFixed(1)} km is unusually long for one ${subtype === "rail_metro" ? "metro" : "bus"} ticket`); }

  return {
    status,
    note:
      status === "verified"
        ? `Ticket scanned: ${operator}${ev.from && ev.to ? ` ${ev.from} → ${ev.to}` : ""} on ${date}`
        : status === "flagged"
        ? `Ticket attached but ${reasons.join("; ")}`
        : "Ticket attached, but key fields were typed or edited - self-reported",
    evidence: {
      kind: "ticket",
      fingerprint,
      fields: { operator, date, time: ev.time || null, fare: Number(ev.fare) || null, from: ev.from || null, to: ev.to || null, ticketTail: ticketNo.slice(-4) || null, edited: Boolean(ev.edited) },
    },
  };
};
