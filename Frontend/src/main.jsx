// main.jsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { BrowserRouter } from "react-router-dom";
import "./styles.css";
import "./cc-app.css";
import "./cc-mobile.css";
import "./cc-theme.css";
import "./cc-type.css";
import "./cc-fixes.css";
import "./cc-layout.css";
import "./cc-look.css";
import "./cc-icons.css";
import "./cc-motion.css";
import "./cc-studio.css";
import { resumeSavedTrips } from "./utils/geo";
import { reloadOnceForNewVersion } from "./utils/lazyRetry";

// Vite fires this when a preloaded chunk from an older deploy is missing
window.addEventListener("vite:preloadError", (e) => { if (reloadOnceForNewVersion()) e.preventDefault(); });

// A GPS trip that was running before a reload keeps recording
resumeSavedTrips();

// Installable app + fast repeat loads (production builds only - in dev the
// service worker would cache files you are editing).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// ==================================

createRoot(document.getElementById("root")).render(
  <StrictMode>
        <BrowserRouter>
            <App />
        </BrowserRouter>
  </StrictMode>,
);
