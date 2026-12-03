/**
 * Runs async work one-at-a-time per key inside this process.
 *
 * Used for actions where a double tap must not run twice (e.g. undoing a
 * carbon record). The database update that follows is ALSO conditional, so
 * with several API instances on MongoDB the guarantee still holds; this lock
 * adds the same guarantee on stores without atomic conditional updates and
 * saves a round-trip for the losing request.
 */
const tails = new Map();

export const withKeyLock = async (key, fn) => {
  const prev = tails.get(key) || Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  const tail = prev.then(() => mine);
  tails.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
};
