import crypto from "crypto";

/**
 * ROTATING PROOF CODES (TOTP-style, stateless).
 *
 * The person who is being "proven present with" shows a QR code on their
 * phone; the other person scans it with their camera. The QR encodes a short
 * code that is an HMAC of (subject id, phase, 30-second time step) under a
 * server-only secret, so:
 *
 *   - it cannot be forged without the server secret,
 *   - it is bound to ONE transaction / ride and ONE phase (start or end),
 *   - it changes every 30 s, so a screenshot sent in advance (or a code
 *     shared in a group chat yesterday) is useless,
 *   - nothing has to be stored to check it - which also means it survives
 *     a server restart or a free-tier host going to sleep.
 *
 * The same six characters are printed under the QR so a user whose camera
 * is broken can type them (exactly like a bank OTP).
 */

const STEP_MS = 30_000;
const ACCEPT_PAST_STEPS = 2; // ~60-90 s of validity: enough to scan, too short to relay
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

const secret = () =>
  process.env.PROOF_SECRET || process.env.JWT_SECRET || "dev-only-proof-secret";

const codeFor = (subjectId, phase, step) => {
  const mac = crypto
    .createHmac("sha256", secret())
    .update(`${subjectId}|${phase}|${step}`)
    .digest();
  let out = "";
  for (let i = 0; i < 6; i++) out += ALPHABET[mac[i] % ALPHABET.length];
  return out;
};

export const stepAt = (now = Date.now()) => Math.floor(now / STEP_MS);

/** The code to display right now, plus when the display should refresh. */
export const currentCode = (subjectId, phase, now = Date.now()) => {
  const step = stepAt(now);
  return {
    code: codeFor(String(subjectId), phase, step),
    refreshAt: new Date((step + 1) * STEP_MS).toISOString(),
    stepMs: STEP_MS,
  };
};

/** Constant-time check against the current and the last few steps. */
export const verifyCode = (subjectId, phase, code, now = Date.now()) => {
  if (typeof code !== "string") return false;
  const given = Buffer.from(code.trim().toUpperCase());
  if (given.length !== 6) return false;
  const step = stepAt(now);
  let ok = false;
  for (let i = 0; i <= ACCEPT_PAST_STEPS; i++) {
    const expected = Buffer.from(codeFor(String(subjectId), phase, step - i));
    if (crypto.timingSafeEqual(expected, given)) ok = true; // no early exit
  }
  return ok;
};

/** What the QR image encodes. Human-readable on purpose (easy to debug/defend). */
export const qrPayload = ({ kind, id, phase, code }) => `CCPROOF:1:${kind}:${id}:${phase}:${code}`;

export const parseQrPayload = (text) => {
  const parts = String(text || "").trim().split(":");
  if (parts.length !== 6 || parts[0] !== "CCPROOF" || parts[1] !== "1") return null;
  const [, , kind, id, phase, code] = parts;
  return { kind, id, phase, code };
};

/** Cryptographically random short id (replaces Math.random for ride codes). */
export const randomCode = (len = 6) => {
  const bytes = crypto.randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
};
