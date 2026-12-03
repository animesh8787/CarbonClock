import { useEffect, useState } from "react";
import Icon, { IconTile } from "./Icon";
import { useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { feedbackApi } from "../api";
import { onOpenFeedback } from "../utils/appEvents";

const CATEGORIES = [
  { key: "idea", label: "Idea", icon: "idea" },
  { key: "bug", label: "Problem", icon: "bug" },
  { key: "praise", label: "Praise", icon: "heart" },
  { key: "other", label: "Other", icon: "chat" },
];

/**
 * Floating feedback button shown on every authenticated page.
 * Implements the proposal's "feedback is collected from users to improve
 * system functionality" (Objective 5 / Method §9). Submissions go to
 * POST /feedback and are reviewed on the admin analytics page.
 */
export default function FeedbackWidget() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [category, setCategory] = useState("idea");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => onOpenFeedback(() => setOpen(true)), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const reset = () => { setRating(0); setHover(0); setCategory("idea"); setMessage(""); };

  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return toast.error("Please pick a star rating first.");
    setBusy(true);
    try {
      await feedbackApi.submit({ rating, category, message, page: location.pathname });
      toast.success("Thank you — your feedback was sent.");
      reset();
      setOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="feedback-fab" onClick={() => setOpen(true)} aria-label="Send feedback">
        <Icon name="chat" size={18} /><span className="fab-label"> Feedback</span>
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <form className="modal-panel" onClick={(e) => e.stopPropagation()} onSubmit={submit}
            role="dialog" aria-modal="true" aria-label="Send feedback">
            <h3>How is CarbonClock working for you?</h3>
            <p className="field-hint" style={{ marginTop: 0 }}>
              Your feedback goes straight to the team and shapes what we improve next.
            </p>

            <label className="field-label">Overall experience</label>
            <div className="star-row" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button type="button" key={n}
                  className={`star${(hover || rating) >= n ? " is-on" : ""}`}
                  onMouseEnter={() => setHover(n)} onClick={() => setRating(n)}
                  aria-label={`${n} star${n > 1 ? "s" : ""}`} aria-pressed={rating === n}><Icon name="star" size={22} fill="currentColor" /></button>
              ))}
            </div>

            <label className="field-label">What is it about?</label>
            <div className="chip-row">
              {CATEGORIES.map((c) => (
                <button type="button" key={c.key}
                  className={`chip${category === c.key ? " is-on" : ""}`}
                  onClick={() => setCategory(c.key)}><Icon name={c.icon} size={14} /> {c.label}</button>
              ))}
            </div>

            <label className="field-label">Tell us more (optional)</label>
            <textarea className="field" rows={4} maxLength={2000} value={message}
              placeholder="What worked, what confused you, what would you add?"
              onChange={(e) => setMessage(e.target.value)} />

            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn--primary" disabled={busy}>{busy ? "Sending…" : "Send feedback"}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
