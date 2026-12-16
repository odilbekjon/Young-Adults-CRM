import { Navigate, Outlet, useLocation, type Location } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

// Guards routes like /login: an authenticated user is sent to their landing page (or back to the
// protected page they requested, via the `from` state ProtectedRoute attaches). This is the one
// place that decides where a just-logged-in user lands: staff and TEACHER go to /dashboard (a
// TEACHER sees their own schedule), a STUDENT to their portal. A `from` the role cannot reach is
// corrected by ProtectedRoute/StudentRoute on the next hop.
export const PublicRoute = () => {
  const { isAuthenticated, isStudent } = useAuth();
  const location = useLocation();

  if (isAuthenticated) {
    const defaultPath = isStudent ? "/portal" : "/dashboard";
    const redirectTo = (location.state as { from?: Location })?.from?.pathname || defaultPath;
    return <Navigate to={redirectTo} replace />;
  }

  return <Outlet />;
};
