import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import BootScreen from "../components/BootScreen";

export default function ProtectedRoute({ children }) {
  const { isAuthed, loading } = useAuth();
  const location = useLocation();

  // This screen is only reached on a genuinely cold start (no cached user in
  // localStorage). Normal navigation resolves instantly from cache - see the
  // boot effect in AuthContext - so this should almost never flash.
  if (loading) return <BootScreen />;

  if (!isAuthed) {
    // remember the exact page (including ?tab=...) to return to after sign-in
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  return children;
}
