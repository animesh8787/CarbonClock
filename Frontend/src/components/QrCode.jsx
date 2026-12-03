import { useEffect, useRef } from "react";
import QRCode from "qrcode";

/**
 * Renders any text as a QR image on a canvas (no network, no external
 * service). High error-correction so it still scans from a cracked or
 * dim phone screen.
 */
export default function QrCode({ text, size = 240, label }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || !text) return;
    QRCode.toCanvas(ref.current, text, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1e280d", light: "#f6f7ee" },
    }).catch(() => {});
  }, [text, size]);

  return (
    <figure className="qr-figure">
      <canvas ref={ref} width={size} height={size} role="img" aria-label={label || "QR code"} />
      {label && <figcaption>{label}</figcaption>}
    </figure>
  );
}
