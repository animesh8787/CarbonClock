/**
 * Small shared helpers for trust signals shown in the Time Bank.
 */

/** Is this suspension in force right now? (A timed one ends by itself.) */
export const isSuspended = (u) => Boolean(u?.suspended?.at) && !(u.suspended.until && new Date(u.suspended.until) <= new Date());

/**
 * Reliability = exchanges delivered / (delivered + dropped after accepting).
 * Shown only once there are 3+ to judge by, so one bad day doesn't brand a
 * new member. Never touches credits - it's information for the circle.
 */
export const reliabilityOf = (u) => {
  const done = Number(u?.servicesProvided) || 0;
  const dropped = Number(u?.dropouts) || 0;
  const total = done + dropped;
  if (total < 3) return { pct: null, basis: total, label: "New helper" };
  const pct = Math.round((done / total) * 100);
  return { pct, basis: total, label: `${pct}% reliable` };
};
