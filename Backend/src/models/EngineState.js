import mongoose from "mongoose";

/**
 * Snapshot of the recommendation engine's LEARNED state (LinUCB model, user
 * contexts). Written and read only by the engine, through the secret-guarded
 * /engine/state endpoints. `signature` is an HMAC the engine verifies before
 * trusting the blob, so a database-only attacker cannot forge a snapshot.
 */
const engineStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: "linucb" },
    blob: { type: String, required: true }, // base64
    signature: { type: String, required: true },
    sizeBytes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model("EngineState", engineStateSchema);
