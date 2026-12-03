import crypto from "crypto";

/**
 * Every app install sends a random id it generated for itself (X-Device-Id).
 * We only ever keep a keyed hash of it, so the raw id can't be linked back to
 * a phone outside this server. Used to stop one phone showing AND scanning
 * the same QR, and to spot two accounts run from one phone.
 */
const SECRET = () => process.env.DEVICE_SECRET || process.env.JWT_SECRET || "dev-device-secret";

export const hashDevice = (raw) =>
  crypto.createHmac("sha256", SECRET()).update(String(raw)).digest("hex").slice(0, 32);

export const deviceId = (req, _res, next) => {
  const raw = req.get("X-Device-Id");
  req.deviceHash = raw && /^[A-Za-z0-9-]{16,64}$/.test(raw) ? hashDevice(raw) : null;
  next();
};
