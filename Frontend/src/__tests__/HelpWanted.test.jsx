import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

vi.mock("../context/AuthContext", () => ({ useAuth: () => ({
  user: { id: "me", credits: 50 }, refreshUser: vi.fn(),
  config: { creditsPerHour: 10, serviceCategories: [{ key: "home_repair", label: "Home repair" }] },
}) }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("react-hot-toast", () => ({ default: toast }));
const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), accept: vi.fn(), cancel: vi.fn() }));
vi.mock("../api", () => ({ helpApi: api }));

import HelpWanted from "../components/HelpWanted";

const open = { id: "p1", title: "Fix my cycle", category: "home_repair", hours: 1, credits: 10, status: "OPEN",
  deadline: new Date(Date.now() + 5 * 3600000).toISOString(), owner: { name: "Ravi I" }, fromExtended: true };

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  toast.error.mockReset(); toast.success.mockReset();
  api.list.mockResolvedValue({ open: [open], mine: [{ ...open, id: "m1", title: "My own ask", isMine: true, takenBy: { name: "Asha V", reliability: { label: "92% reliable" } }, status: "TAKEN" }] });
});

describe("Ask for help", () => {
  it("shows friends' requests with the deadline and a friend-of-a-friend badge, and my own with who took it", async () => {
    render(<HelpWanted />);
    expect(await screen.findByText("Fix my cycle")).toBeInTheDocument();
    expect(screen.getByText(/due in 5 h/)).toBeInTheDocument();
    expect(screen.getByText("friend of a friend")).toBeInTheDocument();
    expect(screen.getByText(/taken by Asha V \(92% reliable\)/)).toBeInTheDocument();
  });

  it("a double tap on 'I can help' sends exactly one claim", async () => {
    let resolve; api.accept.mockReturnValue(new Promise((r) => { resolve = r; }));
    const onTaken = vi.fn();
    render(<HelpWanted onTaken={onTaken} />);
    const btn = await screen.findByRole("button", { name: "I can help" });
    fireEvent.click(btn); fireEvent.click(btn);
    resolve({ message: "It's yours" });
    await waitFor(() => expect(onTaken).toHaveBeenCalled());
    expect(api.accept).toHaveBeenCalledTimes(1);
  });

  it("won't post without a title and category", async () => {
    render(<HelpWanted />);
    await screen.findByText("Fix my cycle");
    fireEvent.click(screen.getByRole("button", { name: "Post request" }));
    expect(api.create).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });
});
