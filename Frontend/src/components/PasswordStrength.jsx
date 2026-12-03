import { PASSWORD_RULES, passwordStrength } from "../utils/passwordPolicy";
import Icon from "./Icon";

const LABELS = ["Too weak", "Weak", "Fair", "Strong", "Excellent"];

/**
 * Live password requirements + strength meter.
 *
 * Shown as the user types rather than only on submit, because making someone
 * guess what a form wants and punishing them afterwards is the single most
 * common cause of signup abandonment. Every rule mirrors the server-side
 * policy in utils/passwordPolicy.js exactly - the server is still
 * authoritative, this is purely feedback.
 */
export default function PasswordStrength({ password = "" }) {
  if (!password) return null;

  const score = passwordStrength(password);

  return (
    <div className="pw-meter">
      <div className="pw-meter-bars" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`pw-meter-bar${i < score ? ` is-on lvl-${score}` : ""}`} />
        ))}
      </div>
      <p className={`pw-meter-label lvl-${score}`}>{LABELS[score]}</p>

      <ul className="pw-rules">
        {PASSWORD_RULES.map((rule) => {
          const passed = rule.test(password);
          return (
            <li key={rule.id} className={passed ? "is-met" : ""}>
              <span className="pw-rule-mark" aria-hidden="true">{passed ? <Icon name="check" size={13} /> : <span className="pw-rule-dot" />}</span>
              {rule.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
