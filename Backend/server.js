// All server-side dates are India Standard Time (one zone, no DST). Set before
// anything else creates a Date, so logs, local getters and emails agree with IST.
process.env.TZ = process.env.TZ || "Asia/Kolkata";

import dotenv from "dotenv";
dotenv.config();

import app from "./src/app.js";
import connectDB from "./src/config/db.js";
import mongoose from "mongoose";
import { startScheduler, stopScheduler } from "./src/services/timeBanking/confirmationTimeout.js";
import { registerGamificationListeners } from "./src/services/gamification/pointsService.js";
import { runIndexMigrations, grandfatherLegacyUsers } from "./src/config/migrations.js";
import { validateEnv } from "./src/config/env.js";

validateEnv();

const PORT = process.env.PORT || 5000;

// Crash safety, registered before anything else can fail.
//  - A rejected promise nobody awaited (e.g. a background job) is logged and
//    the server keeps serving: that error is contained to the one task.
//  - An uncaught exception means the process may be in an unknown state, so
//    we log it, stop taking new requests, finish the ones in flight and exit;
//    the host (Render) restarts a clean process within seconds.
let server = null;
let shuttingDown = false;
const shutdown = async (signal, code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received - shutting down gracefully...`);
  setTimeout(() => process.exit(code || 1), 10000).unref(); // hard stop if something hangs
  stopScheduler();
  if (server) await new Promise((r) => server.close(r));
  await mongoose.disconnect().catch(() => {});
  process.exit(code);
};
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});
process.on("uncaughtException", (err) => {
  console.error("[uncaughtException]", err);
  shutdown("uncaughtException", 1);
});
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

const start = async () => {
  try {
    await connectDB();
    await runIndexMigrations();
    await grandfatherLegacyUsers();
    registerGamificationListeners();
    startScheduler();
    server = app.listen(PORT, () => {
      console.log(`CarbonClock API running on http://localhost:${PORT}`);
    });
    // No request may hang a connection forever; keep-alive longer than the
    // hosting proxy's (60 s) so it never reuses a socket we just closed.
    server.requestTimeout = 30000;
    server.headersTimeout = 20000;
    server.keepAliveTimeout = 65000;
  } catch (err) {
    console.error("Failed to start server:", err.message);
    process.exit(1);
  }
};

start();
