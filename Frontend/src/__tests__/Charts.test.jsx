import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import TrendExplorer from "../components/TrendExplorer";

vi.mock("../api", () => ({
  carbonApi: {
    compare: vi.fn((p) => Promise.resolve({
      metric: p.metric, betterIs: p.metric === "saved" ? "higher" : "lower",
      months: ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"], circle: { name: "Hostel C", members: 3 },
      average: [1, 1, 1, 1, 1, 1], myRank: 2,
      people: [
        { id: "a", name: "Asha K", isMe: false, values: [0, 0, 1, 0, 0, 1], total: 2, rank: 1 },
        { id: "me", name: "You", isMe: true, values: [1, 1, 1, 1, 1, 1], total: 6, rank: 2 },
        { id: "r", name: "Ravi S", isMe: false, values: [2, 2, 2, 2, 2, 2], total: 12, rank: 3 },
      ],
    })),
  },
}));
import CircleCompare from "../components/CircleCompare";

const months = ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const zeros = (n) => new Array(n).fill(0);
const series = {
  months, monthlyEmissionsKg: [...zeros(10), 4, 6], monthlySavedKg: [...zeros(11), 2.5], cumulativeSavedKg: [...zeros(11), 2.5],
  monthlyCredits: [...zeros(10), 10, 25],
  monthlyByDomainKg: { transportation: [...zeros(10), 3, 2], food: [...zeros(10), 1, 4], electricity: zeros(12), cooking_fuel: zeros(12), consumption: zeros(12) },
  days: Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`), dailyEmissionsKg: zeros(30), dailySavedKg: zeros(30),
  weeklyEmissionsKg: [...zeros(11), 3], weeklySavedKg: zeros(12),
};

describe("TrendExplorer", () => {
  it("opens on the range that has data, and labels the average line", () => {
    render(<TrendExplorer series={series} />);
    // only 2 months and 1 week have data -> opens on 30 days
    expect(screen.getByRole("tab", { name: /30 days/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: /12 months/ }));
    expect(screen.getByText(/average 0\.83 kg/)).toBeTruthy(); // 10 kg / 12 months
  });
  it("shows totals and switches metric, range and category stack", () => {
    render(<TrendExplorer series={series} />);
    fireEvent.click(screen.getByRole("tab", { name: /12 months/ }));
    expect(screen.getByText("10.0 kg")).toBeTruthy(); // 4 + 6 emissions total
    expect(screen.getByText("Transport")).toBeTruthy(); // legend for stacked categories
    fireEvent.click(screen.getByRole("tab", { name: /CO₂ saved/ }));
    expect(screen.getByText("2.50 kg")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /30 days/ }));
    expect(screen.getByText(/Nothing here yet/)).toBeTruthy(); // empty range has a friendly state, not a blank chart
    fireEvent.click(screen.getByRole("tab", { name: /Time credits/ }));
    expect(screen.getByText("25 cr")).toBeTruthy(); // 10 + 15 earned per month
  });
  it("a legend chip toggles its category off", () => {
    render(<TrendExplorer series={series} />);
    fireEvent.click(screen.getByRole("tab", { name: /12 months/ }));
    const chip = screen.getByRole("button", { name: /Food/ });
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("5.00 kg")).toBeTruthy(); // transport only: 3 + 2
  });
  it("on a phone draws a narrower chart with fewer dates, newest included", () => {
    window.matchMedia = () => ({ matches: true });
    const { container } = render(<TrendExplorer series={series} />);
    fireEvent.click(screen.getByRole("tab", { name: /12 months/ }));
    expect(container.querySelector(".trend-plot svg").getAttribute("viewBox")).toBe("0 0 340 246");
    const dates = [...container.querySelectorAll(".axis-label")].map((e) => e.textContent);
    expect(dates).toEqual(["Feb ’26", "May ’26", "Aug ’26", "Nov ’26"]);
    delete window.matchMedia;
  });
  it("never crashes on an empty / partial series", () => {
    render(<TrendExplorer series={{}} />);
    expect(screen.getByText(/Nothing here yet/)).toBeTruthy();
  });
});

describe("CircleCompare", () => {
  it("ranks the circle, lets you add a friend's line and switch metric", async () => {
    const { container } = render(<MemoryRouter><CircleCompare /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("Hostel C")).toBeTruthy());
    expect(container.querySelectorAll(".rank-bars li").length).toBe(3);
    expect(container.querySelector(".rank-bars li.is-me .rank-no").textContent).toBe("2");
    const before = container.querySelectorAll(".cmp-line").length;
    fireEvent.click(screen.getByRole("button", { name: /Ravi S/ }));
    expect(container.querySelectorAll(".cmp-line").length).toBe(before + 1);
    fireEvent.click(screen.getByRole("tab", { name: /CO₂ saved/ }));
    await waitFor(() => expect(screen.getByText(/more is better/)).toBeTruthy());
  });
});
