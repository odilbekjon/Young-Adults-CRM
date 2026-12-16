import { Box, CircularProgress } from "@mui/material";
import { Outlet } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { AccessDenied } from "../pages/AccessDenied";
import type { PermissionLabel } from "../app/api/authApi/types";

// Gates nested routes behind /auth/sidebar's `labels`; see useAuth for how "full access" is
// decided. Sits inside ProtectedRoute, so the user is already authenticated and not a STUDENT.
// Accepts one label or several; several means any one grants entry (e.g. Finance accepts FINANCE,
// PAYMENTS, EXPENSES or SALARIES, since a Manager may hold only PAYMENTS).
interface PermissionRouteProps {
  label: PermissionLabel | PermissionLabel[];
}

export const PermissionRoute = ({ label }: PermissionRouteProps) => {
  const { hasSidebarLabel, isPermissionsReady, isTeacher, isSidebarError, refetchSidebar } = useAuth();

  // A TEACHER-role session's reachable routes are already fully governed by
  // ProtectedRoute's own TEACHER_ALLOWED_PREFIXES allowlist (stricter than
  // any single label here, and teachers get MY_GROUPS/TEACHER_DASHBOARD
  // labels instead of the admin-facing ones checked below) — so it isn't
  // re-checked against sidebar labels here.
  if (isTeacher) return <Outlet />;

  if (!isPermissionsReady) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  const labels = Array.isArray(label) ? label : [label];
  const allowed = labels.some((l) => hasSidebarLabel(l));
  if (!allowed) {
    // /auth/sidebar itself failed (401/500/network) and nothing else grants
    // this label — say so and offer a retry rather than a bare 403.
    if (isSidebarError) return <AccessDenied variant="error" onRetry={() => void refetchSidebar()} />;
    return <AccessDenied />;
  }

  return <Outlet />;
};
