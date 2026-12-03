/**
 * India Standard Time helpers. India has one time zone (UTC+05:30) and no
 * daylight saving, so a fixed offset is exact. Every "day", "week" and
 * "month" in CarbonClock (daily caps, weekly challenges, monthly charts) is
 * an IST day/week/month - a log at 00:30 IST counts for the new day even
 * though the server clock (UTC on Render) is still on the previous date.
 */
export const IST_TZ = "Asia/Kolkata";
export const IST_OFFSET_MS = 330 * 60 * 1000;

/** A Date whose UTC fields read as the IST wall clock (internal helper). */
const shift = (date) => new Date(new Date(date).getTime() + IST_OFFSET_MS);

/** Real instant of IST midnight at the start of `date`'s IST day. */
export const startOfIstDay = (date = new Date()) => {
  const s = shift(date);
  return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()) - IST_OFFSET_MS);
};

/** Real instants of Monday 00:00 IST .. next Monday 00:00 IST. */
export const istWeekRange = (date = new Date()) => {
  const s = shift(date);
  const dow = s.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  const mondayUtcFields = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate() - dow + 1);
  const start = new Date(mondayUtcFields - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 7 * 86400000) };
};

/** ISO-8601 week key of the IST date, e.g. "2026-W48". */
export const istWeekKey = (date = new Date()) => {
  const s = shift(date);
  const d = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
};

/** "YYYY-MM" of the IST date. */
export const istMonthKey = (date = new Date()) => {
  const s = shift(date);
  return `${s.getUTCFullYear()}-${String(s.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Human formatting for messages/emails, always in IST. */
export const formatIst = (date, opts = {}) =>
  new Date(date).toLocaleString("en-IN", { timeZone: IST_TZ, dateStyle: "medium", timeStyle: "short", ...opts });
