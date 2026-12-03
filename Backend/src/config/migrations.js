import mongoose from "mongoose";

/**
 * Mongoose only CREATES indexes automatically - it never MODIFIES an existing
 * one. So changing a partialFilterExpression in the schema has no effect on a
 * database where the old index already exists; Mongo keeps the old definition
 * silently.
 *
 * The original (sourceTransaction, user) unique index used
 * {$exists: true} as its partial filter. Because a field set to null still
 * satisfies $exists, every MANUAL carbon activity (sourceTransaction: null)
 * entered that index keyed on (null, userId) - so the second activity a user
 * logged collided with the first and failed with "You have already logged a
 * carbon activity for this transaction".
 *
 * This migration drops that index if the old definition is present, letting
 * Mongoose rebuild it from the corrected schema ({$type: "objectId"}).
 * It is safe to run on every boot and on a fresh database.
 */
export const runIndexMigrations = async () => {
  try {
    const collection = mongoose.connection.db.collection("carbonactivities");
    const indexes = await collection.indexes();

    for (const idx of indexes) {
      const isTargetIndex =
        idx.key &&
        idx.key.sourceTransaction === 1 &&
        idx.key.user === 1 &&
        idx.unique;

      if (!isTargetIndex) continue;

      const filter = idx.partialFilterExpression || {};
      const usesExists =
        filter.sourceTransaction && "$exists" in filter.sourceTransaction;

      if (usesExists) {
        await collection.dropIndex(idx.name);
        console.log(
          `[migration] Dropped outdated index "${idx.name}" on carbonactivities ` +
          `(used $exists, which incorrectly captured manual activities). ` +
          `Mongoose will rebuild it with the corrected $type filter.`
        );
      }
    }
  } catch (err) {
    // A missing collection on a brand-new database is expected and harmless.
    if (err.codeName === "NamespaceNotFound" || /ns does not exist/i.test(err.message || "")) {
      return;
    }
    console.warn("[migration] Index migration check failed (non-fatal):", err.message);
  }
};

/**
 * Accounts created BEFORE email verification existed have no `isVerified`
 * field at all. Mongoose reads a missing field as the schema default (false),
 * so login would reject them with EMAIL_NOT_VERIFIED even though they are
 * long-standing, working accounts. Mark them verified once; accounts created
 * since have the field explicitly set (true/false) and are left untouched.
 * Safe to run on every boot (a no-op once nothing matches).
 */
export const grandfatherLegacyUsers = async () => {
  try {
    const res = await mongoose.connection.db
      .collection("users")
      .updateMany({ isVerified: { $exists: false } }, { $set: { isVerified: true } });
    if (res.modifiedCount) {
      console.log(`[migration] Marked ${res.modifiedCount} pre-verification account(s) as verified`);
    }
  } catch (err) {
    console.warn("[migration] Legacy-user check failed (non-fatal):", err.message);
  }
};
