import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { adminApi } from "../api";
import { fmtIstTime } from "../utils/format";

/** Admin: disputed exchanges. Credits stay frozen in escrow until resolved here
 *  (or auto-refunded after 14 days), so neither side can walk off with them. */
export default function DisputeDesk() {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = () => adminApi.disputes().then(setRows).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const resolve = async (t, outcome) => {
    try {
      setBusy(t._id);
      const r = await adminApi.resolve(t._id, outcome, outcome === "refund" ? "Refunded by admin" : "Paid by admin");
      toast.success(r.message);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(null); }
  };

  return (
    <section className="panel" style={{ marginTop: 20 }}>
      <p className="panel-title">Dispute desk {rows?.length ? `(${rows.length})` : ""}</p>
      {!rows ? <p className="field-hint">Loading…</p> : rows.length === 0 ? (
        <p className="field-hint">No open disputes. Credits in disputed exchanges stay frozen until resolved here, and are refunded automatically after 14 days.</p>
      ) : (
        <div className="row-list">
          {rows.map((t) => (
            <article key={t._id} className="row">
              <div className="row-main">
                <p className="row-title">{t.listing?.title || t.category} <span className="chip chip--red">{t.escrow?.amount || t.credits} credits frozen</span></p>
                <p className="row-meta">
                  {t.provider?.firstName} {t.provider?.lastName} → {t.receiver?.firstName} {t.receiver?.lastName} · {t.hours} h ·
                  proof: {t.proof?.level || "none"}{t.proof?.measuredMinutes != null ? ` (${t.proof.measuredMinutes} min measured)` : ""} · {fmtIstTime(t.updatedAt)}
                </p>
                <p className="row-note">“{t.disputeReason}”</p>
              </div>
              <div className="row-actions">
                <button className="btn btn--ghost btn--sm" disabled={busy === t._id} onClick={() => resolve(t, "refund")}>Refund requester</button>
                <button className="btn btn--primary btn--sm" disabled={busy === t._id} onClick={() => resolve(t, "pay")}>Pay provider</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
