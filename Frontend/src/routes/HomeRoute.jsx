import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import BootScreen from "../components/BootScreen";

/**
 * The site root. New visitors see the landing page; a signed-in user who types
 * the address (or opens a bookmark) goes straight into their dashboard, like
 * most apps. The landing page stays reachable for everyone at /home.
 */
export default function HomeRoute({ children }) {
  const { isAuthed, loading } = useAuth();
  if (loading) return <BootScreen />;
  if (isAuthed) return <Navigate to="/dashboard" replace />;
  return children;
}
