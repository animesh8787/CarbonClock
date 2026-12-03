import EngineState from "../models/EngineState.js";
import { asyncHandler, badRequest, ok } from "../utils/ApiError.js";

const KEY = "linucb";
const MAX_BLOB_CHARS = 8 * 1024 * 1024;

/** GET -> { blob, signature, updatedAt } or null when nothing has been saved yet. */
export const getEngineState = asyncHandler(async (req, res) => {
  const doc = await EngineState.findOne({ key: KEY }).lean();
  ok(res, doc ? { blob: doc.blob, signature: doc.signature, updatedAt: doc.updatedAt } : null);
});

/** PUT { blob, signature } -> upsert. The engine signs; Node only stores. */
export const putEngineState = asyncHandler(async (req, res) => {
  const { blob, signature } = req.body || {};
  if (typeof blob !== "string" || typeof signature !== "string" || !blob || !signature)
    throw badRequest("blob and signature are required");
  if (blob.length > MAX_BLOB_CHARS) throw badRequest("Snapshot too large");
  if (!/^[A-Za-z0-9+/=]+$/.test(blob)) throw badRequest("blob must be base64");
  if (!/^[a-f0-9]{64}$/.test(signature)) throw badRequest("signature must be a SHA-256 hex digest");

  await EngineState.updateOne(
    { key: KEY },
    { $set: { blob, signature, sizeBytes: blob.length } },
    { upsert: true }
  );
  ok(res, { saved: true, sizeBytes: blob.length });
});
