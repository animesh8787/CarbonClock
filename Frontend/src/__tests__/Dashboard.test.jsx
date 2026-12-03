import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// AppShell pulls in GSAP/PillNav; the dashboard's own logic is what we test.
vi.mock("../components/AppShell", () => ({ default: ({ children }) => <div data-testid="shell">{children}</div> }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ user: { firstName: "Asha", lastName: "K", email: "a@k.in", credits: 30 } }) }));
vi.mock("react-hot-toast", () => ({ default: { error: vi.fn(), success: vi.fn() } }));

const summary = vi.fn();
const challenges = vi.fn();
vi.mock("../api", () => ({
  carbonApi: {
    summary: (...a) => summary(...a),
    compare: () => Promise.resolve({ metric: "emissions", betterIs: "lower", months: ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"],
      circle: { name: "Hostel C", members: 2 }, average: [1, 2, 1, 2, 1, 2], myRank: 1,
      people: [{ id: "1", name: "You", isMe: true, values: [1, 1, 1, 1, 1, 1], total: 6, rank: 1 }, { id: "2", name: "Ravi K", isMe: false, values: [2, 2, 2, 2, 2, 2], total: 12, rank: 2 }] }),
  },
  challengeApi: { get: (...a) => challenges(...a) },
}));

import Dashboard from "../components/Dashboard";

const payload = (over = {}) => ({
  user: { id: "1", name: "Asha K", email: "a@k.in", region: "IN-PB" },
  credits: 30, hours: 3, points: 120, badge: { label: "Sprout" }, badges: [],
  savedKg: 10, emissionsKg: 78, treesEquivalent: 0, activityCount: 3, completedTransactions: 2,
  byDomain: [{ domain: "transportation", emissionsKg: 50, savedKg: 5 }],
  series: {
    months: Array(12).fill("m"), cumulativeSavedKg: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10],
    monthlyEmissionsKg: Array(12).fill(5), monthlyCredits: Array(12).fill(1),
  },
  ...over,
});

const mount = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);

beforeEach(() => {
  summary.mockReset();
  challenges.mockReset().mockResolvedValue({ weekKey: "2026-W48", daysLeft: 3, challenges: [] });
});

describe("Dashboard", () => {
  it("REGRESSION: renders the loading state without crashing while data is still null", () => {
    // This is the exact failure users hit: the loading branch read data.savedKg on null.
    summary.mockReturnValue(new Promise(() => {})); // never resolves
    expect(() => mount()).not.toThrow();
    expect(screen.getByText(/Sustainability Stats/i)).toBeInTheDocument();
  });

  it("shows the user's stats and the carbon banner once data arrives", async () => {
    summary.mockResolvedValue(payload());
    mount();
    await waitFor(() => expect(screen.getByText("Asha K")).toBeInTheDocument());
    expect(screen.getByText(/credits held/i)).toBeInTheDocument();
    expect(screen.getByText(/exchanges/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Time Credits/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Sprout/i).length).toBeGreaterThan(0);
  });

  it("survives a partial payload (missing series / badge / byDomain)", async () => {
    summary.mockResolvedValue(payload({ series: undefined, badge: undefined, byDomain: undefined }));
    mount();
    await waitFor(() => expect(screen.getAllByText(/Time Credits/i)[0]).toBeInTheDocument());
  });

  it("shows a friendly empty state for a brand-new user", async () => {
    summary.mockResolvedValue(payload({ activityCount: 0, savedKg: 0 }));
    mount();
    await waitFor(() => expect(screen.getByText(/waiting for data/i)).toBeInTheDocument());
  });

  it("shows an error panel with a retry when the API fails, not a blank page", async () => {
    summary.mockRejectedValue(new Error("Network down"));
    mount();
    await waitFor(() => expect(screen.getByText(/Could not load your dashboard/i)).toBeInTheDocument());
    expect(screen.getByText("Network down")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("a failing challenges call never breaks the dashboard", async () => {
    summary.mockResolvedValue(payload());
    challenges.mockRejectedValue(new Error("boom"));
    mount();
    await waitFor(() => expect(screen.getAllByText(/Time Credits/i)[0]).toBeInTheDocument());
  });

  it("renders this week's challenges with progress", async () => {
    summary.mockResolvedValue(payload());
    challenges.mockResolvedValue({
      weekKey: "2026-W48", daysLeft: 1,
      challenges: [{ id: "save_five_kg", icon: "🌱", title: "Save 5 kg CO₂", description: "d", progress: 2, target: 5, pointsReward: 20, isComplete: false, category: "carbon" }],
    });
    mount();
    await waitFor(() => expect(screen.getByText("Save 5 kg CO₂")).toBeInTheDocument());
    expect(screen.getByText(/1 day left/)).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 5/)).toBeInTheDocument();
  });
});
