import { useEffect, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { creditApi } from "../api";
import { fmtIstTime } from "../utils/format";
import { onDataChanged } from "../utils/appEvents";

/** Passbook-style statement of every credit movement (append-only ledger). */
const KIND = {
  welcome: ["gift", "Welcome credits"],
  hold: ["lock", "Reserved for exchange"],
  release: ["refund", "Reservation returned"],
  pay: ["pay", "Paid"],
  earn: ["earn", "Earned"],
  adjust: ["adjust", "Adjustment"],
};

/** A payment comes out of the reservation, not the spendable balance, so its
 *  spendable change is 0 (or the unused part that came back). Show what was
 *  actually paid instead of a confusing "0". */
export const amountOf = (e) => {
  const held = Number(e.heldDelta) || 0;
  const delta = Number(e.delta) || 0;
  if (e.kind === "pay" && held < 0) {
    const paid = -held - delta;
    return { text: `−${paid}`, cls: "is-out", note: `from reserved${delta > 0 ? ` · ${delta} returned` : ""} · ` };
  }
  if (e.kind === "hold" && held > 0 && delta === 0) return { text: `−${held}`, cls: "is-out", note: "reserved · " };
  return { text: `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta)}`, cls: delta > 0 ? "is-in" : delta < 0 ? "is-out" : "", note: "" };
};

export default function CreditStatement() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = () => creditApi.statement().then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); return onDataChanged(load); }, []);

  if (error) return <p className="field-hint field-hint--warn">{error}</p>;
  if (!data) return <p className="field-hint">Loading statement…</p>;

  return (
    <div className="statement">
      <div className="statement-head">
        <div><span>Spendable</span><strong>{data.credits}</strong></div>
        <div><span>Reserved (escrow)</span><strong>{data.heldCredits}</strong></div>
        <div><span>Total</span><strong>{data.credits + data.heldCredits}</strong></div>
      </div>
      <p className="field-hint">
        When someone accepts your request, the credits are reserved so you can't double-book and they're guaranteed payment.
        You pay only for the measured time; the rest comes straight back. Disputed credits stay frozen until resolved.
      </p>
      {data.entries.length === 0 ? (
        <p className="field-hint">No credit movements yet.</p>
      ) : (
        <ul className="statement-list">
          {data.entries.map((e) => {
            const [icon, label] = KIND[e.kind] || ["info", e.kind];
            const amt = amountOf(e);
            const who = e.counterparty ? ` · ${e.counterparty.firstName} ${e.counterparty.lastName}` : "";
            return (
              <li key={e._id}>
                <IconTile name={icon} size={16} className="statement-icon" />
                <div className="statement-main">
                  <strong>{label}{who}</strong>
                  <span>{e.note} · {fmtIstTime(e.createdAt)}</span>
                </div>
                <div className={`statement-amt ${amt.cls}`}>
                  {amt.text}
                  <small>{amt.note}bal {e.balanceAfter}</small>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
