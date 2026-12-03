import { useRef, useState } from "react";
import Icon, { IconTile } from "./Icon";
import toast from "react-hot-toast";
import { parseElectricityBill, parseTransitTicket } from "../utils/docParsers";
import { useT } from "../i18n/LanguageContext";

/**
 * Photo -> numbers. "Scan bill" / "Scan ticket" opens the phone camera (or a
 * file picker on a laptop), reads the text ON THE DEVICE, and shows what it
 * found as editable fields. The user always confirms; anything they change is
 * marked as edited (self-reported) so the server knows what was really read.
 */
const BILL_FIELDS = [
  ["units", "Units (kWh)", "number"],
  ["days", "Billing days", "number"],
  ["consumerNo", "Consumer / account no.", "text"],
  ["billDate", "Bill date", "date"],
];
const TICKET_FIELDS = [
  ["operator", "Operator", "text"],
  ["ticketNo", "Ticket no.", "text"],
  ["date", "Date", "date"],
  ["fare", "Fare (₹)", "number"],
];

export default function DocScanner({ kind, onConfirm, compact = false }) {
  const inputRef = useRef(null);
  const { t } = useT();
  const [stage, setStage] = useState("idle"); // idle | reading | review
  const [progress, setProgress] = useState(0);
  const [fields, setFields] = useState({});
  const [original, setOriginal] = useState({});
  const [meta, setMeta] = useState({});
  const isBill = kind === "bill";
  const spec = isBill ? BILL_FIELDS : TICKET_FIELDS;

  const pick = () => inputRef.current?.click();

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setStage("reading");
    setProgress(0);
    try {
      const { readText, fileHash } = await import("../utils/ocr");
      const [{ text, confidence }, imageHash] = await Promise.all([
        readText(file, (m) => m?.status === "recognizing text" && setProgress(Math.round((m.progress || 0) * 100))),
        fileHash(file),
      ]);
      const parsed = isBill ? parseElectricityBill(text) : parseTransitTicket(text);
      const found = Object.fromEntries(spec.map(([k]) => [k, parsed[k] ?? ""]));
      setFields(found);
      setOriginal(found);
      setMeta({ ...parsed, imageHash, ocrConfidence: confidence });
      setStage("review");
      const got = spec.filter(([k]) => parsed[k] !== undefined && parsed[k] !== null && parsed[k] !== "").length;
      if (got === 0) toast("Couldn't read this clearly — fill in the fields, or retake the photo in good light, flat and in focus.", { icon: <Icon name="camera" />, duration: 7000 });
      else toast.success(`Read ${got} of ${spec.length} fields — please check them`);
    } catch (err) {
      setStage("idle");
      toast.error(err.message || "Couldn't read that photo.");
    }
  };

  const confirm = () => {
    const edited = spec.some(([k]) => String(fields[k] ?? "") !== String(original[k] ?? ""));
    const out = { ...meta, ...fields, kind, edited };
    if (isBill && !(Number(out.units) > 0)) return toast.error("Enter the units (kWh) from the bill.");
    if (!isBill && !out.ticketNo && !out.imageHash) return toast.error("Enter the ticket number.");
    onConfirm(out);
    setStage("idle");
  };

  return (
    <div className={`doc-scanner ${compact ? "doc-scanner--compact" : ""}`}>
      <input ref={inputRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />

      {stage === "idle" && (
        <button type="button" className="btn btn--ghost btn--full doc-scan-btn" onClick={pick}>
          <IconTile name={isBill ? "bill" : "ticket"} size={20} />
          {isBill ? t("calc.scanBill") : t("calc.scanTicket")}
        </button>
      )}

      {stage === "reading" && (
        <div className="doc-reading" role="status">
          <div className="doc-progress"><span style={{ width: `${Math.max(6, progress)}%` }} /></div>
          <p className="field-hint">Reading on your phone… {progress ? `${progress}%` : "starting"} (the photo is not uploaded)</p>
        </div>
      )}

      {stage === "review" && (
        <div className="doc-review">
          <p className="doc-review-head">
            {isBill
              ? meta.discom ? `${meta.discom} bill detected` : "Check the values read from your bill"
              : meta.operator ? `${meta.operator} ticket detected` : "Check the values read from your ticket"}
          </p>
          <div className="doc-fields">
            {spec.map(([k, label, type]) => (
              <label key={k} className="doc-field">
                <span>{label}{String(original[k] ?? "") !== "" && String(fields[k]) === String(original[k]) ? <Icon name="check" size={13} className="ic--ok" label="read from photo" /> : null}</span>
                <input className="field" type={type} value={fields[k] ?? ""} inputMode={type === "number" ? "decimal" : undefined}
                  onChange={(e) => setFields((f) => ({ ...f, [k]: e.target.value }))} />
              </label>
            ))}
          </div>
          {isBill && Number(fields.units) > 0 && Number(fields.days) > 0 && (
            <p className="field-hint field-hint--accent">
              ≈ {(fields.units / fields.days).toFixed(1)} kWh per day{meta.readingDiff ? ` · meter readings agree (${meta.readingDiff} units)` : ""}
            </p>
          )}
          <p className="field-hint">Values you change are saved as self-reported; values read from the photo count as verified.</p>
          <div className="trip-actions">
            <button type="button" className="btn btn--primary" onClick={confirm}>{t("calc.useValues")}</button>
            <button type="button" className="btn btn--ghost" onClick={pick}>{t("calc.retake")}</button>
            <button type="button" className="btn btn--ghost" onClick={() => setStage("idle")}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
