import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { STRINGS, LANGUAGES } from "./strings";

/**
 * Language module. Pick a language once (top bar, More sheet or Profile) and
 * every translated label switches instantly - no reload. The choice is kept
 * on this device. English is the fallback for any missing translation.
 */
const KEY = "cc_lang";
// Default (no provider): English, so components never show raw keys
const LanguageContext = createContext({
  lang: "en",
  t: (k) => STRINGS.en[k] ?? k,
  setLang: () => {},
  languages: LANGUAGES,
});

const initial = () => {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && STRINGS[saved]) return saved;
  } catch { /* storage blocked */ }
  return "en";
};

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(initial);

  useEffect(() => {
    document.documentElement.lang = lang === "hi" ? "hi-IN" : "en-IN";
    document.documentElement.dataset.lang = lang;
  }, [lang]);

  const setLang = useCallback((l) => {
    if (!STRINGS[l]) return;
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  }, []);

  const t = useCallback(
    (key, vars) => {
      let s = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
      return s;
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t, languages: LANGUAGES }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useT = () => useContext(LanguageContext);

/** Compact EN / हिं toggle used in the top bar, More sheet and auth pages. */
export function LanguageSwitch({ className = "" }) {
  const { lang, setLang, languages } = useT();
  return (
    <div className={`lang-switch ${className}`} role="group" aria-label="Language / भाषा">
      {languages.map((l) => (
        <button key={l.code} type="button" className={lang === l.code ? "is-on" : ""} aria-pressed={lang === l.code}
          onClick={() => setLang(l.code)} title={l.label} lang={l.code}>
          {l.short}
        </button>
      ))}
    </div>
  );
}
