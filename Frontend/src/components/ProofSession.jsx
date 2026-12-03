import { useCallback, useEffect, useRef, useState } from "react";
import Icon, { IconTile } from "./Icon";
import toast from "react-hot-toast";
import { transactionApi } from "../api";
import { tryLocation } from "../utils/geo";
import QrCode from "./QrCode";
import QrScanner from "./QrScanner";
import TripPanel from "./TripPanel";

/**
 * PROOF-OF-SERVICE SESSION for one time-bank exchange.
 *
 *   Provider: shows a QR that changes every 30 s (start, then end).
 *   Receiver: scans it with the phone camera (or types the 6 characters).
 *   Each scan stamps the time and both phones' locations; the server works
 *   out whether they were together and how long the service really took.
 *   Ride shares / errands can also record the trip with GPS.
 */

const TRIP = new Set(["ride_share", "shared_errand"]);
const REMOTE = new Set(["tutoring_remote", "digital_help"]);

const parse = (text) => {
  const p = String(text).split(":");
  return p.length === 6 && p[0] === "CCPROOF" ? { kind: p[2], id: p[3], phase: p[4], code: p[5] } : null;
};

export default function ProofSession({ txn, role, onClose, onChanged }) {
  const phase = txn.status === "ACCEPTED" ? "start" : txn.status === "IN_PROGRESS" ? "end" : null;
  const isTrip = TRIP.has(txn.category);
  const isRemote = REMOTE.has(txn.category);

  const [qr, setQr] = useState(null);
  const [secsLeft, setSecsLeft] = useState(30);
  const [scanOpen, setScanOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastNote, setLastNote] = useState("");
  const locRef = useRef(null);
  const startStatus = useRef(txn.status);

  /* ---------- provider: fetch + rotate the QR ---------- */
  const refreshQr = useCallback(async () => {
    if (role !== "provider" || !phase) return;
    try {
      if (!isRemote && !locRef.current) locRef.current = await tryLocation();
      const data = await transactionApi.issueProof(txn._id, phase, locRef.current || undefined);
      setQr(data);
    } catch (err) {
      toast.error(err.message);
    }
  }, [role, phase, txn._id, isRemote]);

  useEffect(() => {
    refreshQr();
    if (role !== "provider" || !phase) return undefined;
    const id = setInterval(refreshQr, 25000);
    return () => clearInterval(id);
  }, [refreshQr, role, phase]);

  useEffect(() => {
    if (!qr?.refreshAt) return undefined;
    const id = setInterval(() => {
      setSecsLeft(Math.max(0, Math.round((new Date(qr.refreshAt) - Date.now()) / 1000)));
    }, 500);
    return () => clearInterval(id);
  }, [qr]);

  /* ---------- provider: notice when the other phone has scanned ---------- */
  useEffect(() => {
    if (role !== "provider" || !phase) return undefined;
    const id = setInterval(async () => {
      try {
        const list = await transactionApi.list();
        const now = list.find((t) => t._id === txn._id);
        if (now && now.status !== startStatus.current) {
          toast.success(phase === "start" ? "Scanned - session started" : "Scanned - session ended");
          onChanged?.(now);
        }
      } catch {
        /* transient - try again next tick */
      }
    }, 3500);
    return () => clearInterval(id);
  }, [role, phase, txn._id, onChanged]);

  /* ---------- receiver: scan ---------- */
  const openScanner = async () => {
    setScanOpen(true);
    if (!isRemote) tryLocation().then((l) => { locRef.current = l; });
  };

  const handleScan = useCallback(async (text, opts = {}) => {
    setScanOpen(false);
    setBusy(true);
    try {
      let code = text;
      let ph = phase;
      if (!opts.manual) {
        const p = parse(text);
        if (!p || p.kind !== "txn") throw new Error("That QR isn't a CarbonClock session code.");
        if (p.id !== txn._id) throw new Error("That QR belongs to a different exchange.");
        if (p.phase !== phase) throw new Error(`That's the ${p.phase.toUpperCase()} QR - ask them to show the ${String(phase).toUpperCase()} QR.`);
        code = p.code;
        ph = p.phase;
      }
      const loc = isRemote ? null : locRef.current || (await tryLocation({ timeout: 6000 }));
      const res = await transactionApi.scanProof(txn._id, ph, code, loc || undefined);
      setLastNote(res.message);
      toast.success(res.message, { duration: 6000 });
      onChanged?.(res.data.transaction);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }, [phase, txn._id, isRemote, onChanged]);

  const other = role === "provider" ? txn.receiver : txn.provider;
  const who = `${other?.firstName || ""} ${other?.lastName || ""}`.trim() || "the other person";

  return (
    <>
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel proof-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="scanner-head">
          <div>
            <p className="page-eyebrow" style={{ margin: 0 }}>Verified session</p>
            <h3 style={{ margin: "2px 0 0" }}>{txn.listing?.title || txn.category.replace(/_/g, " ")}</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={16} /></button>
        </div>

        <ol className="proof-steps" aria-label="Session progress">
          <li className={txn.status === "ACCEPTED" ? "is-current" : "is-done"}>Start scan</li>
          <li className={txn.status === "IN_PROGRESS" ? "is-current" : txn.status === "ACCEPTED" ? "" : "is-done"}>Service{isTrip ? " / trip" : ""}</li>
          <li className={["EXECUTED", "COMPLETED"].includes(txn.status) ? "is-done" : ""}>End scan</li>
          <li className={txn.status === "COMPLETED" ? "is-done" : ""}>Confirm &amp; rate</li>
        </ol>

        {!phase && (
          <p className="field-hint">
            Both scans are done. {role === "receiver" ? "Tap “Confirm & rate” on the exchange to release the credits." : `Waiting for ${who} to confirm.`}
          </p>
        )}

        {phase && role === "provider" && (
          <div className="proof-qr">
            <p className="proof-lede">
              Ask <strong>{who}</strong> to open CarbonClock and scan this {phase === "start" ? "to start" : "to finish"} the session.
            </p>
            {qr ? (
              <>
                <QrCode text={qr.qr} size={232} />
                <div className="proof-code" aria-label="Manual code">{qr.code}</div>
                <div className="proof-timer" aria-live="polite">
                  <span style={{ width: `${(secsLeft / 30) * 100}%` }} />
                </div>
                <p className="field-hint">Changes every 30 s, so a screenshot sent earlier won't work.{" "}
                  {!isRemote && (qr.locationStamped ? "Your location is attached." : "Location not shared - allow it so presence can be verified.")}
                </p>
              </>
            ) : (
              <div className="skel-line skel-line--title" style={{ height: 232, width: 232, margin: "12px auto" }} />
            )}
          </div>
        )}

        {phase && role === "receiver" && (
          <div className="proof-qr">
            <p className="proof-lede">
              {phase === "start" ? "When you meet" : "When the service is done"}, ask <strong>{who}</strong> to show the {phase} QR, then scan it.
            </p>
            <button className="btn btn--primary btn--full btn--lg" onClick={openScanner} disabled={busy}>
              {busy ? "Verifying…" : <><Icon name="camera" size={18} /> Scan {phase} QR</>}
            </button>
            {lastNote && <p className="field-hint field-hint--accent">{lastNote}</p>}
          </div>
        )}

        {isTrip && txn.status === "IN_PROGRESS" && (
          <TripPanel
            recorderKey={`txn_${txn._id}`}
            mode="shared_ride"
            title="Record this trip with GPS"
            hint="Optional but recommended: the measured distance replaces the typed one and upgrades this ride to “GPS verified”. Keep CarbonClock open during the ride."
            submitLabel="Attach trip"
            onSubmit={async (points) => {
              const res = await transactionApi.submitTrace(txn._id, points);
              toast.success(res.message);
              onChanged?.(res.data.transaction);
            }}
          />
        )}

        <details className="proof-why">
          <summary>Why scan? How this stops cheating</summary>
          <ul>
            <li>The code is signed by the server and changes every 30 seconds, so it can't be guessed or reused.</li>
            <li>{isRemote ? "For remote help the two scans prove when the session started and ended." : "Both phones' locations are compared at each scan - they must be within about 150 m."}</li>
            <li>Credits follow the measured time between scans (plus 10 minutes), never more than you agreed.</li>
            <li>Only verified exchanges earn leaderboard points and “verified” carbon savings.</li>
          </ul>
        </details>
      </div>
    </div>

      <QrScanner
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onResult={handleScan}
        title={`Scan the ${phase || ""} QR`}
        manualHint="The 6 characters printed under the QR on the other phone."
      />
    </>
  );
}
