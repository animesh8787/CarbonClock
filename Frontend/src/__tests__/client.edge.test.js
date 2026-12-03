// API client, GPS recorder and service worker edges. Tests named BUG-xx assert
// the CORRECT behaviour, so they fail until the product code is fixed.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import axiosClient, { deviceId } from "../api/axiosClient";
import { TripRecorder, summariseTrace } from "../utils/geo";

const fail = (status, data) => (config) => {
  const err = new Error("x");
  err.config = config;
  if (status) err.response = { status, data, config };
  return Promise.reject(err);
};

/** Sends one request against a scripted server and reports how many attempts it made. */
const attempts = async (adapter, config) => {
  let n = 0;
  vi.useFakeTimers();
  const p = axiosClient({ url: "/x", ...config, adapter: (c) => { n++; return adapter(c); } }).then(() => null, (e) => e);
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  return { n, err: await p };
};

beforeEach(() => localStorage.clear());
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("API client", () => {
  it("retries safe requests 3 times on network errors and 502/503/504 only", async () => {
    for (const s of [undefined, 502, 503, 504]) expect((await attempts(fail(s), { method: "get" })).n).toBe(4);
    for (const s of [400, 404, 429, 500]) expect((await attempts(fail(s), { method: "get" })).n).toBe(1);
    expect((await attempts(fail(503), { method: "post" })).n).toBe(1);
    expect((await attempts(fail(503), { method: "post", idempotent: true })).n).toBe(4);
  });

  it("does not retry while the phone is offline, and says so", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const r = await attempts(fail(), { method: "get" });
    expect(r.n).toBe(1);
    expect(r.err.message).toMatch(/offline/);
  });

  it("keeps the server's message and code, and a 401 clears the session", async () => {
    window.history.pushState({}, "", "/login");
    localStorage.setItem("stbct_token", "t");
    localStorage.setItem("stbct_user", "{}");
    const r = await attempts(fail(401, { message: "Expired", code: "C" }), { method: "get" });
    expect(r.err).toMatchObject({ message: "Expired", code: "C", status: 401 });
    expect(localStorage.getItem("stbct_token")).toBeNull();
    expect(localStorage.getItem("stbct_user")).toBeNull();
  });

  it("replaces a damaged device id and then keeps it", () => {
    localStorage.setItem("cc_device", "bad id!");
    const id = deviceId();
    expect(id).toMatch(/^[A-Za-z0-9-]{16,64}$/);
    expect(deviceId()).toBe(id);
  });
});

describe("GPS recorder", () => {
  const geo = () => {
    const h = {};
    vi.stubGlobal("navigator", { geolocation: { watchPosition: (ok, bad) => { h.ok = ok; h.bad = bad; return 1; }, clearWatch: vi.fn() } });
    return h;
  };
  const fix = (t) => ({ timestamp: t, coords: { latitude: 30, longitude: 76, accuracy: 5 } });

  it("takes one fix per 4 s and stops growing at 3000", () => {
    const h = geo();
    const r = new TripRecorder("a");
    r.start();
    [0, 3999, 4000, 4001].forEach((t) => h.ok(fix(1e12 + t)));
    expect(r.points).toHaveLength(2);
    for (let i = 2; i < 3100; i++) h.ok(fix(1e12 + i * 4000));
    expect(r.points).toHaveLength(3000);
  });

  it("survives damaged saved data and empty traces", () => {
    geo();
    localStorage.setItem("cc_trip_b", "{not json");
    expect(new TripRecorder("b").snapshot()).toMatchObject({ running: false, km: 0, kmh: 0, count: 0 });
    expect(summariseTrace([]).minutes).toBe(0);
  });

  it("BUG-16 a refused location permission ends the recording", () => {
    const h = geo();
    const r = new TripRecorder("c");
    r.start();
    h.bad({ code: 1 });
    expect(r.error).toMatch(/denied/);
    expect(r.running).toBe(false);
  });
});

describe("service worker", () => {
  const load = (network) => {
    const store = new Map();
    const key = (k) => (typeof k === "string" ? k : k.url);
    const cache = { addAll: async () => {}, put: async (k, v) => void store.set(key(k), v), match: async (k) => store.get(key(k)) };
    const handlers = {};
    const self = { addEventListener: (n, f) => (handlers[n] = f), location: { origin: "https://app.test" } };
    new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf8"))(self, { open: async () => cache, match: cache.match }, network);
    const get = async (url, mode = "cors") => {
      let out;
      handlers.fetch({ request: { url, method: "GET", mode }, respondWith: (p) => (out = p) });
      const res = await out;
      await new Promise((r) => setTimeout(r, 0));
      return res;
    };
    return { get, store };
  };
  const reply = (status) => async () => ({ status, ok: status < 400, clone() { return this; } });

  it("never touches API calls", async () => {
    expect(await load(reply(200)).get("https://app.test/api/v1/me")).toBeUndefined();
  });

  it("BUG-17 an error page never replaces the offline app shell", async () => {
    const sw = load(reply(503));
    sw.store.set("/index.html", { status: 200 });
    await sw.get("https://app.test/dashboard", "navigate");
    expect(sw.store.get("/index.html").status).toBe(200);
  });

  it("BUG-18 a failed asset download is not cached for good", async () => {
    const sw = load(reply(404));
    await sw.get("https://app.test/assets/a.js");
    expect(sw.store.has("https://app.test/assets/a.js")).toBe(false);
  });
});
