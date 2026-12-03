/**
 * localStorage that never throws. Some browsers block storage outright
 * (strict privacy modes, some in-app browsers) and every access then raises
 * a SecurityError - which would take the whole app down. Reads return null,
 * writes are skipped; the app keeps working for that session.
 */
export const sget = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
export const sset = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage blocked or full */ } };
