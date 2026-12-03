import mongoose from "mongoose";

/**
 * A shared ride logged OUTSIDE the time bank (Calculator -> Shared ride).
 * The driver opens a session and shows a rotating QR; each rider scans it.
 * Stored in MongoDB (not process memory) so a restart or a sleeping free-tier
 * host cannot lose a ride in the middle of a scan. Expires automatically.
 */
const loc = { lat: Number, lng: Number, acc: Number, at: Date };

const rideSessionSchema = new mongoose.Schema(
  {
    driver: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    shortCode: { type: String, required: true, unique: true },
    distanceMetres: { type: Number, required: true },
    distanceSource: { type: String, enum: ["manual", "gps"], default: "manual" },
    participants: { type: Number, default: 2, min: 2, max: 6 },
    driverLoc: loc,
    riders: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        at: Date,
        separationMetres: Number,
        colocated: Boolean,
      },
    ],
    driverActivity: { type: mongoose.Schema.Types.ObjectId, ref: "CarbonActivity" },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// MongoDB deletes expired rides automatically. (The service ALSO checks
// expiresAt, so behaviour is identical on servers without TTL support, e.g.
// the FerretDB instance the integration tests can run against.)
if (process.env.DISABLE_TTL_INDEXES !== "true") {
  rideSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

export default mongoose.model("RideSession", rideSessionSchema);
