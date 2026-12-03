import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { carbonApi, insightsApi } from "../api";
import { useAuth } from "../context/AuthContext";
import AppShell from "./AppShell";
import { tryLocation } from "../utils/geo";
import TripPanel from "./TripPanel";
import QrCode from "./QrCode";
import QrScanner from "./QrScanner";
import MeasureExplainer from "./MeasureExplainer";
import useInsights from "../hooks/useInsights";
import FoodPicker from "./FoodPicker";
import ApplianceEstimator from "./ApplianceEstimator";
import DocScanner from "./DocScanner";
import { REGIONS } from "../utils/regions";
import { onDataChanged } from "../utils/appEvents";
import { fmtIst, fmtIstTime } from "../utils/format";
import { spotlightMove } from "../utils/spotlight";
import { useT } from "../i18n/LanguageContext";
import QuickLog, { labelOf } from "./QuickLog";

// Client-side preview factors (grams CO2e per passenger-km) — mirror
// Backend/src/data/scientificEmissionFactors.js for an instant readout.
// The authoritative figure is always computed server-side on submit.
const PREVIEW_FACTORS = {
  petrol_car: 170, diesel_car: 168, cng_car: 134, two_wheeler: 51,
  auto_rickshaw: 64, public_transit: 96, rail_metro: 35.46,
  shared_ride: 170, electric_vehicle: 101, walk_cycle: 0, // EV = 150 Wh/km x 675 g/kWh
  e_rickshaw: 16, electric_two_wheeler: 20, // 70 Wh/km ÷ 3 riders, 30 Wh/km, x 675 g/kWh
};
const PREVIEW_GRID_FACTOR = 675; // CEA v22.0 all-India WAEF, FY 2025-26 - matches backend CEA_GRID (config.grid overrides)
// grams CO2e PER SERVING = (kg CO2e per kg product, Poore & Nemecek 2018)
// x (reference serving mass in grams). These MUST match
// Backend/src/data/scientificEmissionFactors.js FOOD exactly, or the live
// preview shows one number and the saved record shows another.
//   red_meat  60 kg/kg x 200 g = 12000    dairy   21 x 100 =  2100
//   poultry    6 kg/kg x 200 g =  1200    fish     5 x 200 =  1000
//   vegetarian 2 kg/kg x 350 g =   700    vegan    1 x 350 =   350
// Mirrors CONSUMPTION in scientificEmissionFactors.js (indicative LCA midpoints).

const TICKETABLE = new Set(["public_transit", "rail_metro"]);
// IPCC 2006: LPG 2.985 kg CO2/kg; natural gas 2.02 kg CO2/SCM (matches backend COOKING_FUEL)
const LPG_PNG = { lpgPerKg: 2985, pngPerScm: 2020 };

const DOMAIN_TAB = { transportation: "calc.transport", electricity: "calc.electricity", cooking_fuel: "calc.cooking", food: "calc.food", consumption: "calc.consumption" };
const DOMAINS = [
  { key: "transportation", label: "Transport" },
  { key: "electricity", label: "Electricity" },
  { key: "cooking_fuel", label: "Cooking gas" },
  { key: "food", label: "Food" },
  { key: "consumption", label: "Consumption" },
];

const CITATIONS = {
  petrol_car: "DEFRA 2024 (UK Govt GHG Conversion Factors)", diesel_car: "DEFRA 2024",
  cng_car: "Derived: IPCC 2006 CNG factor ÷ India fuel economy",
  cooking_fuel: "IPCC 2006 (LPG 2.985 kg CO₂/kg · PNG 2.02 kg/SCM)",
  two_wheeler: "Derived: IPCC 2006 petrol factor ÷ India fuel economy",
  auto_rickshaw: "Derived: IPCC 2006 CNG factor ÷ India fuel economy",
  public_transit: "DEFRA 2024 (avg. local bus)", rail_metro: "DEFRA 2024 (National Rail)",
  shared_ride: "DEFRA 2024, split across riders", electric_vehicle: "CEA India grid factor (v22.0, FY 2025-26)",
  walk_cycle: "Zero direct emissions",
  electricity: "CEA India grid factor (v22.0, FY 2025-26)",
  food: "Poore & Nemecek (2018), Science 360(6392)",
  consumption: "Indicative — published LCA-aggregate midpoint",
};


export default function CarbonCalculator() {
  const { config, refreshUser, user } = useAuth();
  const { t } = useT();
  const gridFactor = config.grid?.gramsPerKwh || PREVIEW_GRID_FACTOR;
  const myRegion = REGIONS.find((r) => r.key === user?.region);
  const [ticket, setTicket] = useState(null); // scanned bus/metro ticket attached to the next trip
  // Domain lives in the URL (?d=food) so Back/Forward and refresh keep your place
  const [params, setParams] = useSearchParams();
  const domain = DOMAINS.some((d) => d.key === params.get("d")) ? params.get("d") : "transportation";
  const setDomain = (d) => setParams((p) => { const n = new URLSearchParams(p); n.set("d", d); return n; }, { replace: true });
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);

  const [transport, setTransport] = useState({ subtype: "public_transit", distanceKm: "", startTime: "", endTime: "", participants: 2 });
  const [electricity, setElectricity] = useState({ kwh: "" });
  const [food, setFood] = useState({ subtype: "veg_thali", servings: 1 });
  const [consumption, setConsumption] = useState({ subtype: "tshirt", quantity: 1 });
  // Cooking gas: LPG cylinders (IOCL/BPCL/HPCL sizes) or piped gas (SCM on the bill)
  const [cooking, setCooking] = useState({ subtype: "lpg_cylinder", cylinders: 1, cylinderKg: "14.2", scm: "" });

  const [rideMode, setRideMode] = useState("generate");
  const [ride, setRide] = useState(null); // open ride session (driver)
  const [rideRiders, setRideRiders] = useState([]);
  const [joinRideId, setJoinRideId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [rideBusy, setRideBusy] = useState(false);
  const [riderScanOpen, setRiderScanOpen] = useState(false);
  const driverLoc = useRef(null);

  // Option lists and their exact per-serving factors come from the backend
  // (GET /config), which reads the SAME scientificEmissionFactors.js the
  // calculator uses. Previously these were hardcoded here and had drifted out
  // of sync - the live preview showed one number and the saved record another.
  const foodOptions = config.foodOptions || [];
  const consumptionOptions = config.consumptionOptions || [];
  const foodGrams = Object.fromEntries(foodOptions.map((o) => [o.key, o.gramsPerServing]));
  const consumptionGrams = Object.fromEntries(consumptionOptions.map((o) => [o.key, o.grams]));

  // A freshly logged record flashes on the readout card (no extra request:
  // we notice the newest history row changed after a successful log).
  const newestId = useRef(null);
  const [flash, setFlash] = useState(null);
  const loadHistory = async () => {
    try {
      const rows = await carbonApi.history({ limit: 30 });
      const top = rows?.[0];
      if (newestId.current && top && top._id !== newestId.current) {
        setFlash({ kg: (top.emissionsGrams / 1000).toFixed(2), saved: (top.savedGrams / 1000).toFixed(2), key: top._id });
        setTimeout(() => setFlash(null), 2600);
      }
      newestId.current = top?._id || "none";
      setHistory(rows);
    }
    catch (err) { toast.error(err.message); }
  };
  const todayKg = useMemo(() => {
    const d = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return history
      .filter((a) => !a.reversedBy && new Date(a.occurredAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === d)
      // a scanned bill covers its billing period: only one day's share counts as "today"
      .reduce((s, a) => s + a.emissionsGrams / Math.max(1, Number(a.inputs?.periodDays) || 1), 0) / 1000;
  }, [history]);
  // today's footprint split by category (a bill counts one day's share, as above)
  const todayByDomain = useMemo(() => {
    const d = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const by = {};
    for (const a of history) {
      if (a.reversedBy || a.isReversal) continue;
      if (new Date(a.occurredAt).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) !== d) continue;
      by[a.domain] = (by[a.domain] || 0) + a.emissionsGrams / Math.max(1, Number(a.inputs?.periodDays) || 1) / 1000;
    }
    return Object.entries(by).filter(([, kg]) => kg > 0).map(([domain, kg]) => ({ domain, kg })).sort((x, y) => y.kg - x.kg);
  }, [history]);
  useEffect(() => { loadHistory(); }, []);

  // AI suggestions: shared live/fallback/retry logic (hooks/useInsights.js)
  const { data: recommendations, loading: recsLoading, reload: reloadRecs } = useInsights();
  const loadRecommendations = () => reloadRecs(true);
  // a ride QR scanned from the bottom bar elsewhere -> refresh this page's data
  useEffect(() => onDataChanged(() => { loadHistory(); }), []); // suggestions refresh themselves (useInsights)

  const afterLog = () => { loadHistory(); refreshUser(); loadRecommendations(); };

  /* ---- Live preview estimate ---- */
  const preview = useMemo(() => {
    if (domain === "transportation" && transport.subtype !== "shared_ride") {
      const km = Number(transport.distanceKm) || 0;
      const factor = PREVIEW_FACTORS[transport.subtype] ?? 171;
      const emitted = km * factor;
      const saved = Math.max(0, km * PREVIEW_FACTORS.petrol_car - emitted);
      return { emitted, saved };
    }
    if (domain === "electricity") {
      const kwh = Number(electricity.kwh) || 0;
      return { emitted: kwh * gridFactor, saved: 0 };
    }
    if (domain === "cooking_fuel") {
      const g = cooking.subtype === "png"
        ? (Number(cooking.scm) || 0) * LPG_PNG.pngPerScm
        : (Number(cooking.cylinders) || 0) * Number(cooking.cylinderKg) * LPG_PNG.lpgPerKg;
      return { emitted: g, saved: 0 };
    }
    if (domain === "food") {
      const servings = Number(food.servings) || 0;
      return { emitted: (foodGrams[food.subtype] || 0) * servings, saved: 0 };
    }
    if (domain === "consumption") {
      const qty = Number(consumption.quantity) || 0;
      return { emitted: (consumptionGrams[consumption.subtype] || 0) * qty, saved: 0 };
    }
    return { emitted: 0, saved: 0 };
  }, [domain, transport, electricity, food, consumption, cooking]);

  /* ---- Scanned electricity bill (on-device OCR, confirmed by the user) ---- */
  const submitBill = async (bill) => {
    try {
      setBusy(true);
      const activity = await carbonApi.log({ domain: "electricity", subtype: "grid_electricity", evidence: bill });
      const kg = (activity.emissionsGrams / 1000).toFixed(1);
      if (activity.verificationStatus === "verified") toast.success(`Bill logged: ${bill.units} kWh → ${kg} kg CO₂e (verified from bill)`, { duration: 7000 });
      else toast(`Bill logged: ${kg} kg CO₂e — ${activity.verificationNote}`, { icon: "ℹ️", duration: 8000 });
      afterLog();
    } catch (err) { toast.error(err.message, { duration: 8000 }); }
    finally { setBusy(false); }
  };

  /* ---- GPS-tracked trip: the server recomputes distance + speed from raw fixes ---- */
  const submitTrace = async (points) => {
    const activity = await carbonApi.log({
      domain: "transportation", subtype: transport.subtype, trace: points,
      evidence: ticket && TICKETABLE.has(transport.subtype) ? ticket : undefined,
    });
    setTicket(null);
    const kg = (activity.emissionsGrams / 1000).toFixed(2);
    const km = ((activity.inputs?.distanceMetres || 0) / 1000).toFixed(2);
    if (activity.verificationStatus === "verified") toast.success(`GPS-verified trip: ${km} km, ${kg} kg CO₂e.`, { duration: 6000 });
    else toast(activity.verificationNote || `Trip logged (${km} km) - flagged for review.`, { icon: <Icon name="warn" className="ic--warn" />, duration: 8000 });
    afterLog();
  };

  const submit = async (e) => {
    e.preventDefault();
    let payload;

    if (domain === "transportation") {
      if (!transport.distanceKm) return toast.error("Enter the trip distance.");
      payload = {
        domain, subtype: transport.subtype, distanceKm: Number(transport.distanceKm),
        participants: Number(transport.participants) || 2,
        startTime: transport.startTime || undefined, endTime: transport.endTime || undefined,
        evidence: ticket && TICKETABLE.has(transport.subtype) ? ticket : undefined,
      };
    } else if (domain === "electricity") {
      if (!electricity.kwh) return toast.error("Enter kilowatt-hours used.");
      payload = { domain, subtype: "grid_electricity", kwh: Number(electricity.kwh) };
    } else if (domain === "cooking_fuel") {
      payload = cooking.subtype === "png"
        ? { domain, subtype: "png", scm: Number(cooking.scm) }
        : { domain, subtype: "lpg_cylinder", cylinders: Number(cooking.cylinders), cylinderKg: cooking.cylinderKg };
      if (cooking.subtype === "png" && !(Number(cooking.scm) > 0)) return toast.error("Enter the gas used in SCM from your PNG bill.");
    } else if (domain === "food") {
      payload = { domain, subtype: food.subtype, servings: Number(food.servings) || 1 };
    } else {
      payload = { domain, subtype: consumption.subtype, quantity: Number(consumption.quantity) || 1 };
    }

    try {
      setBusy(true);
      const activity = await carbonApi.log(payload);
      const kg = (activity.emissionsGrams / 1000).toFixed(2);
      const saved = (activity.savedGrams / 1000).toFixed(2);
      if (activity.verificationMethod === "ticket_ocr" && activity.verificationStatus === "verified")
        toast.success(`Trip verified by ticket: ${(activity.emissionsGrams / 1000).toFixed(2)} kg emitted, ${(activity.savedGrams / 1000).toFixed(2)} kg saved vs driving.`, { duration: 6000 });
      else toast.success(activity.savedGrams > 0
        ? `Logged: ${kg} kg emitted, ${saved} kg saved versus driving.`
        : `Logged: ${kg} kg CO₂e.`);
      if (activity.verificationStatus === "flagged") {
        toast(activity.verificationNote || "Flagged for review.", { icon: <Icon name="warn" className="ic--warn" /> });
      }
      setTransport((t) => ({ ...t, distanceKm: "", startTime: "", endTime: "" }));
      setTicket(null);
      setElectricity({ kwh: "" });
      afterLog();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  /* ---- Shared ride (driver shows rotating QR, co-riders scan) ---- */
  const openRide = async (extra = {}) => {
    if (!extra.trace && !transport.distanceKm) return toast.error("Enter the trip distance, or record the trip with GPS first.");
    try {
      setRideBusy(true);
      driverLoc.current = await tryLocation();
      const r = await carbonApi.startRide({
        distanceKm: extra.trace ? undefined : Number(transport.distanceKm),
        trace: extra.trace,
        participants: Number(transport.participants) || 2,
        location: driverLoc.current || undefined,
      });
      setRide(r);
      setRideRiders([]);
      if (!driverLoc.current) toast("Location not shared - riders will be logged as unverified.", { icon: <Icon name="warn" className="ic--warn" /> });
    } catch (err) { toast.error(err.message); }
    finally { setRideBusy(false); }
  };

  // rotate the QR + watch for riders joining
  useEffect(() => {
    if (!ride?.rideId) return undefined;
    let alive = true;
    const rotate = setInterval(async () => {
      try { const r = await carbonApi.rideCode(ride.rideId, driverLoc.current || undefined); if (alive) setRide(r); }
      catch (err) { if (alive) { toast.error(err.message); setRide(null); } }
    }, 25000);
    const watch = setInterval(async () => {
      try {
        const st = await carbonApi.rideStatus(ride.rideId);
        if (!alive) return;
        setRideRiders((prev) => {
          if (st.riderList.length > prev.length) {
            toast.success(`${st.riderList.at(-1).name} joined the ride`);
            afterLog();
          }
          return st.riderList;
        });
      } catch { /* transient */ }
    }, 4000);
    return () => { alive = false; clearInterval(rotate); clearInterval(watch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride?.rideId]);

  const joinRide = useCallback(async (payload) => {
    try {
      setRideBusy(true);
      const location = await tryLocation({ timeout: 8000 });
      const res = await carbonApi.joinRide({ ...payload, location: location || undefined });
      if (res.data?.verified) toast.success(res.message, { duration: 7000 });
      else toast(res.message, { icon: <Icon name="warn" className="ic--warn" />, duration: 8000 });
      setJoinCode(""); setJoinRideId("");
      afterLog();
    } catch (err) { toast.error(err.message, { duration: 7000 }); }
    finally { setRideBusy(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onRiderScan = useCallback((text, opts = {}) => {
    setRiderScanOpen(false);
    if (opts.manual) return toast("Enter the ride ID and code below the scanner button.", { icon: "ℹ️" });
    joinRide({ qr: text });
  }, [joinRide]);

  const reverse = async (id) => {
    try {
      await carbonApi.reverse(id, "user_edit");
      toast.success("Reversed — a compensating record was written and points adjusted.");
      afterLog();
    } catch (err) { toast.error(err.message); }
  };

  const isSharedRide = domain === "transportation" && transport.subtype === "shared_ride";

  return (
    <AppShell wide>
      <div className="page-head">
        <div>
          <p className="page-eyebrow">{t("calc.eyebrow")}</p>
          <h1 className="page-title">{t("calc.title")}</h1>
          <p className="page-sub">{t("calc.sub")}</p>
        </div>
      </div>

      <div className="tab-row">
        {DOMAINS.map((d) => (
          <button key={d.key} className={`tab ${domain === d.key ? "is-active" : ""}`}
            onClick={() => setDomain(d.key)}>
            <Icon name={d.key} size={17} /> {t({ transportation: "calc.transport", electricity: "calc.electricity", cooking_fuel: "calc.cooking", food: "calc.food", consumption: "calc.consumption" }[d.key])}
          </button>
        ))}
      </div>

      <QuickLog history={history} config={config} onLogged={afterLog} />

      <div className="calc-layout">
        <form className="panel spotlight" onMouseMove={spotlightMove} onSubmit={isSharedRide ? undefined : submit}>
          {domain === "transportation" && (
            <>
              <label className="field-label">Mode of transport</label>
              <div className="calc-mode-grid">
                {(config.transportModes || []).map((m) => (
                  <button key={m.key} type="button"
                    className={`calc-mode-btn ${transport.subtype === m.key ? "is-active" : ""}`}
                    onClick={() => setTransport({ ...transport, subtype: m.key })}>
                    <span className="calc-mode-icon"><Icon name={m.key} size={24} /></span>
                    {m.label}
                  </button>
                ))}
              </div>

              {!isSharedRide && (
                <>
                  <TripPanel
                    recorderKey="calc"
                    mode={transport.subtype}
                    title="Track this trip with GPS (verified)"
                    hint="Tap Start when you set off and Stop when you arrive. The server recomputes the distance and checks the speed fits the mode you picked - that's what makes a trip “verified”."
                    submitLabel="Verify & log trip"
                    onSubmit={submitTrace}
                  />

                  <div className="or-divider"><span>or enter it yourself (self-reported)</span></div>

                  <label className="field-label" htmlFor="t-km">Distance (km)</label>
                  <input id="t-km" className="field" type="number" min="0.1" step="0.1" inputMode="decimal" value={transport.distanceKm}
                    placeholder="e.g. 12" onChange={(e) => setTransport({ ...transport, distanceKm: e.target.value })} />
                </>
              )}

              {TICKETABLE.has(transport.subtype) && (
                ticket ? (
                  <div className="ticket-chip">
                    <Icon name="ticket" size={18} /> <span><strong>{ticket.operator || "Ticket"}</strong>{ticket.ticketNo ? ` · #${String(ticket.ticketNo).slice(-4)}` : ""}{ticket.date ? ` · ${ticket.date}` : ""} — attached as proof for this trip{ticket.edited ? " (edited)" : ""}</span>
                    <button type="button" className="icon-btn" aria-label="Remove ticket" onClick={() => setTicket(null)}><Icon name="close" size={16} /></button>
                  </div>
                ) : (
                  <DocScanner kind="ticket" compact onConfirm={(t) => { setTicket(t); toast.success("Ticket attached — log the trip (GPS or distance) to save it."); }} />
                )
              )}

              {(transport.subtype === "public_transit" || transport.subtype === "rail_metro") && (
                <>
                  <label className="field-label" htmlFor="t-start">Trip start (optional)</label>
                  <input id="t-start" className="field" type="datetime-local" value={transport.startTime}
                    onChange={(e) => setTransport({ ...transport, startTime: e.target.value })} />
                  <label className="field-label" htmlFor="t-end">Trip end (optional)</label>
                  <input id="t-end" className="field" type="datetime-local" value={transport.endTime}
                    onChange={(e) => setTransport({ ...transport, endTime: e.target.value })} />
                  <p className="field-hint">Typed times get a speed plausibility check (impossible speeds are flagged). GPS tracking above is what verifies a trip.</p>
                </>
              )}

              {transport.subtype === "electric_vehicle" && (
                <p className="field-hint field-hint--accent">
                  EV emissions use your region's electricity grid mix, not treated as zero.
                </p>
              )}

              {isSharedRide && (
                <div className="ride-box">
                  <p className="field-hint field-hint--accent">
                    Shared rides are verified in person: the driver shows a QR that changes every 30 seconds
                    and each co-rider scans it with their camera. Both phones' locations are compared, so a
                    code sent over chat from somewhere else won't verify. Driver and riders all get a record.
                  </p>

                  <div className="tab-row tab-row--sm" role="tablist">
                    <button type="button" role="tab" aria-selected={rideMode === "generate"} className={`tab ${rideMode === "generate" ? "is-active" : ""}`}
                      onClick={() => setRideMode("generate")}><Icon name="petrol_car" size={16} /> I'm driving</button>
                    <button type="button" role="tab" aria-selected={rideMode === "join"} className={`tab ${rideMode === "join" ? "is-active" : ""}`}
                      onClick={() => setRideMode("join")}><Icon name="hand" size={16} /> I'm riding along</button>
                  </div>

                  {rideMode === "generate" ? (
                    ride ? (
                      <div className="proof-qr">
                        <QrCode text={ride.qr} size={220} />
                        <div className="proof-code">{ride.code}</div>
                        <p className="field-hint">Ride ID <strong>{ride.shortCode}</strong> · {ride.distanceKm} km{ride.distanceSource === "gps" ? " (GPS)" : ""} · {ride.seatsLeft} seat{ride.seatsLeft === 1 ? "" : "s"} left</p>
                        {rideRiders.length > 0 && (
                          <ul className="rider-list">
                            {rideRiders.map((r, i) => (
                              <li key={i}>{r.colocated ? <Icon name="earn" className="ic--ok" size={16} /> : <Icon name="warn" className="ic--warn" size={16} />} {r.name}{r.separationMetres != null ? ` · ${r.separationMetres} m away` : ""}</li>
                            ))}
                          </ul>
                        )}
                        <button type="button" className="btn btn--ghost" onClick={() => setRide(null)}>Done</button>
                      </div>
                    ) : (
                      <>
                        <TripPanel
                          recorderKey="ride"
                          mode="shared_ride"
                          title="Record the ride with GPS (best)"
                          hint="Start when everyone is in the car, stop on arrival - the measured distance is used for everyone's record."
                          submitLabel="Use this trip → show QR"
                          onSubmit={(points) => openRide({ trace: points })}
                        />
                        <div className="or-divider"><span>or type the distance</span></div>
                        <label className="field-label" htmlFor="r-km">Trip distance (km)</label>
                        <input id="r-km" className="field" type="number" min="0.1" step="0.1" inputMode="decimal" value={transport.distanceKm}
                          placeholder="e.g. 8" onChange={(e) => setTransport({ ...transport, distanceKm: e.target.value })} />
                        <label className="field-label" htmlFor="r-n">People in the car (including you)</label>
                        <input id="r-n" className="field" type="number" min="2" max="6" value={transport.participants}
                          onChange={(e) => setTransport({ ...transport, participants: e.target.value })} />
                        <button type="button" className="btn btn--primary btn--full" style={{ marginTop: 14 }}
                          disabled={rideBusy} onClick={() => openRide()}>
                          {rideBusy ? "Opening…" : "Show ride QR"}
                        </button>
                      </>
                    )
                  ) : (
                    <div>
                      <button type="button" className="btn btn--primary btn--full btn--lg" disabled={rideBusy} onClick={() => setRiderScanOpen(true)}>
                        {rideBusy ? "Verifying…" : <><Icon name="camera" size={18} /> Scan the driver's QR</>}
                      </button>
                      <div className="or-divider"><span>camera not working?</span></div>
                      <div className="field-pair">
                        <div>
                          <label className="field-label" htmlFor="j-id">Ride ID</label>
                          <input id="j-id" className="field code-input" value={joinRideId} maxLength={8} placeholder="8 chars"
                            onChange={(e) => setJoinRideId(e.target.value.toUpperCase())} />
                        </div>
                        <div>
                          <label className="field-label" htmlFor="j-code">Code</label>
                          <input id="j-code" className="field code-input" value={joinCode} maxLength={6} placeholder="6 chars"
                            onChange={(e) => setJoinCode(e.target.value.toUpperCase())} />
                        </div>
                      </div>
                      <button type="button" className="btn btn--ghost btn--full" style={{ marginTop: 12 }}
                        disabled={rideBusy || !joinRideId || joinCode.length < 6}
                        onClick={() => joinRide({ rideId: joinRideId, code: joinCode })}>
                        Verify code
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {domain === "electricity" && (
            <>
              <DocScanner kind="bill" onConfirm={submitBill} />
              <div className="or-divider"><span>or enter units yourself</span></div>
              <label className="field-label" htmlFor="e-kwh">Electricity used (kWh = “units” on your bill)</label>
              <input id="e-kwh" className="field" type="number" min="0.1" step="0.1" inputMode="decimal" value={electricity.kwh}
                placeholder="e.g. 4.5 for a day" onChange={(e) => setElectricity({ kwh: e.target.value })} />
              <p className="field-hint">For a single day: today's meter reading minus yesterday's. For a whole bill, use the scanner above.</p>
              <ApplianceEstimator gridFactor={gridFactor} onUse={(kwh) => { setElectricity({ kwh: String(kwh) }); toast.success(`${kwh} kWh filled in from your appliances — review and log it.`); }} />
              <div className="grid-region-card">
                <span className="grid-region-dot" aria-hidden="true" />
                <div>
                  <strong>{myRegion ? `${myRegion.label} · ${myRegion.gridName}` : "India · national grid"}</strong>
                  <p>
                    {gridFactor} g CO₂e per kWh — CEA CO₂ Baseline Database v{config.grid?.version || "22.0"},
                    FY {config.grid?.fiscalYear || "2025-26"} (down from 710 in FY 2024-25). The five regional grids run as one
                    synchronised national grid, so CEA publishes one official factor for every state.
                    <Link to="/profile"> Change your state</Link>
                  </p>
                </div>
              </div>
            </>
          )}

          {domain === "cooking_fuel" && (
            <>
              <label className="field-label">{t("calc.howCook")}</label>
              <div className="calc-mode-grid calc-mode-grid--2">
                {[["lpg_cylinder", "LPG cylinder"], ["png", "Piped gas (PNG)"]].map(([k, label]) => (
                  <button type="button" key={k} className={`calc-mode-btn ${cooking.subtype === k ? "is-active" : ""}`}
                    aria-pressed={cooking.subtype === k} onClick={() => setCooking({ ...cooking, subtype: k })}>
                    <span className="calc-mode-icon"><Icon name={k} size={24} /></span>{t(k === "png" ? "calc.png" : "calc.lpg") || label}
                  </button>
                ))}
              </div>
              {cooking.subtype === "lpg_cylinder" ? (
                <div className="field-pair">
                  <div>
                    <label className="field-label" htmlFor="c-cyl">{t("calc.cylinders")}</label>
                    <input id="c-cyl" className="field" type="number" min="0.25" max="6" step="0.25" inputMode="decimal"
                      value={cooking.cylinders} onChange={(e) => setCooking({ ...cooking, cylinders: e.target.value })} />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="c-size">{t("calc.cylSize")}</label>
                    <select id="c-size" className="field" value={cooking.cylinderKg} onChange={(e) => setCooking({ ...cooking, cylinderKg: e.target.value })}>
                      <option value="14.2">14.2 kg — domestic (Indane / Bharatgas / HP)</option>
                      <option value="5">5 kg — FTL / Chhotu</option>
                      <option value="19">19 kg — commercial</option>
                    </select>
                  </div>
                </div>
              ) : (
                <>
                  <label className="field-label" htmlFor="c-scm">Gas used (SCM, from your IGL / MGL / GAIL Gas bill)</label>
                  <input id="c-scm" className="field" type="number" min="0.1" max="150" step="0.1" inputMode="decimal" placeholder="e.g. 12"
                    value={cooking.scm} onChange={(e) => setCooking({ ...cooking, scm: e.target.value })} />
                </>
              )}
              <p className="field-hint">
                Log a cylinder when it runs out (a family of four uses roughly one 14.2 kg cylinder a month) or your PNG bill's
                consumption. Fun fact: on India's current grid, LPG cooking emits less than an electric coil stove; induction is close to LPG.
              </p>
            </>
          )}

          {domain === "food" && (
            <>
              <FoodPicker options={foodOptions} cuisines={config.cuisines || []} stateCuisine={config.stateCuisine || {}}
                userRegion={user?.region} value={food.subtype} onChange={(k) => setFood((f) => ({ ...f, subtype: k }))} />
              <label className="field-label" htmlFor="f-serv">{t("calc.servings")}</label>
              <div className="stepper stepper--lg">
                <button type="button" aria-label="Fewer servings" onClick={() => setFood((f) => ({ ...f, servings: Math.max(1, (Number(f.servings) || 1) - 1) }))}><Icon name="minus" size={16} /></button>
                <input id="f-serv" className="field" type="number" min="1" max="20" inputMode="numeric" value={food.servings}
                  onChange={(e) => setFood({ ...food, servings: e.target.value.replace(/[^0-9]/g, "").slice(0, 2) })} />
                <button type="button" aria-label="More servings" onClick={() => setFood((f) => ({ ...f, servings: Math.min(20, (Number(f.servings) || 0) + 1) }))}><Icon name="plus" size={16} /></button>
              </div>
            </>
          )}

          {domain === "consumption" && (
            <>
              <label className="field-label">Item type</label>
              <select className="field" value={consumption.subtype} onChange={(e) => setConsumption({ ...consumption, subtype: e.target.value })}>
                {[...new Set(consumptionOptions.map((o) => o.group || "Everyday"))].map((g) => (
                  <optgroup key={g} label={g}>
                    {consumptionOptions.filter((o) => (o.group || "Everyday") === g).map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label} — {o.grams >= 1000 ? `${(o.grams / 1000).toFixed(1)} kg` : `${o.grams} g`}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="field-hint">
                {consumptionOptions.find((o) => o.key === consumption.subtype)?.source || "Indicative LCA aggregate"}
              </p>
              <label className="field-label">Quantity</label>
              <input className="field" type="number" min="1" max="50" value={consumption.quantity}
                onChange={(e) => setConsumption({ ...consumption, quantity: e.target.value })} />
            </>
          )}

          {!isSharedRide && (
            <button className="btn btn--primary btn--full" style={{ marginTop: 22 }} disabled={busy}>
              {busy ? t("calc.logging") : t("calc.log")}
            </button>
          )}
        </form>

        <div className="calc-side">
        <div className={`panel calc-readout spotlight ${flash ? "is-logged" : ""}`} onMouseMove={spotlightMove}>
          {flash && (
            <div className="logged-burst" key={flash.key} role="status">
              <span className="logged-check"><Icon name="leaf" size={28} strokeWidth={2.2} /></span>
              <strong>Logged {flash.kg} kg CO₂e</strong>
              {Number(flash.saved) > 0 && <span>{flash.saved} kg saved vs driving</span>}
            </div>
          )}
          <p className="calc-readout-label">{t("calc.live")}</p>
          <div>
            <span className="calc-readout-number">{(preview.emitted / 1000).toFixed(2)}</span>
            <span className="calc-readout-unit">KG CO₂e</span>
          </div>
          {preview.saved > 0 && (
            <div className="calc-readout-saved">
              versus driving alone
              <strong>{(preview.saved / 1000).toFixed(2)} kg saved</strong>
            </div>
          )}
          <div className="today-meter" aria-label="Logged today">
            <div className="today-meter-head"><span>{t("calc.today")}</span><strong>{todayKg.toFixed(2)} kg</strong></div>
            <div className="today-track">
              <span className="today-fill" style={{ width: `${Math.min(100, (todayKg / 8.2) * 100)}%` }} />
              <span className="today-mark" style={{ left: `${Math.min(100, (5.5 / 8.2) * 100)}%` }} title="Average Indian ≈ 5.5 kg CO₂e a day (≈2 t a year)" />
            </div>
            <p className="field-hint">Marker: an average Indian's ≈5.5 kg a day (≈2 t CO₂ a year).</p>
          </div>
          <div className="chip chip--green chip--wrap" style={{ marginTop: 14, display: "inline-block" }}>
            {domain === "transportation" ? (CITATIONS[transport.subtype] || CITATIONS.petrol_car) : CITATIONS[domain]}
          </div>
          <p className="field-hint" style={{ marginTop: 12 }}>
            Preview only — the exact figure is calculated on the server when you log it,
            using the same cited factor, plus GPS / QR verification. See “How this is
            measured” below.
          </p>
        </div>

        <div className="panel today-panel">
          <div className="today-panel-head">
            <p className="card-label" style={{ margin: 0 }}>Today so far</p>
            <strong>{todayKg.toFixed(2)} kg</strong>
          </div>
          {todayByDomain.length === 0 ? (
            <p className="field-hint" style={{ margin: "6px 0 0" }}>Nothing logged today yet. Your first entry will show up here.</p>
          ) : (
            <>
              <div className="today-stack" aria-hidden="true">
                {todayByDomain.map((d) => <span key={d.domain} className={`dom-${d.domain}`} style={{ flexGrow: d.kg }} />)}
              </div>
              <ul className="today-legend">
                {todayByDomain.map((d) => (
                  <li key={d.domain}><i className={`dom-${d.domain}`} />{t(DOMAIN_TAB[d.domain]) || d.domain}<strong>{d.kg.toFixed(2)} kg</strong></li>
                ))}
              </ul>
            </>
          )}
          {history.length > 0 && (
            <div className="today-latest">
              <p className="card-label" style={{ margin: "14px 0 8px" }}>Latest entries</p>
              <ul>
                {history.filter((a) => !a.reversedBy && !a.isReversal).slice(0, 3).map((a) => (
                  <li key={a._id}>
                    <IconTile name={a.domain} size={14} />
                    <span>{labelOf(config, a)}</span>
                    <em>{fmtIstTime(a.occurredAt)}</em>
                    <strong>{(a.emissionsGrams / 1000).toFixed(2)} kg</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        </div>
      </div>

      <MeasureExplainer domain={domain} mode={transport.subtype} factors={PREVIEW_FACTORS} gridFactor={gridFactor} grid={config.grid} />

      <div className="section-label"><span>{t("calc.recommended")}</span></div>

      <div className="panel spotlight" style={{ marginBottom: 8 }} onMouseMove={spotlightMove}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
          <div>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-2)" }}>
              {recommendations?.source === "linucb_engine"
                ? "Personalised by the LinUCB learning engine — updates every time you log"
                : recommendations?.source === "linucb_cached"
                ? "Your last personalised set, plus tips from what you just logged"
                : recommendations?.source === "device_cache"
                ? "Saved suggestions (you're offline)"
                : recommendations?.source === "rule_based_fallback"
                ? "Suggestions from your recent activity (the learning engine is warming up)"
                : "Personalised suggestions based on your logged activity"}
            </p>
          </div>
          <Link to="/insights" className="btn btn--primary btn--sm">Open Full AI Insights →</Link>
        </div>

        {recsLoading ? (
          <div className="row-list">
            <div className="skel-row"><div className="skel-avatar" /><div className="skel-row-lines"><div className="skel-line skel-line--title" /><div className="skel-line skel-line--meta" /></div></div>
          </div>
        ) : !recommendations?.insights?.length ? (
          <p className="field-hint">Log a few activities above and personalized recommendations will appear here.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {recommendations.insights.slice(0, 2).map((ins, i) => (
              <article key={i} className="insight-card spotlight" onMouseMove={spotlightMove}>
                <IconTile name={ins.category || ins.domain} emoji={ins.icon} size={20} className="insight-icon" />
                <div style={{ flex: 1 }}>
                  <h3 className="insight-title">{ins.title}</h3>
                  <p className="insight-body">{ins.body}</p>
                  {ins.stat && <p className="insight-stat" style={{ marginTop: 6 }}>{ins.stat}</p>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className="section-label"><span>Recent Activity</span></div>

      {history.length === 0 ? (
        <div className="empty-state"><IconTile name="calendar" size={26} className="empty-state-icon" /><h3>Nothing logged yet</h3><p>Your history will appear here.</p></div>
      ) : (
        <div className="row-list">
          {history.slice(0, 12).map((a) => (
            <article key={a._id} className="row">
              <div className="row-main">
                <p className="row-title">
                  {labelOf(config, a)}
                  {a.source === "time_bank_linked" && <span className="chip chip--green">from time bank</span>}
                  {a.verificationStatus === "verified" && <span className="chip chip--green"><Icon name="verified" size={13} /> {({ gps_trace: "GPS verified", qr_colocated: "QR + location", qr_gps: "QR + GPS", qr: "QR verified", bill_ocr: "from bill", ticket_ocr: "ticket" })[a.verificationMethod] || "verified"}</span>}
                  {a.verificationStatus === "unverified" && <span className="chip chip--muted">self-reported</span>}
                  {a.verificationStatus === "flagged" && <span className="chip chip--amber">flagged</span>}
                </p>
                <p className="row-meta">
                  {(a.emissionsGrams / 1000).toFixed(2)} kg emitted
                  {a.savedGrams > 0 && ` · ${(a.savedGrams / 1000).toFixed(2)} kg saved`}
                  {" · "}{fmtIst(a.occurredAt)}
                </p>
                {a.verificationNote && <p className="row-note">{a.verificationNote}</p>}
              </div>
              {a.source === "manual" && !a.reversedBy && (
                <div className="row-actions">
                  <button className="btn btn--ghost btn--sm" onClick={() => reverse(a._id)}>Undo</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      <QrScanner open={riderScanOpen} onClose={() => setRiderScanOpen(false)} onResult={onRiderScan}
        title="Scan the driver's QR" manualHint="Close this and use the Ride ID + code fields instead." />
    </AppShell>
  );
}
