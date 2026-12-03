// QA round (29 Nov): browser-side failures found by the QA team.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../api", () => ({
  authApi: { me: vi.fn(() => Promise.reject(Object.assign(new Error("x"), { status: 401 }))) },
  configApi: { get: vi.fn(() => Promise.resolve({ creditsPerHour: 10, serviceCategories: [], transportModes: [] })) },
}));

import { AuthProvider, useAuth } from "../context/AuthContext";
import { sget, sset } from "../utils/safeStorage";

const Who = () => { const { user } = useAuth(); return <p>{user ? `user:${user.firstName}` : "signed-out"}</p>; };

describe("A damaged saved login never blanks the app", () => {
  beforeEach(() => localStorage.clear());

  it("unreadable saved profile -> signed out, storage cleaned, no crash", () => {
    localStorage.setItem("stbct_token", "abc.def.ghi");
    localStorage.setItem("stbct_user", "{not json");
    render(<AuthProvider><Who /></AuthProvider>);
    expect(screen.getByText("signed-out")).toBeInTheDocument();
    expect(localStorage.getItem("stbct_user")).toBeNull();
    expect(localStorage.getItem("stbct_token")).toBeNull();
  });

  it("a profile without its token is not trusted", () => {
    localStorage.setItem("stbct_user", JSON.stringify({ firstName: "Asha" }));
    render(<AuthProvider><Who /></AuthProvider>);
    expect(screen.getByText("signed-out")).toBeInTheDocument();
  });

  it("a valid saved profile + token still opens straight away", () => {
    localStorage.setItem("stbct_token", "abc.def.ghi");
    localStorage.setItem("stbct_user", JSON.stringify({ firstName: "Asha" }));
    render(<AuthProvider><Who /></AuthProvider>);
    expect(screen.getByText("user:Asha")).toBeInTheDocument();
  });
});

describe("Blocked browser storage never throws", () => {
  it("sget / sset swallow SecurityError", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(sget("stbct_token")).toBeNull();
    expect(() => sset("stbct_token", "x")).not.toThrow();
    get.mockRestore(); set.mockRestore();
  });
});
