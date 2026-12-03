import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ErrorBoundary from "../components/ErrorBoundary";

const Bomb = () => { throw new Error("kaboom"); };

describe("ErrorBoundary", () => {
  it("turns a render crash into a recoverable screen instead of a white page", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MemoryRouter><ErrorBoundary><Bomb /></ErrorBoundary></MemoryRouter>);
    expect(screen.getByText(/Something went wrong/i)).toBeInTheDocument();
    expect(screen.getByText(/kaboom/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    spy.mockRestore();
  });
  it("renders children normally when nothing is wrong", () => {
    render(<MemoryRouter><ErrorBoundary><p>all good</p></ErrorBoundary></MemoryRouter>);
    expect(screen.getByText("all good")).toBeInTheDocument();
  });
});
