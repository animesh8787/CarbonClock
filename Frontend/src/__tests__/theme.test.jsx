import { render, screen, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { getPref, setPref, resolveTheme, applyTheme } from "../utils/theme";
import ThemeSwitch from "../components/ThemeSwitch";

let systemDark = false;
window.matchMedia = (q) => ({ get matches() { return systemDark; }, media: q, addEventListener() {}, removeEventListener() {} });
const theme = () => document.documentElement.dataset.theme;

describe("theme", () => {
  beforeEach(() => { localStorage.clear(); systemDark = false; });

  it("follows the device until the person picks one", () => {
    expect(getPref()).toBe("system");
    systemDark = true;
    applyTheme();
    expect(theme()).toBe("dark");
    setPref("light");
    expect(theme()).toBe("light");
    expect(resolveTheme()).toBe("light");
  });

  it("treats a damaged saved value as automatic", () => {
    localStorage.setItem("cc-theme", "purple");
    expect(getPref()).toBe("system");
    setPref("nonsense");
    expect(getPref()).toBe("system");
  });

  it("the switch changes the theme by click and by arrow key", () => {
    render(<ThemeSwitch />);
    act(() => { fireEvent.click(screen.getByRole("radio", { name: "Dark" })); });
    expect(theme()).toBe("dark");
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    act(() => { fireEvent.keyDown(screen.getByRole("radio", { name: "Dark" }), { key: "ArrowRight" }); });
    expect(getPref()).toBe("system");
  });
});
