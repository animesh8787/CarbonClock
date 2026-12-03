import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import BootScreen from "../components/BootScreen";

/**
 * Pages only a signed-out visitor needs (sign in, sign up, forgot password).
 * Someone already signed in is taken into the app instead of seeing the form
 * again - the same behaviour as Gmail, Notion or Strava.
 */
export default function GuestRoute({ children }) {
  const { isAuthed, loading } = useAuth();
  const location = useLocation();
  if (loading) return <BootScreen />;
  if (isAuthed) return <Navigate to={location.state?.from || "/dashboard"} replace />;
  return children;
}
