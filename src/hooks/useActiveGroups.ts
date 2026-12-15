import { useEffect, useMemo, useState } from "react";
import { useAllGroupsQuery, useLazyAllGroupsQuery } from "../app/api/groupsApi";
import type { Group } from "../app/api/groupsApi/types";
import { sortByName } from "../utils/compareNames";

const PAGE_LIMIT = 100;
// A backend that pages in tiny chunks must not turn one visit into hundreds of
// requests: past this many pages the rest is left unread.
const MAX_PAGES = 10;

// A group that is running — the only kind a student can be put into. Archived
// (and completed) groups are not offered by any group picker.
export const isActiveGroup = (g: { status?: string | null }): boolean => g.status?.toUpperCase() === "ACTIVE";

// GET /groups takes `status` = ACTIVE | INACTIVE (Swagger). The running groups are asked
// for by it, so the server leaves the archived ones out instead of every group of the
// branch being downloaded here and the archived ones thrown away.
const ACTIVE_STATUS_PARAM = "ACTIVE";

// Every ACTIVE group of the selected branch — only the ones `teacherId` teaches
// when it is given. ACTIVE is the whole rule: a group past its training end date
// that nobody archived is still its teacher's active group (the Groups page's
// "Active" filter would call it completed), and archived/deleted groups are out.
// The teacher's profile list and the Teachers page count both come from here, so
// they cannot disagree. The groups come back A -> Z by name (every page together,
// not page by page), so every picker and list built on them is alphabetical.
//
// Page 1 is a plain cached query (the one the Groups page reads for its Active
// filter when no teacher is given). The server is asked for `status=ACTIVE`, and
// isActiveGroup below is only the safety net for a row that still says otherwise.
// GET /groups is paged, so the later pages are read too when
// meta.totalPages says there are any — an active group past page 1 would
// otherwise be silently missing.
export const useActiveGroups = ({ teacherId, skip = false }: { teacherId?: string; skip?: boolean } = {}): Group[] => {
  const first = useAllGroupsQuery({ page: 1, limit: PAGE_LIMIT, teacherId, status: ACTIVE_STATUS_PARAM }, { skip });
  const [fetchPage] = useLazyAllGroupsQuery();
  const [more, setMore] = useState<{ key: string; groups: Group[] } | null>(null);

  const totalPages = first.data?.meta?.totalPages ?? 1;
  const key = `${teacherId ?? ""}|${totalPages}`;

  useEffect(() => {
    if (!first.data || totalPages <= 1) return;
    let cancelled = false;
    (async () => {
      const groups: Group[] = [];
      for (let page = 2; page <= Math.min(totalPages, MAX_PAGES); page += 1) {
        try {
          // A cached page is used as it is instead of being downloaded again.
          const res = await fetchPage({ page, limit: PAGE_LIMIT, teacherId, status: ACTIVE_STATUS_PARAM }, true).unwrap();
          groups.push(...res.data);
        } catch {
          break; // the pages read so far still count
        }
      }
      if (!cancelled) setMore({ key, groups });
    })();
    return () => { cancelled = true; };
  }, [first.data, totalPages, teacherId, key, fetchPage]);

  return useMemo(
    () => sortByName([...(first.data?.data ?? []), ...(more?.key === key ? more.groups : [])].filter(isActiveGroup)),
    [first.data, more, key],
  );
};
