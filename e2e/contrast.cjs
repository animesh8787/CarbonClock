const { chromium, devices } = require("playwright");
const APP = "http://localhost:4173";
const PAGES = ["/dashboard", "/calculator", "/calculator?d=electricity", "/calculator?d=food", "/calculator?d=cooking_fuel", "/calculator?d=consumption", "/marketplace", "/marketplace?tab=post", "/marketplace?tab=mine", "/marketplace?tab=credits", "/insights", "/circles", "/leaderboard", "/profile", "/contact", "/admin"];
const audit = () => {
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; };
  const blend = (fg, bg) => fg.slice(0, 3).map((c, i) => c * fg[3] + bg[i] * (1 - fg[3]));
  const bgOf = (el) => {
    const stack = []; let e = el;
    while (e && e.nodeType === 1) { const cs = getComputedStyle(e); const c = parse(cs.backgroundColor); if (c && c[3] > 0) stack.push(c);
      if (cs.backgroundImage.includes("gradient") && !stack.length) { const g = cs.backgroundImage.match(/rgba?\([^)]+\)/); if (g) stack.push(parse(g[0])); }
      if (c && c[3] >= 0.95) break; e = e.parentElement; }
    let base = [23, 30, 13]; for (const c of stack.reverse()) base = blend(c, base); return base;
  };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue; const el = t.parentElement; if (seen.has(el)) continue; seen.add(el);
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (r.width === 0 || cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
    if (el.closest("[aria-hidden=true], .landing-root, option, optgroup, svg")) continue;
    let fg = parse(cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color && !cs.webkitTextFillColor.includes("0, 0, 0, 0") ? cs.webkitTextFillColor : cs.color); if (!fg) continue;
    let bg = bgOf(el);
    // gradient-clipped text: the gradient is the ink (first stop), the parent is the background
    const ink = cs.webkitBackgroundClip === "text" && parse(cs.backgroundImage.match(/rgba?\([^)]+\)/)?.[0] || "");
    if (ink) { fg = ink; bg = bgOf(el.parentElement); }
    const f = blend(fg, bg);
    const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize); const bold = +cs.fontWeight >= 700; const large = size >= 24 || (size >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    if (ratio < need) out.push(`${ratio.toFixed(2)} <${need} "${t.textContent.trim().slice(0, 40)}" ${el.className?.toString().slice(0, 40)} fg=${cs.color}`);
  }
  return out;
};
(async () => {
  const b = await chromium.launch(); let total = 0;
  for (const [dev, opt] of [["phone", devices["Pixel 7"]], ["laptop", { viewport: { width: 1366, height: 850 } }]]) {
    const c = await b.newContext(opt); const p = await c.newPage();
    await p.goto(APP + "/login"); await p.fill('input[type="email"]', "asha@test.dev"); await p.fill('input[type="password"]', "Str0ng!Passw0rd");
    await p.click('button[type="submit"]'); await p.waitForURL(/dashboard/);
    for (const path of PAGES) { await p.goto(APP + path, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1600); const r = await p.evaluate(audit); total += r.length; if (r.length) console.log(dev, path, "\n  " + [...new Set(r)].slice(0, 12).join("\n  ")); }
    await c.close();
  }
  // signed-out pages
  const c = await b.newContext({ viewport: { width: 1366, height: 850 } }); const p = await c.newPage();
  for (const path of ["/login", "/signup", "/forgot-password"]) { await p.goto(APP + path, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1500); const r = await p.evaluate(audit); total += r.length; if (r.length) console.log("auth", path, "\n  " + [...new Set(r)].slice(0, 12).join("\n  ")); }
  console.log("TOTAL LOW-CONTRAST TEXT", total); await b.close();
})();
