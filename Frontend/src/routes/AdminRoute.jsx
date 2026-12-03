import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/** Server enforces admin on every /admin API call; this only hides the page. */
export default function AdminRoute({ children }) {
  const { user } = useAuth();
  return user?.isAdmin ? children : <Navigate to="/dashboard" replace />;
}
