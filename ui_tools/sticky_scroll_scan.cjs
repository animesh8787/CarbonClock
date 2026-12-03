// Sticky / scrolled overlap check + dashboard and calculator captures.
const { chromium } = require("playwright");
const { authContext } = require("./session.cjs");
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]]) {
    const ctx = await authContext(b, "ravi.demo@carbonclock.in", "Demo-Seed-2026!", { viewport: { width: w, height: h }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    for (const u of ["dashboard", "calculator", "marketplace", "circles", "insights", "leaderboard", "profile"]) {
      await p.goto("http://localhost:4173/" + u); await p.waitForTimeout(1500);
      await p.evaluate(() => document.querySelectorAll(".celebrate .btn").forEach((x) => x.click()));
      if (w === 1366 && (u === "dashboard")) await p.screenshot({ path: `r29/sc_${u}_${w}.png` });
      const H = await p.evaluate(() => document.documentElement.scrollHeight);
      const found = new Set();
      for (let y = 0; y < H; y += 120) {
        await p.evaluate((yy) => scrollTo(0, yy), y); await p.waitForTimeout(60);
        const r = await p.evaluate(() => {
          const out = [];
          const stick = [...document.querySelectorAll(".cc-root .page *")].filter((e) => { const s = getComputedStyle(e); return s.position === "sticky" && !e.closest(".app-topbar") && e.getBoundingClientRect().height > 40; });
          const boxes = [...document.querySelectorAll(".cc-root .panel, .cc-root .card, .cc-root .tile, .cc-root .stat-card, .cc-root .insight-card")].filter((e) => e.getBoundingClientRect().height > 30);
          for (const s of stick) { const a = s.getBoundingClientRect(); for (const bx of boxes) { if (s.contains(bx) || bx.contains(s)) continue; const c = bx.getBoundingClientRect(); const ix = Math.min(a.right, c.right) - Math.max(a.left, c.left), iy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top); if (ix > 4 && iy > 4) out.push(`${s.className.split(" ").slice(0, 2).join(".")} over ${bx.className.split(" ").slice(0, 2).join(".")}`); } }
          return out;
        });
        r.forEach((x) => found.add(x));
        if (w === 1366 && u === "calculator" && y === 960) await p.screenshot({ path: `r29/sc_calc_scrolled.png` });
      }
      console.log(w, u.padEnd(12), found.size ? [...found].join(" | ") : "ok");
    }
    await ctx.close();
  }
  await b.close();
})();
