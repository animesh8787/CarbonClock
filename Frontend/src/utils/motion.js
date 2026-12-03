/**
 * App-wide motion helpers (POINT 5). Both are progressive enhancements:
 * without JS, with "reduce motion", or under test automation the page simply
 * renders in its final state.
 */
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const automated = () => typeof navigator !== "undefined" && navigator.webdriver;

/**
 * Phone tab rows scroll sideways, so a page opened straight on a later tab
 * would hide the selected one. Re-centres only when the selection or the sizes
 * change, so it never fights the person's own swiping.
 */
export function keepActiveTabInView(list) {
  const active = list.querySelector(":scope > .is-active");
  if (!active) return;
  const key = `${active.offsetLeft},${active.offsetWidth},${list.clientWidth}`;
  if (list.dataset.shown === key) return;
  list.dataset.shown = key;
  const a = active.getBoundingClientRect(), l = list.getBoundingClientRect();
  if (a.left < l.left || a.right > l.right) list.scrollLeft += a.left - l.left - (l.width - a.width) / 2;
}

/**
 * Sliding highlight for tab rows and segmented controls: one pill moves to
 * the selected tab instead of the colour jumping. Works on every
 * [role=tablist] that uses .tab / .seg-btn, so pages don't need changes.
 */
export function initTabGliders(root) {
  if (!root || typeof MutationObserver === "undefined") return () => {};
  let frame = 0;
  const place = () => {
    frame = 0;
    root.querySelectorAll(".tab-row").forEach(keepActiveTabInView);
    root.querySelectorAll('.tab-row[role="tablist"],.seg[role="tablist"]').forEach((list) => {
      const active = list.querySelector(":scope > .is-active");
      let glider = list.querySelector(":scope > .tab-glider");
      if (!glider) {
        glider = document.createElement("span");
        glider.className = "tab-glider";
        glider.setAttribute("aria-hidden", "true");
        list.appendChild(glider);
        list.classList.add("has-glider");
      }
      if (!active) { glider.style.opacity = "0"; return; }
      const x = active.offsetLeft, y = active.offsetTop, w = active.offsetWidth, h = active.offsetHeight;
      const key = `${x},${y},${w},${h}`;
      if (glider.dataset.key === key) return;
      glider.dataset.key = key;
      glider.style.opacity = "1";
      glider.style.width = `${w}px`;
      glider.style.height = `${h}px`;
      glider.style.transform = `translate(${x}px, ${y}px)`;
      if (!glider.classList.contains("is-ready")) requestAnimationFrame(() => glider.classList.add("is-ready"));
    });
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(place); };
  const mo = new MutationObserver(schedule);
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-selected"] });
  window.addEventListener("resize", schedule);
  document.fonts?.ready?.then(schedule).catch(() => {});
  schedule();
  return () => { mo.disconnect(); window.removeEventListener("resize", schedule); if (frame) cancelAnimationFrame(frame); };
}

/**
 * Cards further down the page rise in as they scroll into view, a few at a
 * time. Anything already on screen when the page opens is left alone.
 */
const REVEAL = ".app-main :is(.panel, .tile, .card, .insight-card, .empty-state, .row)";
export function initReveal(root) {
  if (!root || reduced() || automated() || typeof IntersectionObserver === "undefined") return () => {};
  const seen = new WeakSet();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add("is-revealed");
      io.unobserve(en.target);
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
  const scan = () => {
    const h = window.innerHeight;
    let batch = 0;
    root.querySelectorAll(REVEAL).forEach((el) => {
      if (seen.has(el) || el.closest(".modal-panel, .will-reveal")) return;
      seen.add(el);
      if (el.getBoundingClientRect().top < h * 0.92) return; // already visible: no animation
      el.style.transitionDelay = `${(batch++ % 4) * 70}ms`;
      el.classList.add("will-reveal");
      io.observe(el);
    });
  };
  let t = 0;
  const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 60); });
  mo.observe(root, { subtree: true, childList: true });
  const first = setTimeout(scan, 120);
  return () => { io.disconnect(); mo.disconnect(); clearTimeout(t); clearTimeout(first); };
}
