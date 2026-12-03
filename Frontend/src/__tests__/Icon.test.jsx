import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import Icon, { IconTile } from "../components/Icon";

describe("Icon", () => {
  it("renders an SVG line icon, hidden from screen readers by default", () => {
    const { container } = render(<Icon name="transportation" />);
    const svg = container.querySelector("svg");
    expect(svg).toBeTruthy();
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
  it("maps emoji still sent by the API to an icon instead of printing the emoji", () => {
    const { container } = render(<IconTile emoji="🚌" />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("svg")).toBeTruthy();
  });
  it("falls back to a neutral icon for unknown names, never crashes", () => {
    const { container } = render(<Icon name="does-not-exist" />);
    expect(container.querySelector("svg")).toBeTruthy();
  });
  it("labelled icons are announced", () => {
    const { getByRole } = render(<Icon name="check" label="read from photo" />);
    expect(getByRole("img", { name: "read from photo" })).toBeTruthy();
  });
});
