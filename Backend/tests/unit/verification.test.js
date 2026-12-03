import test from "node:test";
import assert from "node:assert/strict";
import { currentCode, verifyCode, qrPayload, parseQrPayload, randomCode } from "../../src/services/verification/proofCodes.js";
import { analyseTrace, cleanTrace, colocated, sanitiseLocation } from "../../src/services/verification/geoVerify.js";
import { proofLevel, meetsRequirement, billableHours, canSelfReport, savingsWeight, isMirrorSwap } from "../../src/services/verification/trustPolicy.js";

/* ---------------- rotating codes ---------------- */

test("proof code verifies for the same subject + phase, within its window only", () => {
  const t = Date.UTC(2026, 10, 28, 10, 0, 5);
  const { code } = currentCode("txn1", "start", t);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(verifyCode("txn1", "start", code, t), true);
  assert.equal(verifyCode("txn1", "start", code.toLowerCase(), t + 40_000), true); // still inside the window
  assert.equal(verifyCode("txn1", "start", code, t + 5 * 60_000), false); // 5 min later: expired
  assert.equal(verifyCode("txn1", "end", code, t), false); // bound to phase
  assert.equal(verifyCode("txn2", "start", code, t), false); // bound to transaction
  assert.equal(verifyCode("txn1", "start", undefined, t), false);
  assert.equal(verifyCode("txn1", "start", "ABC", t), false);
});

test("the code rotates every 30 seconds", () => {
  const t = Date.UTC(2026, 10, 28, 10, 0, 0);
  const a = currentCode("x", "start", t).code;
  const b = currentCode("x", "start", t + 30_000).code;
  const c = currentCode("x", "start", t + 60_000).code;
  assert.ok(a !== b || b !== c, "codes should change between steps");
});

test("QR payload round-trips and rejects foreign QR codes", () => {
  const q = qrPayload({ kind: "txn", id: "abc", phase: "end", code: "XY23ZQ" });
  assert.deepEqual(parseQrPayload(q), { kind: "txn", id: "abc", phase: "end", code: "XY23ZQ" });
  assert.equal(parseQrPayload("https://example.com"), null);
  assert.equal(parseQrPayload(""), null);
  assert.match(randomCode(8), /^[A-HJ-NP-Z2-9]{8}$/);
});

/* ---------------- GPS analysis ---------------- */

const line = ({ kmh, minutes, acc = 10 }) => {
  const pts = [];
  const steps = (minutes * 60) / 10;
  for (let i = 0; i <= steps; i++) {
    pts.push({ lat: 30.34 + (i * (kmh * 1000) / 360) / 111320, lng: 76.38, t: 1e12 + i * 10_000, acc });
  }
  return pts;
};

test("a 30-minute bus trip at 24 km/h is verified with the right distance", () => {
  const a = analyseTrace(line({ kmh: 24, minutes: 30 }), "public_transit");
  assert.equal(a.verdict, "verified");
  assert.ok(Math.abs(a.distanceMetres - 12000) < 150, `distance ${a.distanceMetres}`);
  assert.ok(Math.abs(a.avgKmh - 24) < 1);
});

test("walking at car speed is flagged; a train at bus speed band is fine", () => {
  assert.equal(analyseTrace(line({ kmh: 70, minutes: 10 }), "walk_cycle").verdict, "flagged");
  assert.equal(analyseTrace(line({ kmh: 70, minutes: 10 }), "rail_metro").verdict, "verified");
});

test("too short / too few points is 'insufficient', not verified", () => {
  assert.equal(analyseTrace(line({ kmh: 5, minutes: 0.5 }), "walk_cycle").verdict, "insufficient");
  assert.equal(analyseTrace([], "walk_cycle").verdict, "insufficient");
  assert.equal(analyseTrace(null, "walk_cycle").verdict, "insufficient");
});

test("teleport jumps are excluded from distance and flag the trip", () => {
  const pts = line({ kmh: 20, minutes: 10 });
  // three jumps of ~50 km in 10 s
  for (const i of [10, 20, 30]) pts[i] = { ...pts[i], lat: pts[i].lat + 0.45 };
  const a = analyseTrace(pts, "public_transit");
  assert.equal(a.verdict, "flagged");
  assert.ok(a.reasons.some((r) => /jumps/.test(r)));
  assert.ok(a.distanceMetres < 10000, "jumps must not inflate distance");
});

test("inaccurate and malformed fixes are dropped", () => {
  const pts = cleanTrace([{ lat: 1, lng: 1, t: 1, acc: 500 }, { lat: "x", lng: 1, t: 2 }, { lat: 1, lng: 1, t: 3, acc: 5 }]);
  assert.equal(pts.length, 1);
});

test("co-location is accuracy-aware", () => {
  const a = { lat: 30.34, lng: 76.38, acc: 10 };
  assert.equal(colocated(a, { ...a, lat: a.lat + 80 / 111320 }).ok, true); // 80 m
  assert.equal(colocated(a, { ...a, lat: a.lat + 2000 / 111320 }).ok, false); // 2 km
  assert.equal(colocated(a, null).known, false);
  assert.equal(sanitiseLocation({ lat: 200, lng: 0 }), null);
});

/* ---------------- trust policy ---------------- */

const at = (min) => new Date(Date.UTC(2026, 10, 28, 10, min));

test("proof levels climb with evidence", () => {
  assert.equal(proofLevel({ category: "home_repair" }), "none");
  const qrOnly = { category: "home_repair", proof: { checkIn: { at: at(0) }, checkOut: { at: at(30) } } };
  assert.equal(proofLevel(qrOnly), "qr");
  assert.equal(meetsRequirement(qrOnly), false); // in-person needs co-location
  const together = { category: "home_repair", proof: { checkIn: { at: at(0), colocated: true }, checkOut: { at: at(30), colocated: true } } };
  assert.equal(proofLevel(together), "qr_colocated");
  assert.equal(meetsRequirement(together), true);
  const ride = { category: "ride_share", proof: { ...together.proof, trace: { verdict: "verified" } } };
  assert.equal(proofLevel(ride), "qr_gps");
  assert.equal(meetsRequirement({ category: "tutoring_remote", proof: qrOnly.proof }), true); // remote: QR is enough
});

test("billable hours = min(agreed, measured + 10 min grace) rounded up to 15 min", () => {
  assert.equal(billableHours({ hours: 2 }), 2); // no scans -> agreed
  assert.equal(billableHours({ hours: 2, proof: { measuredMinutes: 50 } }), 1);
  assert.equal(billableHours({ hours: 2, proof: { measuredMinutes: 52 } }), 1.25);
  assert.equal(billableHours({ hours: 1, proof: { measuredMinutes: 300 } }), 1); // never above agreed
  assert.equal(billableHours({ hours: 1, proof: { measuredMinutes: 0 } }), 0.25);
});

test("self-report unlocks after one verified exchange or 14 days", () => {
  const now = Date.UTC(2026, 10, 28);
  assert.equal(canSelfReport({ createdAt: new Date(now - 86400000), verifiedExchanges: 0 }, now), false);
  assert.equal(canSelfReport({ createdAt: new Date(now - 86400000), verifiedExchanges: 1 }, now), true);
  assert.equal(canSelfReport({ createdAt: new Date(now - 15 * 86400000) }, now), true);
  assert.equal(canSelfReport(null, now), false);
});

test("savings weight and mirror swaps", () => {
  assert.equal(savingsWeight("verified"), 1);
  assert.equal(savingsWeight("unverified"), 0.5);
  assert.equal(savingsWeight("flagged"), 0);
  const txn = { provider: "B", receiver: "A", hours: 2 };
  assert.equal(isMirrorSwap(txn, [{ provider: "A", receiver: "B", hours: 2, completedAt: new Date() }]), true);
  assert.equal(isMirrorSwap(txn, [{ provider: "A", receiver: "B", hours: 5, completedAt: new Date() }]), false);
  assert.equal(isMirrorSwap(txn, []), false);
});
