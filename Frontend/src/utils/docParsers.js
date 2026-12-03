/**
 * Reads the numbers we need out of OCR text from INDIAN electricity bills and
 * bus / metro / suburban-rail tickets. Pure functions (unit-tested) - the OCR
 * itself runs on the phone (utils/ocr.js), so photos never leave the device.
 *
 * OCR is imperfect, so every value found is shown to the user to confirm or
 * correct before saving; the server then fingerprints the bill / ticket so
 * the same document can never be logged twice (by you or anyone else).
 */

const clean = (t) =>
  String(t || "")
    .toUpperCase()
    .replace(/[|]/g, "I")
    .replace(/[“”"']/g, "")
    .replace(/₹/g, "RS ")
    .replace(/[ \t]+/g, " ");

const num = (s) => {
  const n = Number(String(s).replace(/,/g, "").replace(/O/g, "0"));
  return Number.isFinite(n) ? n : null;
};

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };

/** Finds dates written the Indian way: 05/11/2026, 05-11-26, 05.11.2026, 05-NOV-2026, 5 Nov 2026. */
export const findDates = (text) => {
  const t = clean(text);
  const out = [];
  const re1 = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g;
  let m;
  while ((m = re1.exec(t))) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3].length === 2 ? `20${m[3]}` : m[3])];
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 2015 && y <= 2099) out.push({ d, mo, y, at: m.index });
  }
  const re2 = /\b(\d{1,2})[\s-]?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*[\s,-]*(\d{2,4})\b/g;
  while ((m = re2.exec(t))) {
    const y = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
    if (y >= 2015 && y <= 2099) out.push({ d: Number(m[1]), mo: MONTHS[m[2]], y, at: m.index });
  }
  return out
    .sort((a, b) => a.at - b.at)
    .map(({ d, mo, y }) => `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
};

const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

/* ---------------- electricity bills ---------------- */

// DISCOM name in the bill -> state (so the bill also tells us the user's grid region)
export const DISCOMS = [
  [/PSPCL|PUNJAB STATE POWER/, "IN-PB", "PSPCL"],
  [/TPDDL|TATA POWER[- ]?DDL|BSES|BRPL|BYPL|NDMC/, "IN-DL", "Delhi DISCOM"],
  [/MSEDCL|MAHAVITARAN|MAHADISCOM|ADANI ELECTRICITY|BEST UNDERTAKING|TATA POWER.*MUMBAI/, "IN-MH", "Maharashtra DISCOM"],
  [/BESCOM|HESCOM|MESCOM|GESCOM|CESC MYSORE|CHESCOM/, "IN-KA", "Karnataka ESCOM"],
  [/TANGEDCO|TNEB|TNPDCL/, "IN-TN", "TNPDCL"],
  [/KSEB|KERALA STATE ELECTRICITY/, "IN-KL", "KSEB"],
  [/UPPCL|PVVNL|MVVNL|DVVNL|PUVVNL|KESCO/, "IN-UP", "UP DISCOM"],
  [/JVVNL|AVVNL|JDVVNL|JAIPUR VIDYUT|AJMER VIDYUT|JODHPUR VIDYUT/, "IN-RJ", "Rajasthan DISCOM"],
  [/DHBVN|UHBVN|HARYANA VIDYUT/, "IN-HR", "Haryana DISCOM"],
  [/WBSEDCL|CESC LIMITED|CESC LTD/, "IN-WB", "West Bengal DISCOM"],
  [/TSSPDCL|TSNPDCL|TGSPDCL|TGNPDCL/, "IN-TG", "Telangana DISCOM"],
  [/APSPDCL|APEPDCL|APCPDCL/, "IN-AP", "Andhra Pradesh DISCOM"],
  [/UGVCL|DGVCL|MGVCL|PGVCL|TORRENT POWER/, "IN-GJ", "Gujarat DISCOM"],
  [/MPPKVVCL|MPMKVVCL|MPPOKVVCL|M\.?P\.? (PASCHIM|MADHYA|POORV)/, "IN-MP", "MP DISCOM"],
  [/CSPDCL/, "IN-CT", "CSPDCL"],
  [/NBPDCL|SBPDCL/, "IN-BR", "Bihar DISCOM"],
  [/JBVNL/, "IN-JH", "JBVNL"],
  [/TPCODL|TPSODL|TPWODL|TPNODL/, "IN-OR", "Odisha DISCOM"],
  [/HPSEB/, "IN-HP", "HPSEBL"],
  [/UPCL|UTTARAKHAND POWER/, "IN-UT", "UPCL"],
  [/JKPDD|JPDCL|KPDCL/, "IN-JK", "J&K DISCOM"],
  [/APDCL|ASSAM POWER/, "IN-AS", "APDCL"],
  [/GOA ELECTRICITY|ELECTRICITY DEPARTMENT,? GOA/, "IN-GA", "Goa Electricity Dept"],
  [/ELECTRICITY DEPARTMENT,? CHANDIGARH|CPDL/, "IN-CH", "Chandigarh"],
];

export const parseElectricityBill = (rawText) => {
  const t = clean(rawText);
  const found = {};

  // 1. units (kWh) - the labels Indian DISCOMs actually print
  const unitPatterns = [
    /(?:UNITS?[ ]*(?:CONSUMED|BILLED|CONSUMPTION)|BILLED[ ]*UNITS|TOTAL[ ]*UNITS|NET[ ]*UNITS|CONSUMPTION|ENERGY[ ]*CONSUMED)[ ]*(?:\(?[ ]*(?:KWH|UNITS)[ ]*\)?)?[ ]*[:=\-]?[ ]*(\d{1,5}(?:\.\d{1,2})?)/,
    /(\d{1,5}(?:\.\d{1,2})?)[ ]*(?:KWH|UNITS)\b/,
  ];
  for (const re of unitPatterns) {
    const m = t.match(re);
    if (m) { found.units = num(m[1]); found.unitsFrom = "label"; break; }
  }
  // meter readings (present - previous) - cross-check or fill in
  const pres = t.match(/(?:PRESENT|CURRENT|CURR\.?|NEW)\s*(?:METER\s*)?READING\s*[:=\-]?\s*(\d{2,7}(?:\.\d+)?)/);
  const prev = t.match(/(?:PREVIOUS|PREV\.?|PAST|OLD)\s*(?:METER\s*)?READING\s*[:=\-]?\s*(\d{2,7}(?:\.\d+)?)/);
  if (pres && prev) {
    const diff = num(pres[1]) - num(prev[1]);
    if (diff > 0 && diff < 20000) {
      found.readingDiff = Math.round(diff * 100) / 100;
      // meter readings are the most reliable source; they win if the label disagrees badly
      if (!found.units || found.units > found.readingDiff * 3 || found.units < found.readingDiff / 3) {
        found.units = found.readingDiff; found.unitsFrom = "readings";
      }
    }
  }

  // 2. billing period
  const daysM = t.match(/(?:BILL(?:ING)?\s*DAYS|NO\.?\s*OF\s*DAYS|BILLING\s*PERIOD\s*\(?DAYS\)?|DAYS)\s*[:=\-]?\s*(\d{1,3})\b/);
  if (daysM && num(daysM[1]) >= 1 && num(daysM[1]) <= 92) found.days = num(daysM[1]);
  const dates = findDates(t);
  const periodM = t.match(/(?:PERIOD|FROM)[^\n]{0,40}/);
  if (!found.days && dates.length >= 2) {
    // first two dates near "period/from" are the billing window; else the first two
    const near = periodM ? findDates(periodM[0]) : [];
    const [a, b] = near.length >= 2 ? near : dates;
    const d = daysBetween(a, b);
    if (d >= 1 && d <= 92) { found.days = d; found.periodStart = a; found.periodEnd = b; }
  }
  const billDateM = t.match(/(?:BILL\s*DATE|DATE\s*OF\s*BILL|BILL\s*ISSUE\s*DATE|ISSUE\s*DATE)\s*[:=\-]?\s*([0-9A-Z/.\- ]{6,14})/);
  if (billDateM) found.billDate = findDates(billDateM[1])[0];
  if (!found.billDate && dates.length) found.billDate = dates[0];

  // 3. consumer / account number (identifies the bill for duplicate protection)
  const cons = t.match(/(?:CONSUMER|CONS\.?|ACCOUNT|A\/C|CA|K)\s*(?:NO\.?|NUMBER|NUM|ID)\s*[:=\-]?\s*([A-Z0-9/-]{5,20})/);
  if (cons) found.consumerNo = cons[1].replace(/[^A-Z0-9]/g, "");

  // 4. which DISCOM -> state
  for (const [re, state, name] of DISCOMS) {
    if (re.test(t)) { found.discom = name; found.state = state; break; }
  }

  // 5. amount (informational)
  const amt = t.match(/(?:NET\s*AMOUNT|AMOUNT\s*PAYABLE|TOTAL\s*AMOUNT|BILL\s*AMOUNT)\s*(?:DUE)?\s*[:=\-]?\s*(?:RS\.?|INR)?\s*([\d,]{2,9}(?:\.\d{1,2})?)/);
  if (amt) found.amount = num(amt[1]);

  const plausible = found.units > 0 && found.units < 20000;
  const confidence =
    (plausible ? 0.45 : 0) + (found.days ? 0.2 : 0) + (found.consumerNo ? 0.15 : 0) +
    (found.discom ? 0.1 : 0) + (found.readingDiff && Math.abs(found.readingDiff - found.units) < 1 ? 0.1 : 0);

  return { ...found, units: plausible ? found.units : null, confidence: Math.round(confidence * 100) / 100 };
};

/* ---------------- bus / metro / rail tickets ---------------- */

export const TRANSIT_OPERATORS = [
  [/DMRC|DELHI METRO/, "Delhi Metro", "rail_metro"],
  [/NCRTC|RAPIDX|NAMO BHARAT/, "Namo Bharat (RRTS)", "rail_metro"],
  [/BMRCL|NAMMA METRO|BANGALORE METRO|BENGALURU METRO/, "Namma Metro", "rail_metro"],
  [/MMRDA|MUMBAI METRO|MMOCL|MMRCL/, "Mumbai Metro", "rail_metro"],
  [/HMRL|HYDERABAD METRO|L&T METRO/, "Hyderabad Metro", "rail_metro"],
  [/CMRL|CHENNAI METRO/, "Chennai Metro", "rail_metro"],
  [/KMRL|KOCHI METRO/, "Kochi Metro", "rail_metro"],
  [/LMRC|LUCKNOW METRO|UPMRC/, "UP Metro", "rail_metro"],
  [/KOLKATA METRO|METRO RAILWAY,? KOLKATA/, "Kolkata Metro", "rail_metro"],
  [/PUNE METRO|MAHA[- ]?METRO|NAGPUR METRO/, "Maha Metro", "rail_metro"],
  [/NMRC|NOIDA METRO|AQUA LINE/, "Noida Metro", "rail_metro"],
  [/GMRC|AHMEDABAD METRO|GUJARAT METRO/, "Gujarat Metro", "rail_metro"],
  [/UTS|SUBURBAN|INDIAN RAILWAYS|IRCTC|SECOND CLASS|M-?TICKET/, "Indian Railways (UTS)", "rail_metro"],
  [/PRTC|PUNBUS|PUNJAB ROADWAYS|PEPSU/, "Punjab bus (PRTC/PUNBUS)", "public_transit"],
  [/DTC|DELHI TRANSPORT|DIMTS/, "DTC", "public_transit"],
  [/BEST\b/, "BEST", "public_transit"],
  [/BMTC/, "BMTC", "public_transit"],
  [/MTC\b|METROPOLITAN TRANSPORT/, "MTC Chennai", "public_transit"],
  [/KSRTC|HRTC|UPSRTC|RSRTC|MSRTC|TSRTC|TGSRTC|APSRTC|GSRTC|OSRTC|HARYANA ROADWAYS|CTU\b|CHANDIGARH TRANSPORT/, "State transport bus", "public_transit"],
  [/BUS\b|CONDUCTOR|DEPOT/, "Bus", "public_transit"],
];

export const parseTransitTicket = (rawText) => {
  const t = clean(rawText);
  const found = {};
  for (const [re, name, mode] of TRANSIT_OPERATORS) {
    if (re.test(t)) { found.operator = name; found.mode = mode; break; }
  }
  const dates = findDates(t);
  if (dates.length) found.date = dates[0];
  const time = t.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*(AM|PM))?\b/);
  if (time) {
    let h = Number(time[1]);
    if (time[3] === "PM" && h < 12) h += 12;
    if (time[3] === "AM" && h === 12) h = 0;
    found.time = `${String(h).padStart(2, "0")}:${time[2]}`;
  }
  const fare = t.match(/(?:FARE|AMOUNT|TOTAL|RS\.?|INR)\s*[:=\-]?\s*(?:RS\.?\s*)?(\d{1,4}(?:\.\d{1,2})?)/);
  if (fare && num(fare[1]) > 0 && num(fare[1]) < 5000) found.fare = num(fare[1]);
  const tkt = t.match(/(?:TICKET|TKT|TXN|TRANSACTION|BOOKING|SL\.?|SERIAL|QR)\s*(?:NO\.?|NUMBER|ID)\s*[:=\-#]?\s*([A-Z0-9-]{5,24})/);
  if (tkt) found.ticketNo = tkt[1].replace(/[^A-Z0-9]/g, "");
  const route = t.match(/FROM\s*[:\-]?\s*([A-Z .()]{3,40}?)\s+TO\s*[:\-]?\s*([A-Z .()]{3,40})/);
  if (route) { found.from = route[1].trim(); found.to = route[2].split(/\s{2,}|\n/)[0].trim(); }

  const confidence = (found.operator ? 0.4 : 0) + (found.date ? 0.25 : 0) + (found.ticketNo ? 0.2 : 0) + (found.fare ? 0.15 : 0);
  return { ...found, confidence: Math.round(confidence * 100) / 100 };
};
