import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider, LanguageSwitch, useT } from "../i18n/LanguageContext";
import { STRINGS } from "../i18n/strings";

const Probe = () => {
  const { t } = useT();
  return <><LanguageSwitch /><p data-testid="label">{t("calc.log")}</p><p data-testid="missing">{t("only.in.english")}</p></>;
};

describe("language module", () => {
  beforeEach(() => localStorage.clear());

  it("switches labels to Hindi instantly and remembers the choice", () => {
    render(<LanguageProvider><Probe /></LanguageProvider>);
    expect(screen.getByTestId("label").textContent).toBe("Log activity");
    fireEvent.click(screen.getByRole("button", { name: "हिं" }));
    expect(screen.getByTestId("label").textContent).toBe("गतिविधि दर्ज करें");
    expect(document.documentElement.lang).toBe("hi-IN");
    expect(localStorage.getItem("cc_lang")).toBe("hi");
  });

  it("falls back to English / the key, never blank", () => {
    render(<LanguageProvider><Probe /></LanguageProvider>);
    expect(screen.getByTestId("missing").textContent).toBe("only.in.english");
  });

  it("every English key has a Hindi translation", () => {
    const missing = Object.keys(STRINGS.en).filter((k) => !STRINGS.hi[k]);
    expect(missing).toEqual([]);
  });
});
