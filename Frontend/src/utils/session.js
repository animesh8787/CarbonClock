import { discardAllTrips } from "./geo";

/**
 * Everything personal this app keeps on the device, removed in one place on
 * sign-out (and when the server says the session has expired). A shared or
 * family phone must never show the previous person's tips, trips or profile.
 * Kept on purpose: the install id (cc_device - it identifies the phone, not
 * the person), language and food-filter preferences.
 */
const PERSONAL_KEYS = ["stbct_token", "stbct_user", "cc_insights_last"];

export const clearSessionData = () => {
  for (const k of PERSONAL_KEYS) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
  discardAllTrips();
};
