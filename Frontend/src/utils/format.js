/** All dates and times are shown in India Standard Time, whatever the device clock. */
const TZ = "Asia/Kolkata";
export const fmtIst = (d) =>
  new Date(d).toLocaleDateString("en-IN", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
export const fmtIstTime = (d) =>
  new Date(d).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) + " IST";
