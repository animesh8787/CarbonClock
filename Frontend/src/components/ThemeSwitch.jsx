import Icon from "./Icon";
import { setPref, useResolvedTheme, useThemePref, THEMES } from "../utils/theme";

const LABEL = { system: "Auto", light: "Light", dark: "Dark" };

/** Three-way segmented control: follow the device, always light, always dark. */
export default function ThemeSwitch({ className = "" }) {
  const pref = useThemePref();
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (THEMES.indexOf(pref) + step + THEMES.length) % THEMES.length;
    setPref(THEMES[i]);
    e.currentTarget.parentElement.children[i].focus();
  };
  return (
    <div className={`theme-switch ${className}`} role="radiogroup" aria-label="Appearance">
      {THEMES.map((t) => (
        <button key={t} type="button" role="radio" aria-checked={pref === t} tabIndex={pref === t ? 0 : -1}
          className={pref === t ? "is-on" : ""} onClick={() => setPref(t)} onKeyDown={onKey}>
          {LABEL[t]}
        </button>
      ))}
    </div>
  );
}

/** One-tap light/dark flip for the desktop top bar. */
export function ThemeToggle({ className = "" }) {
  const theme = useResolvedTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className={`nav-icon-btn ${className}`} onClick={() => setPref(next)}
      aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
    </button>
  );
}
