import express from "express";
import { deviceId } from "./middleware/device.js";
import { rejectOperatorInjection } from "./middleware/sanitize.js";
import cors from "cors";
import morgan from "morgan";
import helmet from "helmet";
import compression from "compression";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";

import routes from "./routes/index.js";
import errorHandler from "./middleware/errorHandler.js";
import { CREDITS_PER_HOUR, SERVICE_CATEGORIES, TRANSPORT_MODES } from "./config/constants.js";
import { FOOD, DIETS, CUISINES, STATE_CUISINE, CONSUMPTION_GROUP, foodServingGrams, foodSource, foodDietLevel, CONSUMPTION, GRID_FACTORS, CEA_GRID } from "./data/scientificEmissionFactors.js";
import { requireEngineSecret } from "./middleware/engineAuth.js";
import { dbState } from "./config/db.js";
import {
  IN_PERSON, REMOTE, TRIP, SELF_REPORT_MIN_ACCOUNT_DAYS, GRACE_MINUTES,
  UNVERIFIED_SAVINGS_POINTS_PER_DAY, LEVEL_LABEL,
} from "./services/verification/trustPolicy.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Behind Render/Vercel/any reverse proxy every request arrives from the proxy's
// IP. Without this, the rate limiter would see ONE client for the whole world
// and lock everyone out after 10 login attempts.
app.set("trust proxy", 1);

app.use(
  helmet({
    // Avatars are served from the API origin but shown on the frontend origin.
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);
app.use(compression());

// CLIENT_URL may hold several comma-separated origins (production + preview).
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim().replace(/\/$/, ""))
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, cb) => {
      // no Origin header = curl / server-to-server (the engine callback) -> allow
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      // Not an error: just send no CORS headers and the browser blocks the call.
      return cb(null, false);
    },
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "X-Device-Id"],
  })
);
// The engine's state snapshot is bigger than a normal request body; allow it on
// that one (secret-guarded) path only, and keep everything else at 1 MB.
// The secret is checked BEFORE the large body is read, so nobody can make
// the server parse 9 MB without it.
app.use("/api/v1/engine/state", requireEngineSecret, express.json({ limit: "9mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(rejectOperatorInjection);
app.use(deviceId);
app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

// Uploaded avatar images
app.use("/uploads", express.static(path.join(__dirname, "../uploads"), {
  setHeaders: (res) => { res.set("X-Content-Type-Options", "nosniff"); res.set("Content-Security-Policy", "default-src 'none'"); },
}));

// While the database is reconnecting, answer at once with a clear 503
// instead of letting each request wait 10 s for a buffered query to time out.
app.use("/api/v1", (req, res, next) => {
  if (!dbState.everConnected || req.path === "/health" || req.path === "/config" || mongoose.connection.readyState === 1) return next();
  res.set("Retry-After", "5").status(503).json({ success: false, message: "CarbonClock is reconnecting to its database - please try again in a few seconds." });
});

// Health check
app.get("/api/v1/health", (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp || process.env.NODE_ENV !== "production" ? 200 : 503).json({
    success: dbUp,
    message: dbUp ? "CarbonClock API is running" : "CarbonClock API is up but the database is not connected",
    db: dbUp ? "connected" : "disconnected",
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// Public config so the frontend never hardcodes business constants
app.get("/api/v1/config", (req, res) => {
  res.json({
    success: true,
    data: {
      creditsPerHour: CREDITS_PER_HOUR,
      serviceCategories: SERVICE_CATEGORIES,
      transportModes: TRANSPORT_MODES,
      // Food and consumption option lists are served from the SAME source of
      // truth the calculator uses, so the dropdowns can never drift out of
      // sync with the factors that actually get applied.
      foodOptions: Object.entries(FOOD)
        .filter(([, v]) => !v.legacy)
        .map(([key, v]) => ({
          key,
          label: v.label,
          group: v.group,
          servingGrams: v.servingGrams ?? null,
          gramsPerServing: foodServingGrams(v),
          source: foodSource(v),
          note: v.note || null,
          diet: v.diet,
          dietLevel: foodDietLevel(v),
          jain: !!v.jain,
          isDish: !!v.recipe,
          regions: v.regions,
        })),
      diets: DIETS,
      cuisines: CUISINES,
      stateCuisine: STATE_CUISINE,
      consumptionOptions: Object.entries(CONSUMPTION).map(([key, v]) => ({
        key, label: v.label, grams: v.grams, source: v.source, group: CONSUMPTION_GROUP[key] || "Everyday",
      })),
      gridRegions: Object.keys(GRID_FACTORS).map((key) => ({
        key, gramsPerKwh: GRID_FACTORS[key].gramsPerKwh, name: GRID_FACTORS[key].name,
        region: GRID_FACTORS[key].region, regionName: GRID_FACTORS[key].regionName,
      })),
      grid: CEA_GRID,
      // Verification rules, so the UI explains exactly what proof each service needs
      verification: {
        inPerson: [...IN_PERSON],
        remote: [...REMOTE],
        trip: [...TRIP],
        selfReportMinAccountDays: SELF_REPORT_MIN_ACCOUNT_DAYS,
        graceMinutes: GRACE_MINUTES,
        unverifiedSavingsPointsPerDay: UNVERIFIED_SAVINGS_POINTS_PER_DAY,
        levels: LEVEL_LABEL,
      },
    },
  });
});

app.use("/api/v1", routes);

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.originalUrl}` });
});

app.use(errorHandler);

export default app;
