import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import type { RootState } from "../app/store";

// Detail pages (a group, student, teacher, course) query once for the id in the URL, so switching
// the branch in the Header would leave the old branch's data on screen. Redirecting to the list
// page forces a refetch scoped to the new branch.
const BRANCH_DETAIL_REDIRECTS: { pattern: RegExp; fallback: string }[] = [
  { pattern: /^\/groups\/[^/]+$/, fallback: "/groups" },
  { pattern: /^\/students\/[^/]+$/, fallback: "/students" },
  { pattern: /^\/teachers\/[^/]+$/, fallback: "/teachers" },
  { pattern: /^\/courses\/[^/]+$/, fallback: "/courses" },
];

export const useBranchDetailRedirect = () => {
  const selectedBranchId = useSelector((s: RootState) => s.branch.selectedBranchId);
  const location = useLocation();
  const navigate = useNavigate();
  const prevBranchIdRef = useRef(selectedBranchId);

  useEffect(() => {
    if (prevBranchIdRef.current === selectedBranchId) return;
    prevBranchIdRef.current = selectedBranchId;

    const match = BRANCH_DETAIL_REDIRECTS.find((r) => r.pattern.test(location.pathname));
    if (match) navigate(match.fallback, { replace: true });
    // Only branch changes should trigger this — re-running it for every
    // location change would redirect a normal in-page navigation too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranchId]);
};
