import { useMemo } from "react";
import { useAllBranchesQuery } from "../app/api/branchesApi/branchesApi";
import type { MeUserBranchRef } from "../app/api/authApi/types";
import { useAuth } from "./useAuth";

interface BranchLike {
  id: string;
  name: string;
  status?: string;
}

// The branches named on the signed-in account (GET /auth/me), active ones only.
// A branch whose status the response leaves out is taken as active - only an
// explicit INACTIVE/DELETED/... excludes it - so a /auth/me that omits the field
// can't leave a branch director without any branch.
export const activeOwnBranches = (userBranches?: readonly MeUserBranchRef[] | null): BranchLike[] =>
  (userBranches ?? []).flatMap((ref) => {
    const status = (ref.branch?.status ?? "").trim().toUpperCase();
    return ref.branch?.id && (status === "" || status === "ACTIVE") ? [ref.branch] : [];
  });

// The branches a user may work in, by the rule of the header's branch picker: only a SUPERADMIN /
// CEO-position account sees every active branch; everyone else gets the branches of their own
// account, named by GET /auth/me (GET /branches, which not every role may read, is the fallback,
// filtered by branchIds).
//
// `idsOnlyFallback` is the last resort when neither source can name the account's branches: they
// are offered under a generic name so the account never ends up on "no branch". It stays off while
// GET /branches is loading.
export const pickAccessibleBranches = ({
  isCeo,
  allBranches,
  ownBranches,
  branchIds,
  idsOnlyFallback = false,
}: {
  isCeo: boolean;
  allBranches: readonly BranchLike[];
  ownBranches: readonly BranchLike[];
  branchIds: readonly string[];
  idsOnlyFallback?: boolean;
}): BranchLike[] => {
  const active = allBranches.filter((b) => b.status === "ACTIVE");
  if (isCeo) return active;
  if (ownBranches.length > 0) return [...ownBranches];
  const listed = active.filter((b) => branchIds.includes(b.id));
  if (listed.length > 0 || !idsOnlyFallback) return listed;
  const unknownIds = branchIds.filter((id) => !allBranches.some((b) => b.id === id));
  return unknownIds.map((id, i) => ({ id, name: unknownIds.length > 1 ? `Branch ${i + 1}` : "Branch", status: "ACTIVE" }));
};

export type BranchSelectionFix = { type: "select"; id: string; name: string } | { type: "clear" } | null;

// What the header's branch picker must do about the selected branch (persisted in localStorage,
// sent as x-branch-id):
//  - CEO: any existing branch may be selected; one GET /branches does not know is cleared to "All
//    branches";
//  - anyone else: a selection that is not one of their branches becomes `preferredBranchId`
//    (utils/branchMemory) if still theirs, else their first branch;
//  - an account with no branch at all keeps no selection, once GET /branches has answered;
//  - while the account is loading nothing changes, so a valid choice survives a reload.
// `listedBranchIds` (CEO only) is undefined until GET /branches has answered.
export const resolveBranchSelection = ({
  isCeo,
  accountLoaded,
  accountFailed,
  branchListSettled,
  selectedBranchId,
  accessible,
  listedBranchIds,
  preferredBranchId,
}: {
  isCeo: boolean;
  accountLoaded: boolean;
  accountFailed: boolean;
  branchListSettled: boolean;
  selectedBranchId: string | null;
  accessible: readonly { id: string; name: string }[];
  listedBranchIds?: ReadonlySet<string>;
  preferredBranchId?: string | null;
}): BranchSelectionFix => {
  if (isCeo) {
    return selectedBranchId && listedBranchIds && !listedBranchIds.has(selectedBranchId) ? { type: "clear" } : null;
  }
  if (accessible.length > 0) {
    if (accessible.some((b) => b.id === selectedBranchId)) return null;
    const pick = accessible.find((b) => b.id === preferredBranchId) ?? accessible[0];
    return { type: "select", id: pick.id, name: pick.name };
  }
  return selectedBranchId && branchListSettled && (accountLoaded || accountFailed) ? { type: "clear" } : null;
};

// Branches for a "which branch" picker inside a form (the header uses the same
// rule through pickAccessibleBranches).
export const useAccessibleBranches = (): { branches: { id: string; name: string }[]; isLoading: boolean } => {
  const { isCeo, user, branchIds } = useAuth();
  const { data, isLoading } = useAllBranchesQuery(undefined, { refetchOnMountOrArgChange: false });
  const allBranches = data?.data;
  const userBranches = user?.branches;
  const branches = useMemo(
    () =>
      pickAccessibleBranches({
        isCeo,
        allBranches: allBranches ?? [],
        ownBranches: activeOwnBranches(userBranches),
        branchIds,
        idsOnlyFallback: !isLoading,
      }).map(({ id, name }) => ({ id, name })),
    [isCeo, allBranches, userBranches, branchIds, isLoading],
  );
  return { branches, isLoading };
};
