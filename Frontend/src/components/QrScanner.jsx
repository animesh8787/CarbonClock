import { useEffect, useRef, useState } from "react";
import Icon, { IconTile } from "./Icon";
import jsQR from "jsqr";

/**
 * Camera QR scanner that works in every browser that has a camera:
 *  - uses the native BarcodeDetector where it exists (Chrome/Android, fast),
 *  - otherwise decodes frames with jsQR (Safari/iOS, Firefox, desktop).
 * Always offers "type the code instead" for a broken camera or a laptop
 * without one. Requires HTTPS (or localhost) - a browser rule for cameras.
 *
 * onResult(text) receives the raw QR text, or for manual entry the typed code.
 */
export default function QrScanner({ open, onClose, onResult, title = "Scan QR code", manualHint, manualPlaceholder = "6-character code" }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const doneRef = useRef(false);
  const [error, setError] = useState("");
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");

  useEffect(() => {
    if (!open || manual) return undefined;
    doneRef.current = false;

    let detector = null;
    if ("BarcodeDetector" in window) {
      try {
        detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      } catch {
        detector = null;
      }
    }

    const finish = (text) => {
      if (doneRef.current || !text) return;
      doneRef.current = true;
      if (navigator.vibrate) navigator.vibrate(60);
      onResult(text);
    };

    const loop = async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || doneRef.current) return;
      if (video.readyState >= 2 && video.videoWidth) {
        try {
          if (detector) {
            const found = await detector.detect(video);
            if (found?.[0]?.rawValue) return finish(found[0].rawValue);
          } else {
            const w = Math.min(640, video.videoWidth);
            const h = Math.round((video.videoHeight / video.videoWidth) * w);
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(video, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const hit = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
            if (hit?.data) return finish(hit.data);
          }
        } catch {
          /* a bad frame - keep scanning */
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser cannot open the camera here (cameras need HTTPS). Type the code shown under the QR instead.");
        setManual(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          v.setAttribute("playsinline", "true"); // iOS: no fullscreen takeover
          await v.play().catch(() => {});
        }
        rafRef.current = requestAnimationFrame(loop);
      } catch (e) {
        setError(
          e?.name === "NotAllowedError"
            ? "Camera permission was denied. Allow it in your browser settings, or type the code instead."
            : "No camera available. Type the code shown under the QR instead."
        );
        setManual(true);
      }
    };
    start();

    return () => {
      doneRef.current = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, manual, onResult]);

  // fresh state each time the scanner opens
  useEffect(() => {
    if (open) { setError(""); setCode(""); setManual(false); }
  }, [open]);

  if (!open) return null;

  const submitManual = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length < 6) return setError("Enter the full code.");
    doneRef.current = true;
    onResult(c, { manual: true });
  };

  return (
    <div className="modal-backdrop scanner-backdrop" onClick={onClose}>
      <div className="modal-panel scanner-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="scanner-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close scanner"><Icon name="close" size={16} /></button>
        </div>

        {!manual && (
          <div className="scanner-view">
            <video ref={videoRef} muted playsInline />
            <div className="scanner-frame" aria-hidden="true"><span /></div>
            <p className="scanner-tip">Point your camera at the QR on the other phone</p>
          </div>
        )}
        <canvas ref={canvasRef} hidden />

        {error && <p className="field-hint field-hint--warn" role="alert">{error}</p>}

        {manual ? (
          <form onSubmit={submitManual} className="scanner-manual">
            <label className="field-label" htmlFor="scan-code">Code shown under the QR</label>
            <input id="scan-code" className="field code-input" value={code} maxLength={8} autoFocus
              autoComplete="one-time-code" inputMode="text" placeholder={manualPlaceholder}
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
            {manualHint && <p className="field-hint">{manualHint}</p>}
            <div className="modal-actions">
              {navigator.mediaDevices?.getUserMedia && (
                <button type="button" className="btn btn--ghost" onClick={() => { setManual(false); setError(""); }}>Use camera</button>
              )}
              <button className="btn btn--primary">Verify code</button>
            </div>
          </form>
        ) : (
          <div className="modal-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setManual(true)}>Type the code instead</button>
          </div>
        )}
      </div>
    </div>
  );
}
