import { Suspense, useSyncExternalStore } from "react";
import lazy from "./utils/lazyRetry";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./i18n/LanguageContext";
import ProtectedRoute from "./routes/ProtectedRoute";
import ErrorBoundary from "./components/ErrorBoundary";
import AdminRoute from "./routes/AdminRoute";
import GuestRoute from "./routes/GuestRoute";
import HomeRoute from "./routes/HomeRoute";
import BootScreen from "./components/BootScreen";
import { useThemeSync } from "./utils/theme";

// Landing (gsap/ogl animations) and Contact load on demand, so people who
// open the app straight to their dashboard never download them.
const Home = lazy(() => import("./components/Home"));
import SignUp from "./components/SignUp";
import Login from "./components/Login";
import CheckEmail from "./components/CheckEmail";
import VerifyEmail from "./components/VerifyEmail";
import ForgotPassword from "./components/ForgotPassword";
import ResetPassword from "./components/ResetPassword";
const Profile = lazy(() => import("./components/Profile"));
const Contact = lazy(() => import("./pages/Contact"));
const Dashboard = lazy(() => import("./components/Dashboard"));
const CarbonCalculator = lazy(() => import("./components/CarbonCalculator"));
const Marketplace = lazy(() => import("./components/Marketplace"));
const Insights = lazy(() => import("./components/Insights"));
const Leaderboard = lazy(() => import("./components/Leaderboard"));
const Circles = lazy(() => import("./components/Circles"));
const AdminAnalytics = lazy(() => import("./components/AdminAnalytics"));

const phoneQuery = () => window.matchMedia("(max-width: 900px)");
const watchPhone = (fn) => { const m = phoneQuery(); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); };

function App() {
  const { pathname } = useLocation();
  useThemeSync(pathname);
  const phone = useSyncExternalStore(watchPhone, () => phoneQuery().matches);
  return (
    <LanguageProvider>
    <AuthProvider>
      <ErrorBoundary resetKey={pathname}>
      <div>
        <Toaster
          position={phone ? "top-center" : "top-right"}
          containerStyle={{ top: "var(--toast-top, max(12px, env(safe-area-inset-top)))" }}
          gutter={8}
          toastOptions={{
            duration: 5000,
            style: {
              background: "var(--toast-bg, rgba(30, 37, 17, 0.95))",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              color: "var(--toast-ink, #eef0e2)",
              fontSize: "14px",
              fontFamily: "Inter, system-ui, sans-serif",
              fontWeight: "500",
              padding: "12px 16px",
              borderRadius: "16px",
              border: "1px solid var(--toast-line, rgba(205,211,173,0.25))",
              maxWidth: "min(92vw, 420px)",
              boxShadow: "0 10px 15px -3px rgba(0,0,0,0.5), 0 4px 6px -2px rgba(0,0,0,0.3)",
            },
            success: {
              iconTheme: { primary: "#bcd67a", secondary: "#1e280d" },
              style: { borderLeft: "4px solid #bcd67a" },
            },
            error: {
              iconTheme: { primary: "#f87171", secondary: "#fff" },
              style: { borderLeft: "4px solid #f87171" },
            },
          }}
        />

        <Suspense fallback={<BootScreen />}>
        <Routes>
          {/* Public */}
          {/* Signed in -> straight into the app; the landing stays at /home */}
          <Route path="/" element={<HomeRoute><Home /></HomeRoute>} />
          <Route path="/home" element={<Home />} />
          <Route path="/SignUp" element={<GuestRoute><SignUp /></GuestRoute>} />
          <Route path="/signup" element={<Navigate to="/SignUp" replace />} />
          <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
          <Route path="/check-email" element={<CheckEmail />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/forgot-password" element={<GuestRoute><ForgotPassword /></GuestRoute>} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/contact" element={<Contact />} />

          {/* App (authenticated) */}
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/calculator" element={<ProtectedRoute><CarbonCalculator /></ProtectedRoute>} />
          <Route path="/marketplace" element={<ProtectedRoute><Marketplace /></ProtectedRoute>} />
          <Route path="/insights" element={<ProtectedRoute><Insights /></ProtectedRoute>} />
          <Route path="/leaderboard" element={<ProtectedRoute><Leaderboard /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/circles" element={<ProtectedRoute><Circles /></ProtectedRoute>} />

          <Route path="/admin" element={<ProtectedRoute><AdminRoute><AdminAnalytics /></AdminRoute></ProtectedRoute>} />

          {/* Legacy alias so any old /log links still resolve */}
          <Route path="/log" element={<Navigate to="/calculator" replace />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </div>
      </ErrorBoundary>
    </AuthProvider>
    </LanguageProvider>
  );
}

export default App;
