import mongoose from "mongoose";

// Set to true once we confirm the deployment supports multi-document transactions.
export let supportsTransactions = false;
// Set once the first connection succeeds: after that, "not connected" means
// "reconnecting" (and requests get a quick 503 instead of hanging).
export const dbState = { everConnected: false };

const connectDB = async () => {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URI is not set in .env");

  // Atlas can be briefly unreachable during a deploy or a free-tier wake-up:
  // try a few times with back-off instead of failing the whole start.
  const opts = { serverSelectionTimeoutMS: 10000, maxPoolSize: 20 };
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(uri, opts);
      break;
    } catch (err) {
      if (attempt >= 5) throw err;
      console.warn(`[db] connect attempt ${attempt} failed (${err.message}) - retrying in ${attempt * 3}s`);
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
  console.log("MongoDB connected");
  dbState.everConnected = true;
  // The driver reconnects by itself; these just make it visible in the logs.
  mongoose.connection.on("disconnected", () => console.warn("[db] disconnected - the driver is reconnecting"));
  mongoose.connection.on("reconnected", () => console.log("[db] reconnected"));
  mongoose.connection.on("error", (e) => console.error("[db] error:", e.message));

  // Detect replica set support. Atlas => yes. Standalone local mongod => no.
  try {
    const admin = mongoose.connection.db.admin();
    const info = await admin.command({ hello: 1 });
    supportsTransactions = Boolean(info.setName || info.msg === "isdbgrid");
  } catch {
    supportsTransactions = false;
  }

  console.log(
    supportsTransactions
      ? "Replica set detected - atomic transactions enabled"
      : "Standalone MongoDB - running in compensating-write mode (use Atlas for full atomicity)"
  );
};

/**
 * Runs `fn(session)` inside a transaction when supported, otherwise runs it
 * with session = null. Callers must be written so they still behave correctly
 * without a session (we order writes so the risky one happens first).
 */
export const withTransaction = async (fn) => {
  if (!supportsTransactions) {
    return fn(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

export default connectDB;
