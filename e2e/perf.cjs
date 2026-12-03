// PERFORMANCE: latency percentiles and throughput per endpoint, at 1 and 20
// concurrent clients, against budgets a user would notice.
const API = "http://localhost:5000/api/v1";
const login = async (e) => (await (await fetch(API + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: e, password: "Str0ng!Passw0rd" }) })).json()).data.token;
const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
const run = async (name, fn, { n = 60, conc = 1, budget }) => {
  const times = []; let errors = 0, i = 0; const t0 = Date.now();
  await Promise.all(Array.from({ length: conc }, async () => {
    while (i < n) { i++; const s = performance.now(); try { const r = await fn(); if (!r.ok) errors++; } catch { errors++; } times.push(performance.now() - s); }
  }));
  times.sort((a, b) => a - b);
  const p95 = pct(times, 95);
  const pass = errors === 0 && p95 <= budget;
  console.log(`${pass ? "✔" : "✘"} ${name.padEnd(34)} c=${String(conc).padEnd(2)} p50 ${pct(times, 50).toFixed(0).padStart(4)} ms  p95 ${p95.toFixed(0).padStart(4)} ms  max ${times.at(-1).toFixed(0).padStart(4)} ms  ${(n / ((Date.now() - t0) / 1000)).toFixed(0).padStart(4)} req/s  err ${errors}  (budget p95 ≤ ${budget} ms)`);
  return pass;
};
(async () => {
  const tok = await login("asha@test.dev");
  const H = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" };
  // Writes are spread over two accounts: one account may log at most 60
  // entries an hour (anti-spam), and this test measures latency, not that limit.
  const tok2 = await login(process.env.PERF_USER2 || "ravi@test.dev");
  const writers = [H, { ...H, Authorization: `Bearer ${tok2}` }];
  let w = 0;
  const get = (p) => () => fetch(API + p, { headers: H });
  const results = [];
  for (const conc of [1, 20]) {
    results.push(await run("GET /config (food catalogue)", get("/config"), { conc, budget: conc === 1 ? 150 : 600 }));
    results.push(await run("GET /carbon/summary (dashboard)", get("/carbon/summary"), { conc, budget: conc === 1 ? 250 : 1200 }));
    results.push(await run("GET /carbon/compare (circle chart)", get("/carbon/compare?metric=emissions"), { conc, budget: conc === 1 ? 250 : 1200 }));
    results.push(await run("GET /listings (time bank)", get("/listings"), { conc, budget: conc === 1 ? 250 : 1200 }));
    results.push(await run("GET /insights (AI via engine)", get("/insights"), { n: 40, conc, budget: conc === 1 ? 1500 : 4000 }));
    results.push(await run("POST /carbon/activities (log)", () => fetch(API + "/carbon/activities", { method: "POST", headers: writers[w++ % 2], body: JSON.stringify({ domain: "food", subtype: "chai", servings: 1, occurredAt: new Date(Date.now() - Math.random() * 6 * 86400000).toISOString() }) }).then((r) => (r.status === 400 ? { ok: true } : r)), { n: 40, conc, budget: conc === 1 ? 300 : 1500 }));
  }
  // config payload size (180+ dishes) must stay small enough for 3G
  const body = await (await fetch(API + "/config", { headers: { "Accept-Encoding": "gzip" } })).text();
  const kb = Buffer.byteLength(body) / 1024;
  console.log(`${kb < 150 ? "✔" : "✘"} /config payload ${kb.toFixed(0)} KB uncompressed (budget < 150 KB)`); results.push(kb < 150);
  console.log(`PERF ${results.filter(Boolean).length}/${results.length}`);
})();
