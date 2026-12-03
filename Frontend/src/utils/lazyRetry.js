import { lazy } from "react";

/**
 * React.lazy that survives a new deploy.
 *
 * After every deploy the old hashed JS chunks are gone. Someone who had the
 * app open (or a phone with the PWA installed) still holds the old page, so
 * opening a screen asks for a chunk that no longer exists and the import
 * fails - without this the user is stuck on the error screen.
 *
 * Here a failed import is retried once (covers a flaky network), and if it
 * still fails the page reloads once to pick up the new version. A session
 * flag stops reload loops if the server itself is down.
 */
const FLAG = "cc_chunk_reload";

export const isChunkError = (e) =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk [\w-]+ failed/i
    .test(String(e?.message || e));

export const reloadOnceForNewVersion = () => {
  try {
    if (sessionStorage.getItem(FLAG)) return false;
    sessionStorage.setItem(FLAG, String(Date.now()));
  } catch { /* storage blocked: still try one reload */ }
  window.location.reload();
  return true;
};

export const clearReloadFlag = () => { try { sessionStorage.removeItem(FLAG); } catch { /* ignore */ } };

export default function lazyRetry(factory) {
  return lazy(async () => {
    try {
      const m = await factory();
      clearReloadFlag();
      return m;
    } catch (e1) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        const m = await factory();
        clearReloadFlag();
        return m;
      } catch (e2) {
        if (isChunkError(e2) && reloadOnceForNewVersion()) {
          return new Promise(() => {}); // page is reloading; keep showing the loader
        }
        throw e2;
      }
    }
  });
}
