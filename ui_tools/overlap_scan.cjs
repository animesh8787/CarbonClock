// Overlap / crowding / clipped-text scan across every app page and width.
// Usage: node overlap_scan.cjs [email]   (stack on :4173/:5000, demo users seeded)
const { chromium } = require("playwright");
const { authContext } = require("./session.cjs");
const APP = "http://localhost:4173";
const PW = "Demo-Seed-2026!";
const PAGES = [
  ["/dashboard"], ["/calculator"], ["/marketplace"], ["/marketplace", "Ask for help"], ["/marketplace", "Post a service"],
  ["/marketplace", "My exchanges"], ["/marketplace", "Credit statement"], ["/insights"], ["/circles"], ["/leaderboard"], ["/profile"], ["/profile/security"],
];
const WIDTHS = [390, 820, 1280, 1366, 1536, 1920];

(async () => {
  const b = await chromium.launch();
  const who = process.argv[2] || "asha.demo@carbonclock.in";
  const ctx = await authContext(b, who, PW, { viewport: { width: 1366, height: 900 }, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  let total = 0;
  for (const w of WIDTHS) {
    await p.setViewportSize({ width: w, height: 900 });
    for (const [url, tab] of PAGES) {
      await p.goto(APP + url); await p.waitForTimeout(1100);
      await p.evaluate(() => document.querySelectorAll(".celebrate .btn").forEach((b) => b.click()));
      if (tab) { const t = p.locator(".tab-row .tab", { hasText: tab }).first(); if (await t.count()) { await t.click(); await p.waitForTimeout(700); } }
      const issues = await p.evaluate(() => {
        const out = [];
        const SEL = ".panel,.tile,.card,.stat-card,.insight-card,.row,.btn,.chip,.tab,.seg-btn,.field,input,select,textarea,.qa-btn,.ic-tile,img,.legend-chip,.today-panel,.calc-readout,.post-preview,.circles-side > *,.page-actions,.dash-goal,.dash-equal,.insight-band,.badge";
        const vis = (e) => { const s = getComputedStyle(e); if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 6 && r.height > 6; };
        const fixedAnc = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) { const pos = getComputedStyle(n).position; if (pos === "fixed" || pos === "sticky") return true; } return false; };
        const els = [...document.querySelectorAll(".cc-root " + SEL.split(",").join(",.cc-root "))]
          .filter((e) => vis(e) && !e.closest("details:not([open]) > :not(summary)") && !e.closest(".section-clock,.app-topbar,.bottom-nav,.modal-backdrop,.toast,.feedback-fab,.confetti,.sr-only,.tab-glider,.app-footer"));
        const name = (e) => (e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + (e.textContent ? ` "${e.textContent.trim().slice(0, 24)}"` : ""));
        const R = els.map((e) => ({ e, r: e.getBoundingClientRect(), f: fixedAnc(e) }));
        for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
          const A = R[i], B = R[j];
          if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
          if (A.f !== B.f) continue;
          const ix = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left);
          const iy = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top);
          if (ix > 2 && iy > 2) { out.push(`OVERLAP ${name(A.e)} × ${name(B.e)} (${Math.round(ix)}×${Math.round(iy)})`); continue; }
          // crowding: two big blocks stacked/side by side with < 8px between them
          const big = (r) => r.width > 160 && r.height > 50;
          const blk = (e) => e.matches(".panel,.tile,.card,.stat-card,.insight-card,.today-panel,.calc-readout,.post-preview,.circles-side > *,.dash-goal,.insight-band");
          if (big(A.r) && big(B.r) && blk(A.e) && blk(B.e)) {
            if (ix > 40 && iy <= 0 && -iy < 8) out.push(`TIGHT-V ${name(A.e)} / ${name(B.e)} gap ${Math.round(-iy)}px`);
            if (iy > 40 && ix <= 0 && -ix < 8) out.push(`TIGHT-H ${name(A.e)} | ${name(B.e)} gap ${Math.round(-ix)}px`);
          }
        }
        // clipped text
        document.querySelectorAll(".cc-root .btn, .cc-root .chip, .cc-root .tab, .cc-root h1, .cc-root h2, .cc-root h3, .cc-root .card-label, .cc-root .stat-card *, .cc-root .row-title").forEach((e) => {
          if (!vis(e) || e.closest(".app-topbar,.bottom-nav")) return;
          const s = getComputedStyle(e);
          if ((s.overflow !== "visible" || s.textOverflow === "ellipsis") && e.scrollWidth > e.clientWidth + 2 && s.overflowX !== "auto") out.push(`CLIPPED ${name(e)} ${e.scrollWidth}>${e.clientWidth}`);
        });
        // buttons drawn on top of the clock face
        const clk = document.querySelector(".section-clock");
        if (clk && getComputedStyle(clk).display !== "none") {
          const c = clk.getBoundingClientRect(); const cx = c.left + c.width / 2, cy = c.top + c.height / 2, rad = c.width * 0.44;
          document.querySelectorAll(".cc-root .page-head .btn, .cc-root .page-head .page-actions > *").forEach((e) => {
            const r = e.getBoundingClientRect(); if (!r.width) return;
            const dx = Math.max(r.left - cx, 0, cx - r.right), dy = Math.max(r.top - cy, 0, cy - r.bottom);
            if (Math.hypot(dx, dy) < rad && r.top < c.top + c.height * 0.8) out.push(`ON-CLOCK ${name(e)}`);
          });
        }
        // horizontal page scroll
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`HSCROLL ${document.documentElement.scrollWidth}>${innerWidth}`);
        return [...new Set(out)];
      });
      total += issues.length;
      if (issues.length) console.log(`\n[${w}] ${url}${tab ? " › " + tab : ""}\n  ` + issues.slice(0, 25).join("\n  "));
    }
  }
  console.log("\nTOTAL", total);
  await b.close();
})();
