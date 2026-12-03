/**
 * Tiny app-wide event bus (window CustomEvents) so any page can open the
 * shared QR scanner, and pages refresh when something changed elsewhere
 * (e.g. a scan from the bottom navigation completed an exchange).
 */
const OPEN = "cc:open-scanner";
const CHANGED = "cc:data-changed";

export const openGlobalScanner = () => window.dispatchEvent(new CustomEvent(OPEN));
export const onOpenScanner = (fn) => {
  window.addEventListener(OPEN, fn);
  return () => window.removeEventListener(OPEN, fn);
};

export const emitDataChanged = (detail) => window.dispatchEvent(new CustomEvent(CHANGED, { detail }));
export const onDataChanged = (fn) => {
  const h = (e) => fn(e.detail);
  window.addEventListener(CHANGED, h);
  return () => window.removeEventListener(CHANGED, h);
};

// The phone "More" sheet opens the feedback form (the floating button is hidden on phones).
const FEEDBACK = "cc:open-feedback";
export const openFeedback = () => window.dispatchEvent(new CustomEvent(FEEDBACK));
export const onOpenFeedback = (fn) => {
  window.addEventListener(FEEDBACK, fn);
  return () => window.removeEventListener(FEEDBACK, fn);
};
