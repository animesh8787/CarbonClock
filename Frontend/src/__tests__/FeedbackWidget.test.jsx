import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const { submit, toast } = vi.hoisted(() => ({
  submit: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));
vi.mock("../api", () => ({ feedbackApi: { submit: (...a) => submit(...a) } }));
vi.mock("react-hot-toast", () => ({ default: toast }));

import FeedbackWidget from "../components/FeedbackWidget";

const open = async () => {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={["/calculator"]}><FeedbackWidget /></MemoryRouter>);
  await user.click(screen.getByRole("button", { name: /send feedback/i }));
  return user;
};

beforeEach(() => { submit.mockReset().mockResolvedValue({}); toast.error.mockReset(); toast.success.mockReset(); });

describe("FeedbackWidget", () => {
  it("is closed until the floating button is pressed", () => {
    render(<MemoryRouter><FeedbackWidget /></MemoryRouter>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("will not send without a star rating", async () => {
    const user = await open();
    await user.click(document.querySelector("form button.btn--primary"));
    expect(submit).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it("sends rating, category, message and the current page, then closes", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "4 stars" }));
    await user.click(screen.getByRole("button", { name: /problem/i }));
    await user.type(screen.getByPlaceholderText(/what worked/i), "Chart is slow");
    await user.click(document.querySelector("form button.btn--primary"));
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ rating: 4, category: "bug", message: "Chart is slow", page: "/calculator" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalled();
  });

  it("closes on Escape", async () => {
    const user = await open();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the dialog open and shows the server error if sending fails", async () => {
    submit.mockRejectedValue(new Error("Too many requests"));
    const user = await open();
    await user.click(screen.getByRole("button", { name: "5 stars" }));
    await user.click(document.querySelector("form button.btn--primary"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Too many requests"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
