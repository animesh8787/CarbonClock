import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

let auth = { isAuthed: false, loading: false, user: null };
vi.mock("../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../components/BootScreen", () => ({ default: () => <div>booting</div> }));

import ProtectedRoute from "../routes/ProtectedRoute";
import AdminRoute from "../routes/AdminRoute";
import GuestRoute from "../routes/GuestRoute";
import HomeRoute from "../routes/HomeRoute";

const tree = (path, guard) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/login" element={<div>login page</div>} />
      <Route path="/dashboard" element={<div>dashboard page</div>} />
      <Route path="/secret" element={guard(<div>secret content</div>)} />
    </Routes>
  </MemoryRouter>
);

describe("route guards", () => {
  it("anonymous visitors are sent to /login", () => {
    auth = { isAuthed: false, loading: false, user: null };
    tree("/secret", (c) => <ProtectedRoute>{c}</ProtectedRoute>);
    expect(screen.getByText("login page")).toBeInTheDocument();
  });
  it("signed-in users see the page", () => {
    auth = { isAuthed: true, loading: false, user: { isAdmin: false } };
    tree("/secret", (c) => <ProtectedRoute>{c}</ProtectedRoute>);
    expect(screen.getByText("secret content")).toBeInTheDocument();
  });
  it("shows the branded loader (not a redirect) while the session is resolving", () => {
    auth = { isAuthed: false, loading: true, user: null };
    tree("/secret", (c) => <ProtectedRoute>{c}</ProtectedRoute>);
    expect(screen.getByText("booting")).toBeInTheDocument();
  });
  it("non-admins are bounced from admin pages to the dashboard", () => {
    auth = { isAuthed: true, loading: false, user: { isAdmin: false } };
    tree("/secret", (c) => <AdminRoute>{c}</AdminRoute>);
    expect(screen.getByText("dashboard page")).toBeInTheDocument();
  });
  it("admins can open admin pages", () => {
    auth = { isAuthed: true, loading: false, user: { isAdmin: true } };
    tree("/secret", (c) => <AdminRoute>{c}</AdminRoute>);
    expect(screen.getByText("secret content")).toBeInTheDocument();
  });

  it("the site root shows the landing page to visitors", () => {
    auth = { isAuthed: false, loading: false, user: null };
    tree("/secret", (c) => <HomeRoute>{c}</HomeRoute>);
    expect(screen.getByText("secret content")).toBeInTheDocument();
  });
  it("a signed-in user opening the site root goes straight to the dashboard", () => {
    auth = { isAuthed: true, loading: false, user: {} };
    tree("/secret", (c) => <HomeRoute>{c}</HomeRoute>);
    expect(screen.getByText("dashboard page")).toBeInTheDocument();
  });
  it("sign-in / sign-up pages send a signed-in user into the app", () => {
    auth = { isAuthed: true, loading: false, user: {} };
    tree("/secret", (c) => <GuestRoute>{c}</GuestRoute>);
    expect(screen.getByText("dashboard page")).toBeInTheDocument();
  });
  it("visitors can open sign-in / sign-up", () => {
    auth = { isAuthed: false, loading: false, user: null };
    tree("/secret", (c) => <GuestRoute>{c}</GuestRoute>);
    expect(screen.getByText("secret content")).toBeInTheDocument();
  });
  it("after sign-in the user returns to the exact page, including its tab", () => {
    auth = { isAuthed: false, loading: false, user: null };
    let seen;
    const Spy = () => { seen = window.__loc; return <div>login page</div>; };
    render(
      <MemoryRouter initialEntries={["/secret?tab=help"]}>
        <Routes>
          <Route path="/login" element={<LocCapture />} />
          <Route path="/secret" element={<ProtectedRoute><div>x</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("/secret?tab=help")).toBeInTheDocument();
    void Spy; void seen;
  });
});

import { useLocation } from "react-router-dom";
function LocCapture() { const l = useLocation(); return <div>{l.state?.from}</div>; }
