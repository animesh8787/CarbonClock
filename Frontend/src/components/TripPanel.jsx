import { useState } from "react";
import Icon, { IconTile } from "./Icon";
import toast from "react-hot-toast";
import useTripRecorder from "../hooks/useTripRecorder";
import { useT } from "../i18n/LanguageContext";

/**
 * Live GPS trip recorder card. Start -> the phone records a fix every few
 * seconds (even if you switch pages) -> Stop -> the raw points are sent to
 * the server, which recomputes distance and speed itself and decides whether
 * the trip is plausible for the chosen mode.
 */
const fmtMin = (m) => (m < 1 ? `${Math.round(m * 60)} s` : `${Math.floor(m)} min`);

export default function TripPanel({ recorderKey, mode, title = "Track trip with GPS", hint, submitLabel = "Save trip", onSubmit, compact = false }) {
  const trip = useTripRecorder(recorderKey);
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const hasTrip = !trip.running && trip.count > 0;

  const finish = async () => {
    const points = trip.stop();
    if (points.length < 3) {
      toast.error("Not enough GPS fixes yet - keep the app open for the whole trip.");
      return;
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit(trip.points, { km: trip.km, minutes: trip.minutes, mode });
      trip.reset();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`trip-panel ${trip.running ? "is-live" : ""} ${compact ? "trip-panel--compact" : ""}`} aria-live="polite">
      <div className="trip-head">
        <span className="trip-dot" aria-hidden="true" />
        <h4>{trip.running ? "Recording trip…" : title}</h4>
      </div>
      {hint && !trip.running && !hasTrip && <p className="field-hint">{hint}</p>}

      {(trip.running || hasTrip) && (
        <div className="trip-stats">
          <div><strong>{trip.km.toFixed(2)}</strong><span>km</span></div>
          <div><strong>{fmtMin(trip.minutes)}</strong><span>time</span></div>
          <div><strong>{trip.kmh.toFixed(0)}</strong><span>km/h avg</span></div>
          <div><strong>{trip.count}</strong><span>GPS fixes{trip.lastAccuracy ? ` · ±${trip.lastAccuracy} m` : ""}</span></div>
        </div>
      )}
      {trip.error && <p className="field-hint field-hint--warn">{trip.error}</p>}

      <div className="trip-actions">
        {!trip.running && !hasTrip && (
          <button type="button" className="btn btn--primary" onClick={() => { trip.start(); toast("Recording - you can switch pages, it keeps going.", { icon: <Icon name="location" /> }); }}>
            <Icon name="play" size={16} /> {t("calc.startTrip")}
          </button>
        )}
        {trip.running && (
          <button type="button" className="btn btn--danger" onClick={finish}><Icon name="stop" size={15} /> {t("calc.stopTrip")}</button>
        )}
        {hasTrip && (
          <>
            <button type="button" className="btn btn--primary" onClick={submit} disabled={busy}>
              {busy ? "Verifying…" : submitLabel}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => trip.reset()} disabled={busy}>Discard</button>
          </>
        )}
      </div>
    </section>
  );
}
