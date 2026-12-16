import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

// A TEACHER session gets a small slice of the CRM: a Dashboard (their own schedule), their own
// groups (`/groups`, `/groups/:id`), their Salary and the shared profile/notifications pages.
// Everything else under ProtectedRoute is admin/CEO territory. This is a path allowlist rather than
// per-route guards, so a new route cannot skip the check. `/groups/:id` is further restricted (own
// groups only, Attendance-only tabs, no profile links) inside the teacher group pages, which have
// the data to know which groups are theirs.
//
// Exact-match paths (no nested routes): `/profile/:id` (another staff member's profile) stays out
// of reach.
const TEACHER_EXACT_PATHS = ["/dashboard", "/salary", "/profile", "/notifications"];
// Prefix paths (the path itself or anything nested beneath it).
const TEACHER_PREFIX_PATHS = ["/groups"];

// Where a TEACHER lands after login (PublicRoute) and where they're sent when
// they hit something outside the allowlist.
const TEACHER_HOME = "/dashboard";

const isTeacherPathAllowed = (pathname: string) => {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (
    TEACHER_EXACT_PATHS.includes(path) ||
    TEACHER_PREFIX_PATHS.some((p) => path === p || path.startsWith(`${p}/`))
  );
};

export const ProtectedRoute = () => {
  const { isAuthenticated, isStudent, isTeacher } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // A STUDENT-role session has no business in the staff CRM — send it to
  // its own portal instead (see src/routes/StudentRoute.tsx).
  if (isStudent) {
    return <Navigate to="/portal" replace />;
  }

  if (isTeacher && !isTeacherPathAllowed(location.pathname)) {
    return <Navigate to={TEACHER_HOME} replace />;
  }

  return <Outlet />;
};
