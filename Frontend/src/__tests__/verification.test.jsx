import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { summariseTrace, getRecorder } from "../utils/geo";
import MeasureExplainer from "../components/MeasureExplainer";

const line = (kmh, minutes) =>
  Array.from({ length: (minutes * 60) / 10 + 1 }, (_, i) => ({
    lat: 30.34 + (i * (kmh * 1000) / 360) / 111320, lng: 76.38, t: 1e12 + i * 10000, acc: 10,
  }));

describe("GPS trace preview (mirrors the server's rules)", () => {
  it("measures a 12 km bus ride at 24 km/h", () => {
    const s = summariseTrace(line(24, 30));
    expect(s.km).toBeGreaterThan(11.8);
    expect(s.km).toBeLessThan(12.2);
    expect(Math.round(s.kmh)).toBe(24);
  });
  it("ignores teleport jumps", () => {
    const pts = line(20, 5);
    pts[10] = { ...pts[10], lat: pts[10].lat + 0.5 };
    expect(summariseTrace(pts).km).toBeLessThan(3);
  });
});

describe("TripRecorder survives page changes", () => {
  beforeEach(() => localStorage.clear());
  it("keeps points in localStorage and resumes them under the same key", () => {
    const watch = vi.fn(() => 7);
    vi.stubGlobal("navigator", { ...navigator, geolocation: { watchPosition: watch, clearWatch: vi.fn() } });
    const rec = getRecorder("t1");
    rec.start();
    rec.points.push({ lat: 1, lng: 1, t: 1, acc: 5 });
    rec._persist();
    const saved = JSON.parse(localStorage.getItem("cc_trip_t1"));
    expect(saved.running).toBe(true);
    expect(saved.points).toHaveLength(1);
    expect(watch).toHaveBeenCalled();
    rec.reset();
    expect(localStorage.getItem("cc_trip_t1")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("“How this is measured” panel", () => {
  it("shows the electricity formula with the CEA factor", () => {
    render(<MeasureExplainer domain="electricity" gridFactor={675} />);
    expect(screen.getByText(/× 675 g CO₂e\/kWh/)).toBeInTheDocument();
    expect(screen.getByText(/Central Electricity Authority/)).toBeInTheDocument();
  });
  it("lists the verification ladder for transport", () => {
    render(<MeasureExplainer domain="transportation" mode="public_transit" factors={{ public_transit: 96 }} />);
    expect(screen.getByText("GPS verified")).toBeInTheDocument();
    expect(screen.getByText("96 g/km")).toBeInTheDocument();
  });
});
