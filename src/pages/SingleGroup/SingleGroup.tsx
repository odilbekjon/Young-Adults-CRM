// src/pages/groups/SingleGroup.tsx

import {
  Box, Chip, CircularProgress, Divider, IconButton, List, ListItem,
  MenuItem, Paper, Select,
  Stack, Tab, Tabs, Typography, Button,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from "@mui/material";
import { useNavigate, useParams } from "react-router-dom";
import { useEffect, useMemo, useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useSelector } from "react-redux";
import type { RootState } from "../../app/store";
import { MdEdit, MdEmail, MdDownload, MdDelete, MdCalendarToday, MdKeyboardArrowDown } from "react-icons/md";
import { GoPlus } from "react-icons/go";
import { BsThreeDotsVertical } from "react-icons/bs";
import {
  findTeacherById,
  type Group as LegacyGroup,
} from "../../constants/Teachers";
import {
  useGroupByIdQuery,
  useLazyGroupForEditQuery,
  useAssignStudentsToGroupMutation,
  useTransferStudentMutation,
  useUpdateGroupMutation,
  useToggleGroupStatusMutation,
  useLazyGroupExcelQuery,
  useStudentGroupsQuery,
  useLazyStudentGroupsQuery,
  useFreezeStudentGroupMutation,
  useActivateFrozenStudentGroupMutation,
  useActivateTrialStudentGroupMutation,
  useUpdateStudentGroupStatusMutation,
  useUpdateStudentGroupMutation,
} from "../../app/api/groupsApi";
import type { GroupDetail, StudentGroupRecord, StudentGroupStatus, UpdateGroupRequest } from "../../app/api/groupsApi/types";
import {
  useAllStudentsQuery,
  useTransferStudentBranchMutation,
  useLazyStudentByIdQuery,
  useStudentCommentsQuery,
} from "../../app/api/studentsApi";
import type { StudentDetail } from "../../app/api/studentsApi/types";
import { useEveryBranchCourses } from "../../hooks/useEveryBranchCourses";
import { useAllRoomsQuery } from "../../app/api/roomsApi";
import { useAllBranchesQuery } from "../../app/api/branchesApi/branchesApi";
import { useTeacherOptions } from "../../hooks/useTeacherOptions";
import { useActiveGroups } from "../../hooks/useActiveGroups";
import { useReasonsSelectQuery } from "../../app/api/reasonsApi";
import { useToast } from "../../Context/ToastContext";
import { extractApiError, formatTrainingDate, formatPhone, downloadExcelBlob, branchIdOf, compareNames } from "../../utils";
import { useAccessibleBranches } from "../../hooks/useAccessibleBranches";
import { formatDate } from "../../constants/FlatStudents";

import { AddStudentDrawer, type AddStudentPayload } from "./AddStudentDrawer/AddStudentDrawer";
import { describeApiError } from "./describeApiError";

import { Attendance } from "./tabs/Attendance";
import { Grade } from "./tabs/Grade";
import { OnlineLessons } from "./tabs/OnlineLessons";
import { DiscountPrices } from "./tabs/DiscountPrices";
import { Exams } from "./tabs/Exams";
import { History } from "./tabs/History";
import { Comments } from "./tabs/Comments";

import { GroupStudent } from "./types";
import { ActionIconBtn } from "./ActionIconBtn";
import { StudentHoverCard } from "./StudentHoverCard";
import { StudentStatusDot, GROUP_STATUS_STYLE, toGroupStatus } from "./StudentStatusDot";
import { StudentActionsMenu } from "./StudentActionsMenu";
import { FreezeModal } from "./FreezeModal";
import { freezeMembership } from "./freezeMembership";
import { ActivateModal } from "./ActivateModal";
import { GraduateTrialModal } from "./GraduateTrialModal";
import { EditGroupDrawer } from "./EditGroupDrawer";
import { SmsDrawer } from "../../components/SmsDrawer";
import { AddNoteModal } from "./AddNoteModal";
import { ReminderDrawer } from "./ReminderDrawer";
import { AddPayment } from "../../components/AddPayment";
import { MoveStudentDialog } from "./MoveStudentDialog";
import { RemoveStudentDialog } from "./RemoveStudentDialog";
import { decimalToNumber } from "../../utils/decimal";
import { transferEndDate } from "../../utils/transferDates";
import { attendanceStartDay } from "../../utils/attendanceDates";
import { readGroupDebtor } from "../../utils/groupDebt";
import { useStudentBalances } from "../../hooks/useStudentBalances";
import { classifyBalance } from "../../utils/balance";
import { isArchivedGroupStatus } from "../../utils/groupStatus";
import { useArchiveStudent } from "../../hooks/useArchiveStudent";
import { useAllStudentGroups } from "../../hooks/useAllStudentGroups";

// How many of a student's newest notes the hover card lists.
const HOVER_NOTES_SHOWN = 3;

const TAB_KEYS = [
  "attendance", "grade", "onlineLessons",
  "discountPrices", "exams", "history", "comments",
];

// GroupDetail.students carries no balance, so that starts out as a neutral
// default here, and a member's status in this group is corrected afterwards by
// overlaying real per-membership data from GET /student-groups (see
// combinedStudents below) — studentGroupId in particular normally comes from
// that overlay, since it's the /student-groups row's own id, required by
// freeze/unfreeze/status-change calls (distinct from realId, the student's
// own id). Where the overlay has no row for a member, the status/id/join date
// GET /groups/{id} itself names for them (see toRealStudents) are kept.
// groupStatus is the member's status in this group; active/archived derive from
// it (see groupStatusFlags).
// attendanceFrom is the first day the member's attendance here may be marked (see
// attendanceStartDay): the Attendance tab closes the days before it.
// debtor: whether the member owes for THIS group, as GET /groups/{id} says (buQarzmi);
// undefined when the backend sent no verdict, and the signed balance decides then.
type RealGroupStudent = GroupStudent & {
  realId: string; studentGroupId?: string; groupStatus?: StudentGroupStatus; joinedAt?: string; attendanceFrom?: string;
  debtor?: boolean;
};

const toLegacyGroup = (d: GroupDetail): LegacyGroup => ({
  id: 0,
  name: d.name,
  badge: d.courseName,
  badgeColor: "blue",
  startDate: d.trainingStart ?? "",
  endDate: d.trainingEnd ?? "",
  schedule: `${d.daysType === "EVEN" ? "Even days" : d.daysType === "ODD" ? "Odd days" : d.daysType ?? "—"} · ${d.time ?? ""}`,
  room: d.roomName ?? "—",
  roomCapacity: d.roomCapacity ?? undefined,
  studentCount: d.students?.length ?? 0,
  students: [],
  course: d.courseName,
  teacher: d.teachers?.map((tch) => tch.name).join(", ") || "—",
  teacherId: 0,
  price: decimalToNumber(d.coursePrice) ?? undefined,
  days: d.daysType === "EVEN" ? "Even days" : d.daysType === "ODD" ? "Odd days" : (d.daysType || "—"),
  lessonStartTime: d.time ?? "",
  branch: undefined,
});

// A trial lesson (PROBATION) counts as active, an archived status (INACTIVE/
// DELETED) as archived, and FROZEN — or a status the app doesn't know — as neither.
const groupStatusFlags = (raw: string | null | undefined) => {
  const groupStatus = toGroupStatus(raw);
  return {
    groupStatus,
    active: groupStatus === "ACTIVE" || groupStatus === "PROBATION",
    archived: groupStatus === "INACTIVE" || groupStatus === "DELETED",
  };
};

const toRealStudents = (d: GroupDetail): RealGroupStudent[] =>
  (d.students ?? []).map((s, i) => ({
    id: i + 1,
    realId: s.id,
    name: s.name,
    phone: s.phone,
    active: true,
    archived: false,
    balance: 0,
    // The member's own status in this group, as GET /groups/{id} reports it —
    // used for whoever the /student-groups overlay has no row for.
    ...(s.studentGroupStatus && {
      studentGroupId: s.studentGroupId,
      ...groupStatusFlags(s.studentGroupStatus),
      joinedAt: s.joinedAt?.slice(0, 10),
    }),
    attendanceFrom: attendanceStartDay(s.joinedAt, s.paymentStartDate),
    debtor: readGroupDebtor(s) ?? undefined,
  }));

// A student is archived-in-this-group if their /student-groups membership
// row (passed in already filtered to INACTIVE/DELETED — see the two
// separate status-scoped queries in SingleGroup, since the unscoped list
// excludes both) and they're not among GroupDetail's currently-active
// students. This is the authoritative per-group membership status, unlike
// the group history log (join/leave events), which only lets you infer
// "probably left" indirectly and can miss/misdate entries.
const deriveArchivedFromMemberships = (
  records: StudentGroupRecord[],
  activeStudentIds: Set<string>
): RealGroupStudent[] =>
  records
    .filter((r) => (r.status === "INACTIVE" || r.status === "DELETED") && !activeStudentIds.has(r.studentId))
    .map((r, i) => ({
      id: -(i + 1),
      realId: r.studentId,
      name: r.studentName || "—",
      phone: r.studentPhone || "",
      active: false,
      archived: true,
      balance: 0,
    }));

export const SingleGroup = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [tabIndex, setTabIndex] = useState(0);
  const [sortBy, setSortBy] = useState("az");

  const { data: groupDetailData, isLoading: groupLoading } = useGroupByIdQuery(id ?? "", { skip: !id });
  const [fetchGroupForEdit, { data: groupForEditData }] = useLazyGroupForEditQuery();
  // Declared this early because the pickers below are only needed once their
  // drawer/dialog is open, so they are fetched then instead of on every visit.
  const [editOpen, setEditOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  // Running groups only (GET /groups/select carries no status, so an archived
  // group would be offered as a target).
  const moveTargetGroups = useActiveGroups({ skip: !moveOpen });
  const selectedBranchId = useSelector((s: RootState) => s.branch.selectedBranchId);
  // Courses of every branch the account works in: the group's own course (name,
  // branch) is looked up by id and may sit in another branch than the header's,
  // and the edit form's "move to another branch" needs the target branch's
  // courses. Read branch by branch - never with "x-branch-id: all", which a branch
  // director or an admin may not send (see useEveryBranchCourses).
  const { data: allCoursesData } = useEveryBranchCourses();
  const { data: allRoomsData } = useAllRoomsQuery(undefined, { skip: !editOpen });
  const { data: allBranchesData } = useAllBranchesQuery();
  const { branches: accessibleBranches } = useAccessibleBranches();
  const { teachers: activeTeachers } = useTeacherOptions({ skip: !editOpen });
  // GET /reasons/select — only ACTIVE reasons (the branch comes from the
  // x-branch-id header baseApi already sends), first 200 so a branch with
  // more than the backend's default page size doesn't lose options. The ids
  // are what PATCH /student-groups/{id}/status takes as `reasonId`.
  const {
    data: reasonOptions,
    isLoading: reasonsLoading,
    isError: reasonsError,
  } = useReasonsSelectQuery({ status: "ACTIVE", page: 1, limit: 200 }, { skip: !removeOpen });
  // Full membership roster for this group — the authoritative source for
  // each student's real status and their /student-groups row id (see
  // combinedStudents). Confirmed live that omitting `status` does NOT
  // return every status as this used to assume: the backend silently
  // excludes INACTIVE/DELETED rows unless one of those is requested
  // explicitly, so archived memberships need their own two calls below —
  // without them deriveArchivedFromMemberships never has any real data to
  // show, and "Arxivdagi o'quvchilarni ko'rsatish" (show archived
  // students) always renders empty. Also confirmed live that combining
  // `groupId` with an archived `status` returns nothing even when a
  // matching row exists (the two filters don't appear to compose on this
  // backend) — so these two are fetched unscoped (branch-wide, same as
  // `studentId`+`status` does work) and filtered to this group client-side
  // instead of via the `groupId` param. Their first page settles nearly every
  // member; the rest of the pages are read only while a member is still
  // unaccounted for (see hasUnaccountedMember) — a removed student's row beyond
  // the first page would otherwise leave them on the roster after a reload.
  const { data: studentGroupsData } = useStudentGroupsQuery({ groupId: id ?? "", limit: 500 }, { skip: !id });
  const [readAllPages, setReadAllPages] = useState(false);
  const { rows: inactiveRows, isLoading: inactiveLoading } = useAllStudentGroups("INACTIVE", 500, !id, readAllPages);
  const { rows: deletedRows, isLoading: deletedLoading } = useAllStudentGroups("DELETED", 500, !id, readAllPages);
  const [assignStudentsToGroup, { isLoading: isAssigning }] = useAssignStudentsToGroupMutation();
  const [fetchNewMembership] = useLazyStudentGroupsQuery();
  const [transferStudent, { isLoading: isTransferring }] = useTransferStudentMutation();
  const [updateGroup, { isLoading: isSavingGroup }] = useUpdateGroupMutation();
  const [toggleGroupStatus] = useToggleGroupStatusMutation();
  const [freezeStudentGroup, { isLoading: isFreezing }] = useFreezeStudentGroupMutation();
  const [activateFrozenStudentGroup, { isLoading: isActivatingFrozen }] = useActivateFrozenStudentGroupMutation();
  const [activateTrialStudentGroup, { isLoading: isActivatingTrial }] = useActivateTrialStudentGroupMutation();
  const [updateStudentGroupStatus] = useUpdateStudentGroupStatusMutation();
  const [updateStudentGroup, { isLoading: isSavingMembershipDates }] = useUpdateStudentGroupMutation();
  const [transferStudentBranch, { isLoading: isMovingBranch }] = useTransferStudentBranchMutation();
  const { leaveGroup, archiveStudent: archiveStudentFlow, deleteStudent: deleteStudentFlow } = useArchiveStudent();
  const [fetchStudentDetail] = useLazyStudentByIdQuery();
  const [fetchGroupExcel, { isFetching: isExportingExcel }] = useLazyGroupExcelQuery();

  const group = groupDetailData ? toLegacyGroup(groupDetailData.data) : undefined;
  const teacher = group ? findTeacherById(group.teacherId) : undefined;
  const [students, setStudents] = useState<RealGroupStudent[]>([]);
  // Students just moved to another group from this page — kept out of the
  // roster until the /student-groups refetch confirms they're gone (see
  // extraStudents below, which would otherwise briefly re-add them from the
  // stale membership rows).
  const [movedOutIds, setMovedOutIds] = useState<Set<string>>(() => new Set());
  // Students moved to ANOTHER BRANCH from this page (POST /students/{id}/
  // transfer-branch). Unlike movedOutIds above this is never pruned: the
  // backend ends their memberships in the old branch, so they'd otherwise
  // resurface here as archived ("show archived") rows or, while the legacy
  // GroupDetail.students relation is stale, as live ones. Their old groups
  // belong on the Student Profile page only, not on a group's member list.
  const [branchMovedIds, setBranchMovedIds] = useState<Set<string>>(() => new Set());
  // Students just removed from this group. One that has no /student-groups row
  // at all (listed only by the legacy GroupDetail.students relation) can't be
  // shown as archived from a membership, so it is marked here instead — see
  // combinedStudents.
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (groupDetailData) setStudents(toRealStudents(groupDetailData.data));
  }, [groupDetailData]);
  const [showArchived, setShowArchived] = useState(false);

  // Memberships that are still part of the group (PROBATION / ACTIVE /
  // FROZEN) — the GET /student-groups query above already scopes to this
  // group, the groupId check is just a guard.
  const liveMembershipRows = useMemo(
    () => (studentGroupsData?.rows ?? []).filter(
      (r) => r.status !== "INACTIVE" && r.status !== "DELETED" && (!r.groupId || r.groupId === id)
    ),
    [studentGroupsData, id]
  );

  // GroupDetail.students is the legacy relation — POST /groups/{id}/students/
  // assign (how "Add student" creates a member) isn't guaranteed to write to
  // it, so a freshly added (trial-lesson) student could otherwise be missing from
  // the roster entirely. /student-groups is the authoritative roster (see the
  // comment on studentGroupsData above), so any live membership the legacy
  // relation doesn't list is added here.
  const extraStudents = useMemo<RealGroupStudent[]>(() => {
    if (!groupDetailData) return [];
    const known = new Set(students.map((s) => s.realId));
    const out: RealGroupStudent[] = [];
    liveMembershipRows.forEach((r) => {
      if (!r.studentId || known.has(r.studentId) || movedOutIds.has(r.studentId) || branchMovedIds.has(r.studentId)) return;
      known.add(r.studentId);
      out.push({
        id: students.length + out.length + 1,
        realId: r.studentId,
        name: r.studentName || "—",
        phone: r.studentPhone || "",
        active: true,
        archived: false,
        balance: 0,
      });
    });
    return out;
  }, [groupDetailData, students, liveMembershipRows, movedOutIds, branchMovedIds]);

  useEffect(() => {
    setMovedOutIds((prev) => {
      if (prev.size === 0) return prev;
      const live = new Set(liveMembershipRows.map((r) => r.studentId));
      const next = new Set([...prev].filter((sid) => live.has(sid)));
      return next.size === prev.size ? prev : next;
    });
  }, [liveMembershipRows]);

  // Branch-wide (see the fetch comment above) — narrowed to this group here.
  const archivedRowsForThisGroup = useMemo(
    () => [...inactiveRows, ...deletedRows].filter((r) => r.groupId === id),
    [inactiveRows, deletedRows, id]
  );

  const archivedStudents = useMemo(() => {
    // A student with a live membership (e.g. re-added after being removed)
    // isn't archived here, even though an older INACTIVE row still exists.
    const activeIds = new Set([...students, ...extraStudents].map((s) => s.realId));
    liveMembershipRows.forEach((r) => activeIds.add(r.studentId));
    return deriveArchivedFromMemberships(archivedRowsForThisGroup, activeIds)
      .filter((s) => !branchMovedIds.has(s.realId));
  }, [archivedRowsForThisGroup, students, extraStudents, liveMembershipRows, branchMovedIds]);

  const membershipByStudentId = useMemo(() => {
    const map = new Map<string, StudentGroupRecord>();
    // A student removed via SingleGroup itself (status -> INACTIVE/DELETED)
    // still lingers in GroupDetail.students (the legacy relation `students`
    // above is built from) until that separately-cached query refetches —
    // merging in the two archived-status queries here means this overlay
    // still correctly marks them archived/frozen even during that window,
    // instead of falling back to students' stale "active" default because
    // the unfiltered query alone doesn't carry INACTIVE/DELETED rows.
    // A student who was removed and later re-added has two rows here (the
    // old INACTIVE one and the new live one) — the newer row (by createdAt)
    // must win, otherwise the re-added student would read as archived and
    // their freeze/activate calls would target the dead membership id. The
    // same row appearing in both lists keeps the later (archived-query) copy.
    // A live (PROBATION/ACTIVE/FROZEN) row always beats an archived one no
    // matter what their createdAt values say — freeze/activate/remove must
    // never be aimed at a dead (INACTIVE/DELETED) membership id, which the
    // backend answers with an error that reads as "freeze doesn't work".
    const isLive = (m: StudentGroupRecord) => m.status !== "INACTIVE" && m.status !== "DELETED";
    [...(studentGroupsData?.rows ?? []), ...archivedRowsForThisGroup].forEach((m) => {
      if (!m.studentId) return;
      // Same guard liveMembershipRows uses: a row that names a different
      // group must never supply this roster's status / membership id.
      if (m.groupId && m.groupId !== id) return;
      const prev = map.get(m.studentId);
      if (!prev) { map.set(m.studentId, m); return; }
      if (isLive(m) !== isLive(prev)) {
        if (isLive(m)) map.set(m.studentId, m);
        return;
      }
      if ((m.createdAt ?? "") >= (prev.createdAt ?? "")) map.set(m.studentId, m);
    });
    return map;
  }, [studentGroupsData, archivedRowsForThisGroup, id]);

  // A member of the group's own student list that neither a live nor an archived
  // membership row accounts for — judged once the first page of each list is in.
  // Only then is it worth reading the later pages of the INACTIVE/DELETED lists
  // (the missing row may sit there); otherwise they cost requests for nothing.
  const membershipsReady = Boolean(studentGroupsData) && !inactiveLoading && !deletedLoading;
  const hasUnaccountedMember = useMemo(
    () => membershipsReady && students.some((s) => !membershipByStudentId.has(s.realId) && !branchMovedIds.has(s.realId)),
    [membershipsReady, students, membershipByStudentId, branchMovedIds]
  );
  useEffect(() => {
    if (hasUnaccountedMember) setReadAllPages(true);
  }, [hasUnaccountedMember]);

  // An archived GROUP keeps its students: they did not leave it, it ended with
  // them - and the backend may well have ended their memberships (INACTIVE/DELETED)
  // when the group went to the archive, which would otherwise hide every one of
  // them behind "Show archived students" and leave the roster looking empty. Their
  // rows are read in full from the start (the group's own memberships can sit past
  // the first page of the branch-wide lists) and all of them are listed.
  const groupIsArchived = isArchivedGroupStatus(groupDetailData?.data?.status);
  useEffect(() => {
    if (groupIsArchived) setReadAllPages(true);
  }, [groupIsArchived]);

  // The roster's debt dot is about THIS group: GET /groups/{id} says per member
  // whether they owe here (`buQarzmi`, see toRealStudents), which is all the dot
  // needs - so a group page reads no student list and no per-student profile for it.
  // Only when some member carries no such verdict (an older backend, or a member
  // listed from /student-groups alone) does the signed balance decide instead, and
  // only then is GET /students (first 100 of the branch) read for it, with a
  // GET /students/{id} for each member outside that page (the figure the student
  // profile shows). Without that fallback the dot would read the placeholder 0 and
  // render green even for actual debtors.
  const rosterIds = useMemo(
    () => [...students, ...extraStudents].map((s) => s.realId).filter(Boolean),
    [students, extraStudents]
  );
  const rosterJudged = [...students, ...extraStudents].every((s) => s.debtor !== undefined);
  const { data: allStudentsData } = useAllStudentsQuery(
    { page: 1, limit: 100, branchId: selectedBranchId ?? undefined },
    { skip: !groupDetailData || rosterJudged },
  );
  // Only roster members GET /students (above) didn't return are fetched one by
  // one - and not before that list has arrived.
  const ownBalances = useStudentBalances(
    rosterIds.filter((rid) => !(allStudentsData?.data ?? []).some((s) => s.id === rid)),
    !allStudentsData,
  );
  // The backend's per-group verdict can say "owes" for a student whose account is
  // in credit - a payment recorded without (or against another) group leaves THIS
  // group's own books open while the student's balance, the figure the profile and
  // the hover card show, is positive (+801 154 UZS and still a red dot). So each
  // member flagged as a debtor has the balance read as well (GET /students/{id},
  // through the shared cache - a handful of rows, not the whole roster), and the
  // dot goes red only if that balance is not settled (see combinedStudents).
  const flaggedDebtorIds = useMemo(
    () => [...students, ...extraStudents].filter((s) => s.debtor === true).map((s) => s.realId).filter(Boolean),
    [students, extraStudents]
  );
  const flaggedBalances = useStudentBalances(flaggedDebtorIds, !groupDetailData);
  const balanceByStudentId = useMemo(() => {
    const map = new Map((allStudentsData?.data ?? []).map((s) => [s.id, s.balance]));
    Object.entries(flaggedBalances).forEach(([sid, bal]) => map.set(sid, bal));
    Object.entries(ownBalances).forEach(([sid, bal]) => map.set(sid, bal));
    return map;
  }, [allStudentsData, ownBalances, flaggedBalances]);

  // Overlays each student's real membership status/id (from
  // membershipByStudentId) on top of the neutral GroupDetail-derived
  // defaults — active/archived only change for students a matching
  // /student-groups row was actually found for; everyone else keeps the
  // prior placeholder rather than being guessed at.
  const combinedStudents = useMemo(() => {
    // branchMovedIds is also applied here (not just to extra/archived
    // rows) because `students` is re-seeded from GroupDetail on every refetch
    // and that legacy relation can lag behind the transfer.
    const base = [...students, ...extraStudents, ...archivedStudents]
      .filter((s) => !branchMovedIds.has(s.realId));
    return base.map((s) => {
      const membership = membershipByStudentId.get(s.realId);
      const realBalance = balanceByStudentId.get(s.realId);
      return {
        ...s,
        ...(membership && {
          studentGroupId: membership.id,
          ...groupStatusFlags(membership.status),
          // Day the student came into the group (YYYY-MM-DD) — the default
          // "since when" for activation, so billing runs from the arrival day
          // to the end of the month rather than from whenever staff click.
          joinedAt: membership.joinedAt ? membership.joinedAt.slice(0, 10) : undefined,
          // The membership's own dates decide since when attendance can be
          // marked; what GET /groups/{id} named stays when it carries neither.
          attendanceFrom: attendanceStartDay(membership.joinedAt, membership.paymentStartDate) ?? s.attendanceFrom,
        }),
        ...(!membership && removedIds.has(s.realId) && groupStatusFlags("INACTIVE")),
        ...(realBalance !== undefined && { balance: realBalance }),
        // A student whose balance is 0 or in credit is not a debtor, whatever
        // the group-level flag says. Only a balance that is really known counts -
        // until it arrives the backend's verdict stands.
        ...(s.debtor && realBalance !== undefined && classifyBalance(realBalance) !== "debtor" && { debtor: false }),
      };
    });
  }, [students, extraStudents, archivedStudents, membershipByStudentId, balanceByStudentId, branchMovedIds, removedIds]);

  // The Add student modal searches the whole student list itself (GET
  // /students?search=) — this only tells it who is already in this group so
  // those rows are marked instead of being addable a second time.
  const memberStatusById = useMemo(() => {
    const map: Record<string, "active" | "archived"> = {};
    combinedStudents.forEach((s) => { map[s.realId] = s.archived ? "archived" : "active"; });
    return map;
  }, [combinedStudents]);

  const visibleStudents = useMemo(
    () => combinedStudents.filter((s) => showArchived || groupIsArchived || !s.archived),
    [combinedStudents, showArchived, groupIsArchived]
  );

  // "Newest"/"Oldest" sort by when the student joined THIS group (their
  // /student-groups membership joinedAt, falling back to that row's
  // createdAt) — the closest real signal to "when were they added". Memoised
  // so the tabs below, which are handed this array, only re-render when the
  // roster itself changes and not on every hover or dialog toggle.
  const sortedStudents = useMemo(() => {
    const joinedTimeOf = (uid: string): string => {
      const m = membershipByStudentId.get(uid);
      return m?.joinedAt ?? m?.createdAt ?? "";
    };
    return [...visibleStudents].sort((a, b) => {
      // compareNames, not a bare localeCompare: a name typed with a space in front
      // (" Aziz") or in another case must not jump out of its A->Z place.
      if (sortBy === "za") return compareNames(b.name, a.name);
      if (sortBy === "newest") return joinedTimeOf(b.realId).localeCompare(joinedTimeOf(a.realId));
      if (sortBy === "oldest") return joinedTimeOf(a.realId).localeCompare(joinedTimeOf(b.realId));
      return compareNames(a.name, b.name);
    });
  }, [visibleStudents, sortBy, membershipByStudentId]);

  const otherGroups = useMemo(
    () => moveTargetGroups.filter((g) => g.id !== id),
    [moveTargetGroups, id]
  );

  // A group lives in its course's branch. The edit form narrows these lists to
  // that branch (picking a course of another branch would move the group there)
  // and has a Branch select to move the group on purpose, so it gets every
  // course/room with its branch and the group's own branch.
  const editBranchId = useMemo(
    () => branchIdOf((allCoursesData?.data ?? []).find((c) => c.id === groupDetailData?.data.courseId)),
    [allCoursesData, groupDetailData]
  );
  const editGroupBranch = useMemo(() => {
    if (!editBranchId) return null;
    const name = accessibleBranches.find((b) => b.id === editBranchId)?.name
      ?? allBranchesData?.data.find((b) => b.id === editBranchId)?.name
      ?? (allCoursesData?.data ?? []).find((c) => c.id === groupDetailData?.data.courseId)?.branch?.name
      ?? "";
    return { id: editBranchId, name };
  }, [editBranchId, accessibleBranches, allBranchesData, allCoursesData, groupDetailData]);
  const courseOptions = useMemo(
    () => (allCoursesData?.data ?? []).map((c) => ({ id: c.id, name: c.name, months: c.months, branchId: branchIdOf(c) })),
    [allCoursesData]
  );
  const roomOptions = useMemo(
    () => (allRoomsData?.data ?? []).map((r) => ({ id: r.id, name: r.name, branchId: branchIdOf(r) })),
    [allRoomsData]
  );

  // Prefill source for the Edit drawer: the for-edit snapshot (only if it is
  // for THIS group — the lazy query keeps the last result across groups), with
  // the group's own teachers as a fallback when it doesn't list any, so the
  // current teacher is always pre-selected.
  const editGroupData = useMemo(() => {
    const detail = groupDetailData?.data;
    if (!detail) return undefined;
    const forEdit = groupForEditData?.data;
    if (!forEdit || forEdit.id !== detail.id) return detail;
    return {
      ...detail,
      ...forEdit,
      teachers: forEdit.teachers?.length ? forEdit.teachers : detail.teachers,
    };
  }, [groupDetailData, groupForEditData]);

  // Student dot menu
  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);
  const [selectedStudent, setSelectedStudent] = useState<RealGroupStudent | null>(null);

  // Student hover card
  const [hoverStudent, setHoverStudent] = useState<ReturnType<typeof buildHoverData> | null>(null);
  // The notes added with "Add new note" (POST /students/{id}/comments) of the
  // student the card is open for - read only while it is open. A note saved
  // from this page invalidates the list, so the next hover shows it.
  const { currentData: hoverComments } = useStudentCommentsQuery(hoverStudent?.uid ?? "", { skip: !hoverStudent });
  const hoverNotes = useMemo(
    () => [...(hoverComments ?? [])]
      .filter((c) => c.text.trim())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, HOVER_NOTES_SHOWN)
      .map((c) => ({ id: c.id, text: c.text, date: c.createdAt ? formatDate(c.createdAt).replace("—", "") : "" })),
    [hoverComments],
  );
  const [hoverAnchorEl, setHoverAnchorEl] = useState<HTMLElement | null>(null);
  const hoverTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  // GroupDetail.students only carries {id,name,role,photo,phone} — no
  // balance/dates — so the hover card's real numbers are fetched lazily via
  // GET /students/{id} once hovered, keyed here to ignore a stale response
  // if the user has since moved on to a different student.
  const hoverRequestId = useRef<string | null>(null);

  // Drawers
  const [smsOpen, setSmsOpen] = useState(false);
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Student action states
  const [freezeOpen, setFreezeOpen] = useState(false);
  const [activateOpen, setActivateOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [graduateTrialOpen, setGraduateTrialOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [removeReasonId, setRemoveReasonId] = useState<string>("");
  const [removeComment, setRemoveComment] = useState("");
  const [removeRecalculate, setRemoveRecalculate] = useState(false);
  const [removeScope, setRemoveScope] = useState<"current" | "all">("current");
  // "Delete student" side of the dialog's toggle — ends every membership,
  // archives the account and then deletes it (DELETE /students/{id}).
  const [removeDeleteMode, setRemoveDeleteMode] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  if (groupLoading) {
    return (
      <Box p={4} sx={{ display: "flex", justifyContent: "center" }}><CircularProgress /></Box>
    );
  }

  if (!group || !groupDetailData) {
    return (
      <Box p={4}><Typography>{t("singleGroup.notFound")}</Typography></Box>
    );
  }

  // The group's branch isn't in GroupDetail directly — it's derived from its
  // course, which does carry a nested branch object (Course.branch.name).
  const groupCourse = allCoursesData?.data.find((c) => c.id === groupDetailData.data.courseId);
  const branchName = groupCourse?.branch?.name;

  // GET /branches returns every branch regardless of status, including
  // soft-deleted ones (status: "DELETED") and deactivated ones (status:
  // "INACTIVE") — Header's own branch dropdown already filters to ACTIVE
  // only for this exact reason; this picker didn't, so staff could transfer
  // a student into a branch that no longer exists.
  const branchOptions = (allBranchesData?.data ?? [])
    .filter((b) => b.status === "ACTIVE")
    .map((b) => ({ id: b.id, name: b.name }));

  const handleOpenMenu = (e: React.MouseEvent<HTMLElement>, student: RealGroupStudent) => {
    e.stopPropagation();
    // The hover card is armed by simply moving the pointer onto the row (to
    // reach the "..." button) — left alone it pops up ~200ms later on top of
    // the freshly opened actions menu and swallows clicks meant for its items.
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    if (leaveTimeout.current) clearTimeout(leaveTimeout.current);
    hoverRequestId.current = null;
    setHoverStudent(null);
    setHoverAnchorEl(null);
    setMenuAnchor(e.currentTarget);
    setSelectedStudent(student);
  };
  const handleCloseMenu = () => setMenuAnchor(null);

  // uid — talabaning haqiqiy backend UUID'si (RealGroupStudent.realId /
  // buildHoverData'dan uid maydoni orqali keladi), profilga shu bilan o'tamiz.
  const handleGoToProfile = (uid: string) => {
    setHoverStudent(null);
    setHoverAnchorEl(null);
    navigate(`/students/${uid}`);
  };

  // `detail` (GET /students/{id}) carries the real balance/status/dates that
  // GroupDetail.students doesn't — when present, it takes priority over the
  // group-summary placeholder so the card shows real numbers instead of 0.
  function buildHoverData(student: RealGroupStudent, detail?: StudentDetail | null) {
    // joinedAt comes from this group's own /student-groups membership row —
    // distinct from detail.groupsStart (activatedAt), which reflects the
    // student's earliest group across the whole account, not this group.
    const membership = membershipByStudentId.get(student.realId);
    return {
      id: student.id,
      uid: student.realId,
      name: detail?.name ?? student.name,
      phone: detail?.phone ?? student.phone,
      active: detail ? detail.status === "ACTIVE" : student.active,
      groupStatus: student.groupStatus,
      status: detail?.status,
      // Before GET /students/{id} resolves, only a balance that was really
      // loaded counts — the roster placeholder 0 must not read as "0 UZS".
      balance: detail?.balance ?? balanceByStudentId.get(student.realId),
      addedAt: detail?.createdAt ? formatDate(detail.createdAt) : student.addedAt,
      // This group's own billing start (membership.paymentStartDate), not the
      // account-wide detail.groupsStart — absent for a trial membership.
      activatedAt: membership?.paymentStartDate ? formatDate(membership.paymentStartDate) : undefined,
      joinedAt: membership?.joinedAt ? formatDate(membership.joinedAt) : undefined,
      // Read-only — GET /students/{id} returns this, but no endpoint in this
      // app can write it, so "Add new note" (StudentActionsMenu) can't save
      // to it yet.
      note: detail?.description || detail?.comment || undefined,
      frozenAt: student.frozenAt,
    };
  }

  const handleStudentMouseEnter = (e: React.MouseEvent<HTMLElement>, student: RealGroupStudent) => {
    if (menuAnchor) return;
    if (leaveTimeout.current) clearTimeout(leaveTimeout.current);
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    const target = e.currentTarget;
    hoverTimeout.current = setTimeout(() => {
      setHoverStudent(buildHoverData(student));
      setHoverAnchorEl(target);
      hoverRequestId.current = student.realId;
      // `true`: a student already read (hovered before, or read for the balance
      // column) is shown from the cache instead of being requested on every
      // hover. Any change to a student invalidates the "student" tag, so the
      // cached answer is never older than the last change.
      fetchStudentDetail(student.realId, true)
        .then((res) => {
          if (hoverRequestId.current !== student.realId || !res.data) return;
          setHoverStudent(buildHoverData(student, res.data.data));
        })
        .catch(() => {});
    }, student.active ? 200 : 80);
  };

  const handleStudentMouseLeave = () => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    leaveTimeout.current = setTimeout(() => {
      setHoverStudent(null);
      setHoverAnchorEl(null);
      hoverRequestId.current = null;
    }, 300);
  };

  const handleHoverCardMouseEnter = () => {
    if (leaveTimeout.current) clearTimeout(leaveTimeout.current);
  };

  const handleHoverCardMouseLeave = () => {
    leaveTimeout.current = setTimeout(() => {
      setHoverStudent(null);
      setHoverAnchorEl(null);
    }, 250);
  };

  // The freeze/unfreeze/status endpoints are keyed on the LIVE membership's
  // own id (never the student id, never a dead INACTIVE/DELETED row). The id
  // captured on the roster row is normally right, but it comes from a cached
  // overlay — so it is re-resolved here: first from the current live rows,
  // then (if the cache has nothing, e.g. the row was created a moment ago)
  // straight from GET /student-groups, taking the newest live row.
  const resolveLiveMembershipId = async (student: RealGroupStudent): Promise<string | undefined> => {
    const cached = liveMembershipRows.find((r) => r.studentId === student.realId);
    if (cached?.id) return cached.id;
    if (id) {
      try {
        const found = await fetchNewMembership({ groupId: id, studentId: student.realId, limit: 20 }).unwrap();
        const live = found.rows
          .filter((r) => r.status !== "INACTIVE" && r.status !== "DELETED"
            && (!r.groupId || r.groupId === id) && (!r.studentId || r.studentId === student.realId))
          .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
        if (live[0]?.id) return live[0].id;
      } catch {
        // Fall through to the id already on the row.
      }
    }
    return student.studentGroupId;
  };

  const handleFreezeConfirm = async (data: { reason: string; startDate: string; recalculateBalance: boolean }) => {
    if (!selectedStudent) return;
    const studentGroupId = await resolveLiveMembershipId(selectedStudent);
    if (!studentGroupId) {
      toast.error(t("singleGroup.freezeModal.toast.error"));
      return;
    }
    try {
      // POST /student-groups/{id}/freeze (Swagger): {id} is the membership's
      // own id (StudentGroupRecord.id), not the student id — startDate is
      // required. The "Recalculate the balance" checkbox goes along as
      // `recalculateBalance` (only when ticked): the backend has to bill just
      // the days before startDate and drop the frozen days' charge, so a student
      // frozen on the day billing began owes nothing. The membership's real
      // status (FROZEN) comes back through the studentGroup/group tag
      // invalidation and combinedStudents' overlay — no local optimistic patch,
      // same pattern as handleRestoreConfirm/handleBackToTrialLesson.
      const { recalculateIgnored } = await freezeMembership(freezeStudentGroup, {
        id: studentGroupId,
        startDate: data.startDate,
        reason: data.reason.trim() || undefined,
        recalculateBalance: data.recalculateBalance || undefined,
      });
      if (recalculateIgnored) toast.showToast(t("singleGroup.freezeModal.toast.notRecalculated"), "warning");
      else toast.success(t("singleGroup.freezeModal.toast.success"));
      setFreezeOpen(false);
    } catch (err) {
      // Backend message + HTTP status (the request/response itself is also in
      // the console — see logStudentGroupAction in groupsApi).
      const detail = describeApiError(err);
      const generic = t("singleGroup.freezeModal.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  const handleActivateConfirm = async (paymentStartDate: string) => {
    if (!selectedStudent || !id) return;
    const studentGroupId = await resolveLiveMembershipId(selectedStudent);
    if (!studentGroupId) {
      toast.error(t("singleGroup.activateModal.toast.notFound"));
      return;
    }
    // FROZEN -> ACTIVE: POST /student-groups/{id}/unfreeze {endDate} followed by
    // PATCH /student-groups/{id} {paymentStartDate} — the same combo
    // handleGraduateTrialConfirm uses to record which date the backend should
    // calculate this membership's payment/debt accounting from (per PATCH
    // .../status's own doc comment: "Agar ACTIVE qilinsa, to'lov hisobi
    // boshlanadi"). Both go out as ONE mutation (see activateFrozenStudentGroup),
    // so the roster is read again once, not once per step.
    //
    // The freeze must END on the date billing should START. It used to end
    // "today", which made the whole [freeze start .. today] stretch a frozen
    // (non-billable) period — a student added on the 1st and activated on the
    // 10th with "since 1st" was still billed only from the 10th. The end date
    // is therefore the picked date, but never before the freeze's own start
    // (the backend rejects an end before the start): the mutation reads that
    // start from the membership's ACTIVE freeze record, falling back to the
    // join date.
    //
    // Once the unfreeze has gone through the student IS active, so a failure of
    // the date step alone (`dateError`) must not read as "activation failed".
    try {
      const { dateError } = await activateFrozenStudentGroup({
        id: studentGroupId,
        studentId: selectedStudent.realId,
        groupId: id,
        paymentStartDate,
        fallbackFreezeStart: selectedStudent.joinedAt,
      }).unwrap();
      setActivateOpen(false);
      if (dateError) {
        const detail = describeApiError(dateError);
        const generic = t("singleGroup.activateModal.toast.dateError");
        toast.error(detail ? `${generic}: ${detail}` : generic);
      } else {
        toast.success(t("singleGroup.activateModal.toast.success"));
      }
    } catch (err) {
      const detail = describeApiError(err);
      const generic = t("singleGroup.activateModal.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  const handleExportExcel = async () => {
    if (!id) return;
    try {
      const blob = await fetchGroupExcel(id).unwrap();
      downloadExcelBlob(blob, `${group.name || "group"}-students`, branchName);
    } catch {
      toast.error(t("singleGroup.leftPanel.exportError"));
    }
  };

  const isSelectedArchived = Boolean(selectedStudent?.archived);
  const isSelectedFrozen = selectedStudent?.groupStatus === "FROZEN";
  const isSelectedTrial = selectedStudent?.groupStatus === "PROBATION";

  // Bringing an archived (INACTIVE/DELETED) membership back with "Activate":
  // one PATCH /student-groups/{id} sets status ACTIVE and paymentStartDate
  // together — the same call StudentProfile's and the Archive page's restore
  // make — so payment accounting starts on the date staff pick (the day the
  // student comes back), never from "now" or the old join date. Carrying the
  // student's previous balance over is up to the backend.
  const handleRestoreConfirm = async (paymentStartDate: string) => {
    const target = selectedStudent;
    setRestoreOpen(false);
    if (!target?.studentGroupId) {
      toast.error(t("singleGroup.activateModal.toast.error"));
      return;
    }
    try {
      await updateStudentGroup({ id: target.studentGroupId, status: "ACTIVE", paymentStartDate }).unwrap();
      toast.success(t("singleGroup.activateModal.toast.success"));
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.activateModal.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  // "Back to trial lesson" uses PATCH /student-groups/{id}/status (Swagger:
  // status is required) to put an archived membership on PROBATION.

  const handleBackToTrialLesson = async () => {
    const target = selectedStudent;
    handleCloseMenu();
    if (!target?.studentGroupId) {
      toast.error(t("singleGroup.studentActionsMenu.toast.error"));
      return;
    }
    try {
      await updateStudentGroupStatus({ id: target.studentGroupId, status: "PROBATION" }).unwrap();
      toast.success(t("singleGroup.studentActionsMenu.toast.backToTrial"));
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.studentActionsMenu.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  // Promotes a PROBATION (trial-lesson) membership to ACTIVE via the
  // dedicated POST /student-groups/{id}/graduate-trial (Swagger: no request
  // body) — unlike the two-step PATCH .../status + PATCH .../{id} this used
  // to do by hand, this endpoint also activates the student's account if it
  // was inactive and converts their lead to CONVERTED when they came in
  // through one, neither of which the manual version ever did. Swagger
  // shows no body for graduate-trial itself, so the admin-picked
  // paymentStartDate is still applied as a follow-up PATCH /student-groups/
  // {id} (same call as before) once the promotion itself has gone through.
  const handleGraduateTrialConfirm = async (paymentStartDate: string) => {
    const target = selectedStudent;
    setGraduateTrialOpen(false);
    if (!target?.studentGroupId) {
      toast.error(t("singleGroup.graduateTrialModal.toast.error"));
      return;
    }
    // Both calls are ONE mutation (see activateTrialStudentGroup), so the roster
    // is read again once. Reported separately: once the promotion went through
    // the student IS active, so a failure of the date step alone (`dateError`)
    // must not read as "activation failed" (staff would retry, and the billing
    // date would never be set).
    try {
      const { dateError } = await activateTrialStudentGroup({ id: target.studentGroupId, paymentStartDate }).unwrap();
      if (dateError) {
        const detail = extractApiError(dateError);
        const generic = t("singleGroup.graduateTrialModal.toast.dateError");
        toast.error(detail ? `${generic}: ${detail}` : generic);
      } else {
        toast.success(t("singleGroup.graduateTrialModal.toast.success"));
      }
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.graduateTrialModal.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  const resetRemoveState = () => {
    setRemoveReasonId("");
    setRemoveComment("");
    setRemoveRecalculate(false);
    setRemoveScope("current");
    setRemoveDeleteMode(false);
  };

  const handleCloseRemove = () => {
    setRemoveOpen(false);
    resetRemoveState();
  };

  const handleRemoveStudent = async () => {
    if (!selectedStudent || !id || isRemoving) return;
    const studentId = selectedStudent.realId;
    const args = { studentId, reasonId: removeReasonId || undefined, comment: removeComment };
    setIsRemoving(true);
    try {
      // "All groups" and "Delete student" are account-level: the flow shared
      // with Students and StudentProfile (see useArchiveStudent) ends every live
      // membership the student has — this group's included, whether or not it is
      // in the cached roster rows — archives the account and, for "Delete
      // student", deletes it. "Delete student" locks the scope radios to "all".
      if (removeDeleteMode) await deleteStudentFlow(args);
      else if (removeScope === "all") await archiveStudentFlow(args);
      // "Current group" ends just this group's membership(s); the cached live
      // rows save a lookup (see leaveGroup for a member that has none).
      else {
        const left = await leaveGroup({
          ...args,
          groupId: id,
          studentGroupIds: liveMembershipRows.filter((r) => r.studentId === studentId).map((r) => r.id),
        });
        // Nothing changed on the backend: say so instead of hiding the student
        // until the next reload, when they would be back.
        if (left === "not-found") {
          toast.error(t("singleGroup.removeStudentDialog.toast.notFound"));
          return;
        }
      }

      setRemovedIds((prev) => new Set(prev).add(studentId));
      toast.success(t(removeDeleteMode
        ? "singleGroup.removeStudentDialog.toast.deleted"
        : "singleGroup.removeStudentDialog.toast.removed"));
      setRemoveOpen(false);
      resetRemoveState();
    } catch (err) {
      const detail = describeApiError(err);
      const generic = t("singleGroup.removeStudentDialog.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    } finally {
      setIsRemoving(false);
    }
  };

  const handleAddStudentSubmit = async ({ studentId, joinedAt, customPrice, discountReason }: AddStudentPayload) => {
    if (!id) return;
    // POST /groups/{id}/students/assign (see assignStudentsToGroup in groupsApi)
    // is the one way a member is added. joinedAt ("since when") is optional.
    // Business rule: a new student joins on PROBATION (a trial lesson) and
    // stays there — never frozen — until staff graduate the trial. No
    // paymentStartDate and never ACTIVE: going through ACTIVE, even briefly,
    // would trigger PATCH .../status's documented "payment accounting starts"
    // side effect before a staff member meant it to. The endpoint takes no
    // price, so customPrice / discountReason are applied to the new
    // membership below.
    try {
      await assignStudentsToGroup({ id, studentIds: [studentId], status: "PROBATION", joinedAt }).unwrap();
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.addStudentDrawer.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
      return;
    }
    setAddStudentOpen(false);
    // An explicit re-add must show up even if this student was moved out of
    // this group (or to another branch) earlier in this session.
    setMovedOutIds((prev) => { if (!prev.has(studentId)) return prev; const next = new Set(prev); next.delete(studentId); return next; });
    setBranchMovedIds((prev) => { if (!prev.has(studentId)) return prev; const next = new Set(prev); next.delete(studentId); return next; });

    toast.success(t("singleGroup.addStudentDrawer.toast.success"));
    if (customPrice === undefined) return;
    // The assign response names no membership, so its id is looked up via
    // GET /student-groups. The student WAS added — only this follow-up can
    // fail — so it gets a narrower warning than the generic add-failed error
    // above, carrying the backend's message + HTTP status (the failed request
    // is also in the console — see logStudentGroupAction in groupsApi).
    try {
      const found = await fetchNewMembership({ groupId: id, studentId, limit: 1 }).unwrap();
      const newMembershipId = found.rows[0]?.id;
      if (!newMembershipId) throw new Error("new membership id not found");
      await updateStudentGroup({ id: newMembershipId, customPrice, discountReason }).unwrap();
    } catch (err) {
      const detail = describeApiError(err);
      const generic = t("singleGroup.addStudentDrawer.toast.priceError");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  // `moveFrom` is the day the student leaves this group. Payment here is closed on
  // the day before it (paymentEndDate, see transferEndDate), so a move dated in the
  // past is not billed here up to today as well.
  //
  // The new group gets NO paymentStartDate: sending one would start billing there
  // from the move. The student lands there on a trial lesson (PROBATION) instead -
  // payment is not calculated while it lasts - and billing starts when staff
  // activate them in the new group ("Finish trial lesson"), from the day they pick
  // (today by default, any earlier day if they say so). The days in between are
  // billed in neither group.
  const handleMoveStudent = async (newGroupId: string, reason: string, moveFrom: string) => {
    if (!selectedStudent || !id) return;
    try {
      // The day payment began here: this group's own billing start, else the day they joined.
      const oldStart = membershipByStudentId.get(selectedStudent.realId)?.paymentStartDate ?? selectedStudent.joinedAt;
      const paymentEndDate = transferEndDate(moveFrom, oldStart);
      await transferStudent({
        id,
        studentId: selectedStudent.realId,
        newGroupId,
        reason,
        ...(paymentEndDate && { paymentEndDate }),
      }).unwrap();
      toast.success(t("singleGroup.moveStudentDialog.toast.success"));
      // Business rule (same as a freshly added member): a transferred student
      // must NOT land ACTIVE in the new group — the backend creates the new
      // membership active, so it is put on PROBATION (a trial lesson) right
      // away and staff graduate the trial later. Best effort: the transfer
      // itself already succeeded.
      try {
        const found = await fetchNewMembership({ groupId: newGroupId, studentId: selectedStudent.realId, limit: 20 }).unwrap();
        const live = found.rows.find((m) => m.status !== "INACTIVE" && m.status !== "DELETED");
        if (live && live.status !== "PROBATION") {
          await updateStudentGroupStatus({ id: live.id, status: "PROBATION" }).unwrap();
        }
      } catch (err) {
        const detail = describeApiError(err);
        const generic = t("singleGroup.moveStudentDialog.toast.trialError");
        toast.error(detail ? `${generic}: ${detail}` : generic);
      }
      // Drop them from this (source) group's roster right away instead of
      // waiting on the "group"/"studentGroup" tag refetch — transfer moves
      // them to a different group entirely, so there's nothing left here to
      // reconcile via the membership overlay the way freeze/archive do.
      const movedRealId = selectedStudent.realId;
      setStudents((prev) => prev.filter((s) => s.realId !== movedRealId));
      setMovedOutIds((prev) => new Set(prev).add(movedRealId));
      setMoveOpen(false);
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.moveStudentDialog.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  const handleMoveToBranch = async (branchId: string, reason: string | undefined, paymentEndDate: string): Promise<boolean> => {
    if (!selectedStudent) return false;
    try {
      // POST /students/{id}/transfer-branch — Swagger body {newBranchId,
      // reason, paymentEndDate}. Like the sibling group-transfer endpoint (which 400s
      // without one), `reason` is always sent: the typed one, or a
      // localized default when the field is left empty.
      const movedRealId = selectedStudent.realId;
      await transferStudentBranch({
        id: movedRealId,
        newBranchId: branchId,
        reason: reason?.trim() || t("singleGroup.studentActionsMenu.moveToBranchModal.defaultReason"),
        paymentEndDate,
      }).unwrap();
      toast.success(t("singleGroup.studentActionsMenu.moveToBranchModal.toast.success"));
      // The backend ends the student's memberships in the old branch (see
      // TransferStudentBranchRequest in studentsApi/types.d.ts) and the
      // mutation's tags ("student"/"group"/"studentGroup") refetch the roster
      // — but that lags, and the ended rows would then resurface under "show
      // archived". Take the student off THIS group's member list right away
      // and for good (branchMovedIds); their old groups remain visible on the
      // Student Profile page, which reads its own data.
      setStudents((prev) => prev.filter((s) => s.realId !== movedRealId));
      setBranchMovedIds((prev) => new Set(prev).add(movedRealId));
      setHoverStudent(null);
      setHoverAnchorEl(null);
      return true;
    } catch (err) {
      const apiDetail = extractApiError(err);
      const generic = t("singleGroup.studentActionsMenu.moveToBranchModal.toast.error");
      toast.error(apiDetail ? `${generic}: ${apiDetail}` : generic);
      return false;
    }
  };

  const handleSaveGroup = async (data: Omit<UpdateGroupRequest, "id">, moveToBranchId: string | null) => {
    if (!id) return;
    try {
      // A move is just the new courseId (the group follows its course); no
      // x-branch-id of the target is sent - see Groups.tsx handleSave.
      await updateGroup({ id, ...data }).unwrap();
      setEditOpen(false);
      if (moveToBranchId) {
        const name = accessibleBranches.find((b) => b.id === moveToBranchId)?.name
          ?? allBranchesData?.data.find((b) => b.id === moveToBranchId)?.name
          ?? "";
        toast.success(t("groups.toast.moved", { branch: name }));
        // The group has left the branch this page may be scoped to - go back to the list.
        navigate("/groups");
      } else {
        toast.success(t("singleGroup.editGroupDrawer.toast.success"));
      }
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.editGroupDrawer.toast.error");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  // "Delete" on this page is the same archive toggle used everywhere else in
  // the app (PATCH /groups/{id}/toggle-status -> INACTIVE), not a real
  // DELETE — the group can be restored from the Archive page afterwards.
  const handleDeleteConfirm = async () => {
    setDeleteConfirmOpen(false);
    if (!id) return;
    try {
      await toggleGroupStatus(id).unwrap();
      toast.success(t("singleGroup.leftPanel.toast.statusToggled"));
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("singleGroup.leftPanel.toast.statusToggleError");
      toast.error(detail ? `${generic}: ${detail}` : generic);
    }
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "var(--color-surface-alt)" }}>
      {/* PAGE TITLE */}
      <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" rowGap={0.5} px={3} pt={3} pb={2}>
        <Typography
          variant="h5" fontWeight={700}
          sx={{ cursor: "pointer", "&:hover": { textDecoration: "underline" } }}
          onClick={() => navigate(-1)}
        >
          {group.name}
        </Typography>
        <Typography variant="h5" color="text.secondary">·</Typography>
        <Typography variant="h5" fontWeight={700}>{group.course}</Typography>
        <Typography variant="h5" color="text.secondary">·</Typography>
        <Typography
          variant="h5" fontWeight={700}
          sx={{ cursor: "pointer", color: "#185FA5", "&:hover": { textDecoration: "underline" } }}
          onClick={() => teacher && navigate(`/teachers/${teacher.id}`)}
        >
          {group.teacher}
        </Typography>
      </Stack>

      <Stack direction={{ xs: "column", md: "row" }} gap={2} px={3} pb={3} alignItems="flex-start">
        {/* ── LEFT PANEL ── */}
        <Paper sx={{ width: { xs: "100%", md: 340, lg: 380 }, flexShrink: 0, borderRadius: 3, p: 2.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Box>
              <Typography fontSize={14}><b>{t("singleGroup.leftPanel.course")}:</b> {group.course}</Typography>
              <Typography fontSize={14}><b>{t("singleGroup.leftPanel.teacher")}:</b> {group.teacher}</Typography>
              <Typography fontSize={14}>
                <b>{t("singleGroup.leftPanel.price")}:</b> {group.price ? `${group.price.toLocaleString()} UZS` : "—"}
              </Typography>
              <Typography fontSize={14}><b>{t("singleGroup.leftPanel.time")}:</b> {group.days} · {group.lessonStartTime}</Typography>
            </Box>

            <Stack spacing={1}>
              <ActionIconBtn
                label={t("singleGroup.leftPanel.editGroup")}
                onClick={() => { if (id) fetchGroupForEdit(id); setEditOpen(true); }}
                color="#1976d2"
              >
                <MdEdit size={16} color="#1976d2" />
              </ActionIconBtn>
              <ActionIconBtn label={t("singleGroup.leftPanel.sendSms")} onClick={() => setSmsOpen(true)} color="#f57c00">
                <MdEmail size={16} color="#f57c00" />
              </ActionIconBtn>
              <ActionIconBtn label={t("singleGroup.leftPanel.addStudent")} onClick={() => setAddStudentOpen(true)} color="#1976d2">
                <GoPlus size={16} color="#1976d2" />
              </ActionIconBtn>
              <ActionIconBtn label={t("singleGroup.leftPanel.deleteGroup")} onClick={() => setDeleteConfirmOpen(true)} color="#d32f2f">
                <MdDelete size={16} color="#d32f2f" />
              </ActionIconBtn>
            </Stack>
          </Stack>

          <Divider sx={{ my: 1.5 }} />

          <Typography fontSize={14}><b>{t("singleGroup.leftPanel.rooms")}:</b> {group.room}</Typography>
          <Typography fontSize={14}><b>{t("singleGroup.leftPanel.roomCapacity")}:</b> {group.roomCapacity ?? 30}</Typography>

          <Box
            sx={{
              mt: 1.5, p: 1.5, borderRadius: 2,
              bgcolor: "var(--color-surface-alt)", border: "1px solid var(--color-border)",
            }}
          >
            <Stack direction="row" alignItems="center" spacing={0.8} mb={1}>
              <MdCalendarToday size={14} color="var(--color-text-secondary)" />
              <Typography
                fontSize={11.5} fontWeight={700} color="text.secondary"
                sx={{ textTransform: "uppercase", letterSpacing: 0.4 }}
              >
                {t("singleGroup.leftPanel.trainingDates")}
              </Typography>
            </Stack>

            {group.startDate || group.endDate ? (
              <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" rowGap={1}>
                <Box>
                  <Typography fontSize={10.5} color="text.secondary">
                    {t("singleGroup.leftPanel.trainingStart")}
                  </Typography>
                  <Typography fontSize={13.5} fontWeight={600} color="var(--color-text-primary)">
                    {formatTrainingDate(group.startDate)}
                  </Typography>
                </Box>
                <Typography fontSize={14} color="#c1c7d0">→</Typography>
                <Box>
                  <Typography fontSize={10.5} color="text.secondary">
                    {t("singleGroup.leftPanel.trainingEnd")}
                  </Typography>
                  <Typography fontSize={13.5} fontWeight={600} color="var(--color-text-primary)">
                    {formatTrainingDate(group.endDate)}
                  </Typography>
                </Box>
              </Stack>
            ) : (
              <Typography fontSize={13} color="text.secondary">
                {t("singleGroup.leftPanel.notScheduled")}
              </Typography>
            )}
          </Box>

          <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" rowGap={0.5} mt={1.25}>
            {branchName && (
              <Typography fontSize={13} color="text.secondary">
                {t("singleGroup.header.branch")}: <b>{branchName}</b>
              </Typography>
            )}
            {branchName && id && (
              <Typography fontSize={12} color="text.secondary" sx={{ opacity: 0.4 }}>·</Typography>
            )}
            {id && (
              <Typography fontSize={12} color="text.secondary" sx={{ opacity: 0.55 }}>
                {t("singleGroup.header.groupId")}: #{id}
              </Typography>
            )}
          </Stack>

          <Divider sx={{ my: 1.5 }} />

          <Select
            size="small" fullWidth value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            sx={{
              mb: 1.5, fontSize: 14, borderRadius: "8px",
              "& .MuiOutlinedInput-notchedOutline": { borderColor: sortBy !== "az" ? "primary.main" : undefined },
            }}
          >
            <MenuItem value="az" sx={{ fontWeight: sortBy === "az" ? 700 : 400 }}>{t("singleGroup.leftPanel.sortAZ")}</MenuItem>
            <MenuItem value="za" sx={{ fontWeight: sortBy === "za" ? 700 : 400 }}>{t("singleGroup.leftPanel.sortZA")}</MenuItem>
            <MenuItem value="newest" sx={{ fontWeight: sortBy === "newest" ? 700 : 400 }}>{t("singleGroup.leftPanel.sortNewest")}</MenuItem>
            <MenuItem value="oldest" sx={{ fontWeight: sortBy === "oldest" ? 700 : 400 }}>{t("singleGroup.leftPanel.sortOldest")}</MenuItem>
          </Select>

          {/* Student list */}
          <List dense disablePadding>
            {sortedStudents.map((s, i) => {
              // A trial lesson and a freeze tint the name (see GROUP_STATUS_STYLE);
              // ACTIVE and archived members keep a plain one.
              const pill = s.groupStatus === "PROBATION" || s.groupStatus === "FROZEN" ? GROUP_STATUS_STYLE[s.groupStatus] : undefined;
              const isArchived = Boolean(s.archived);
              return (
                <ListItem
                  key={`${s.id}-${isArchived ? "arch" : "active"}`}
                  disablePadding
                  sx={{
                    gap: 1,
                    py: 0.5,
                    pl: 0.5,
                    borderRadius: 1.5,
                    cursor: "pointer",
                    transition: "background 0.15s",
                    opacity: isArchived ? 0.75 : 1,
                    "&:hover": { backgroundColor: pill ? "var(--color-primary-surface)" : "var(--color-surface-alt)" },
                  }}
                  onMouseEnter={(e) => handleStudentMouseEnter(e, s)}
                  onMouseLeave={handleStudentMouseLeave}
                  onClick={() => handleGoToProfile(s.realId)}
                >
                  <Typography fontSize={12} color="text.secondary" sx={{ minWidth: 22, flexShrink: 0 }}>
                    {i + 1}
                  </Typography>
                  <StudentStatusDot active={s.active && s.groupStatus !== "PROBATION"} archived={s.archived} balance={s.balance} debtor={s.debtor} />
                  {/* Name and phone share one row: the name takes the remaining
                      width and truncates, the phone always keeps its own. */}
                  <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography
                      component="span"
                      noWrap
                      title={s.name}
                      fontSize={13}
                      fontWeight={500}
                      sx={{
                        px: pill ? 1 : 0,
                        py: pill ? 0.35 : 0,
                        borderRadius: pill ? "6px" : 0,
                        backgroundColor: pill?.background ?? "transparent",
                        color: isArchived ? "dimgray" : pill?.color ?? "var(--color-text-primary)",
                        textDecoration: isArchived ? "line-through" : "none",
                      }}
                    >
                      {s.name}
                    </Typography>
                    {isArchived && (
                      <Chip label={t("singleGroup.leftPanel.archivedChip")} size="small" sx={{ height: 20, fontSize: 10, flexShrink: 0 }} />
                    )}
                  </Box>
                  <Typography
                    component="span"
                    fontSize={12}
                    color="text.secondary"
                    sx={{
                      minWidth: 92,
                      flexShrink: 0,
                      fontVariantNumeric: "tabular-nums",
                      textDecoration: isArchived ? "line-through" : "none",
                    }}
                  >
                    {formatPhone(s.phone)}
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={(e) => { e.stopPropagation(); handleOpenMenu(e, s); }}
                  >
                    <BsThreeDotsVertical />
                  </IconButton>
                </ListItem>
              );
            })}
          </List>

          {/* Always shown — even with zero archived students right now, so
              staff always have a way to check, rather than a button that
              silently disappears until something happens to be archived. An
              archived group lists everyone already, so it has nothing to toggle. */}
          {!groupIsArchived && (
          <Button
            fullWidth
            variant="contained"
            size="small"
            onClick={() => setShowArchived((p) => !p)}
            endIcon={<MdKeyboardArrowDown style={{ transform: showArchived ? "rotate(180deg)" : undefined, transition: "transform 0.15s" }} />}
            sx={{
              mt: 2,
              borderRadius: 999,
              textTransform: "none",
              fontSize: 13,
              fontWeight: 600,
              bgcolor: "#1976d2",
              py: 0.9,
              boxShadow: "none",
              "&:hover": { bgcolor: "#1565c0", boxShadow: "none" },
            }}
          >
            {showArchived
              ? t("singleGroup.leftPanel.hideArchivedStudents")
              : t("singleGroup.leftPanel.showArchivedStudents")}
          </Button>
          )}

          <Box sx={{ mt: 1.5, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 1.5 }}>
            <IconButton
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              title={t("singleGroup.leftPanel.exportToExcel")}
              sx={{
                border: "2px solid #43a047",
                color: "#43a047",
                width: 44,
                height: 44,
                "&:hover": { bgcolor: "#e8f5e9", borderColor: "#2e7d32", color: "#2e7d32" },
              }}
            >
              {isExportingExcel ? <CircularProgress size={20} sx={{ color: "#43a047" }} /> : <MdDownload size={22} />}
            </IconButton>
          </Box>
        </Paper>

        {/* ── RIGHT PANEL ── */}
        <Box sx={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
          <Paper sx={{ borderRadius: 3, overflow: "visible" }}>
            <Tabs
              value={tabIndex}
              onChange={(_, v) => setTabIndex(v)}
              variant="scrollable"
              scrollButtons="auto"
              sx={{
                borderBottom: "1px solid var(--color-border-subtle)",
                "& .MuiTab-root": { fontSize: 13, textTransform: "none", minWidth: "auto", px: 2 },
              }}
            >
              {TAB_KEYS.map((key) => (
                <Tab key={key} label={t(`singleGroup.tabs.${key}.tabLabel`)} />
              ))}
            </Tabs>
            {/* Attendance shows every student and lets the page scroll (its
                table scrolls sideways on its own); the other tabs keep the
                capped, self-scrolling box. */}
            <Box sx={tabIndex === 0 ? { p: 3 } : { p: 3, maxHeight: "calc(100vh - 220px)", overflowY: "auto", overflowX: "visible" }}>
              {/* visibleStudents (not combinedStudents) — a student removed
                  from the group (archived) shouldn't still be markable for
                  attendance/grades/discounts; this is the same filter the
                  roster panel itself already applies (plus its "show
                  archived" toggle) so both stay consistent. The tabs get
                  the roster's sorted array so row N is the same student in
                  every view. */}
              {tabIndex === 0 && <Attendance groupId={id ?? ""} students={sortedStudents} groupName={group.name} branchName={branchName} />}
              {tabIndex === 1 && <Grade students={sortedStudents} />}
              {tabIndex === 2 && <OnlineLessons />}
              {tabIndex === 3 && <DiscountPrices groupId={id ?? ""} groupPrice={group?.price ?? 0} students={sortedStudents} />}
              {tabIndex === 4 && <Exams />}
              {tabIndex === 5 && (
                <History
                  groupId={id ?? ""}
                  groupName={group.name}
                />
              )}
              {tabIndex === 6 && <Comments groupId={id ?? ""} />}
            </Box>
          </Paper>
        </Box>
      </Stack>

      {/* ══ STUDENT HOVER CARD ══ */}
      <div onMouseEnter={handleHoverCardMouseEnter} onMouseLeave={handleHoverCardMouseLeave}>
        <StudentHoverCard
          student={hoverStudent}
          notes={hoverNotes}
          anchorEl={hoverAnchorEl}
          onClose={() => { setHoverStudent(null); setHoverAnchorEl(null); }}
          onGoToProfile={() => {
            if (hoverStudent) handleGoToProfile(hoverStudent.uid);
          }}
        />
      </div>

      {/* ══ STUDENT ACTIONS MENU (matches reference design) ══ */}
      <StudentActionsMenu
        anchorEl={menuAnchor}
        onClose={handleCloseMenu}
        isArchived={isSelectedArchived}
        isFrozen={isSelectedFrozen}
        isTrial={isSelectedTrial}
        onActivateArchived={() => { handleCloseMenu(); setRestoreOpen(true); }}
        onBackToTrialLesson={handleBackToTrialLesson}
        onGraduateTrial={() => { handleCloseMenu(); setGraduateTrialOpen(true); }}
        onActivate={() => { handleCloseMenu(); setActivateOpen(true); }}
        onMakeFrozen={() => { handleCloseMenu(); setFreezeOpen(true); }}
        onAddPayment={() => { handleCloseMenu(); setPaymentOpen(true); }}
        onAddNote={() => { handleCloseMenu(); setNoteOpen(true); }}
        onMoveGroup={() => { handleCloseMenu(); setMoveOpen(true); }}
        branches={branchOptions}
        isMovingBranch={isMovingBranch}
        onMoveToBranch={handleMoveToBranch}
        onRemove={() => { handleCloseMenu(); setRemoveOpen(true); }}
        onReminders={() => { handleCloseMenu(); setReminderOpen(true); }}
      />

      {/* ══ FREEZE MODAL (matches reference design) ══ */}
      <FreezeModal
        open={freezeOpen}
        onClose={() => setFreezeOpen(false)}
        student={selectedStudent}
        onConfirm={handleFreezeConfirm}
        isSaving={isFreezing}
      />

      <ActivateModal
        open={activateOpen}
        onClose={() => setActivateOpen(false)}
        onConfirm={handleActivateConfirm}
        isSaving={isActivatingFrozen}
      />

      {/* Return an archived member to ACTIVE, picking the billing start date. */}
      <ActivateModal
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        onConfirm={handleRestoreConfirm}
        isSaving={isSavingMembershipDates}
      />

      <GraduateTrialModal
        open={graduateTrialOpen}
        onClose={() => setGraduateTrialOpen(false)}
        onConfirm={handleGraduateTrialConfirm}
        isSaving={isActivatingTrial}
      />

      {/* ══ EDIT GROUP DRAWER ══ */}
      <EditGroupDrawer
        group={editGroupData ?? groupDetailData.data}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        courses={courseOptions}
        rooms={roomOptions}
        teachers={activeTeachers}
        groupBranch={editGroupBranch}
        branches={accessibleBranches}
        onSave={handleSaveGroup}
        isSaving={isSavingGroup}
      />

      {/* ══ SMS DRAWER ══ */}
      <SmsDrawer open={smsOpen} onClose={() => setSmsOpen(false)} studentIds={visibleStudents.map((s) => s.realId)} />

      {/* ══ ADD STUDENT DRAWER ══ */}
      <AddStudentDrawer
        open={addStudentOpen}
        onClose={() => setAddStudentOpen(false)}
        memberStatusById={memberStatusById}
        onSubmit={handleAddStudentSubmit}
        isSubmitting={isAssigning}
      />

      {/* ══ ADD NOTE MODAL (top) ══ */}
      <AddNoteModal open={noteOpen} onClose={() => setNoteOpen(false)} student={selectedStudent} />

      {/* ══ REMINDER DRAWER ══ */}
      <ReminderDrawer open={reminderOpen} onClose={() => setReminderOpen(false)} student={selectedStudent} />

      {/* ══ ADD PAYMENT (shared with the Header's quick-add — same design, same logic) ══ */}
      <AddPayment
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        lockedStudent={selectedStudent ? {
          id: selectedStudent.realId,
          name: selectedStudent.name,
          phone: selectedStudent.phone,
          // Only a balance that was really read - the roster's placeholder 0 would
          // show "0 UZS" for a student who has money (the drawer reads it itself).
          balance: balanceByStudentId.get(selectedStudent.realId),
        } : undefined}
        groupId={id}
        groupName={group.name}
        branchId={groupCourse?.branchId ?? groupCourse?.branch?.id}
      />

      {/* ══ MOVE DIALOG ══ */}
      <MoveStudentDialog
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        student={selectedStudent}
        groups={otherGroups}
        onMove={handleMoveStudent}
        isSubmitting={isTransferring}
      />

      {/* ══ REMOVE CONFIRM ══ */}
      <RemoveStudentDialog
        open={removeOpen}
        onClose={handleCloseRemove}
        onConfirm={handleRemoveStudent}
        reasonId={removeReasonId}
        onReasonIdChange={setRemoveReasonId}
        reasons={reasonOptions ?? []}
        reasonsLoading={reasonsLoading}
        reasonsError={reasonsError}
        showDeleteToggle
        deleteMode={removeDeleteMode}
        onDeleteModeChange={setRemoveDeleteMode}
        comment={removeComment}
        onCommentChange={setRemoveComment}
        recalculate={removeRecalculate}
        onRecalculateChange={setRemoveRecalculate}
        scope={removeScope}
        onScopeChange={setRemoveScope}
        loading={isRemoving}
      />

      {/* ══ DELETE GROUP CONFIRM ══ */}
      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} PaperProps={{ sx: { borderRadius: 2, minWidth: 360 } }}>
        <DialogTitle sx={{ fontWeight: 600 }}>{t("singleGroup.leftPanel.deleteDialog.title")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">{t("singleGroup.leftPanel.deleteDialog.message")}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="outlined" onClick={() => setDeleteConfirmOpen(false)} sx={{ textTransform: "none", borderRadius: 1.5 }}>
            {t("singleGroup.leftPanel.deleteDialog.cancel")}
          </Button>
          <Button variant="contained" color="error" onClick={handleDeleteConfirm} sx={{ textTransform: "none", borderRadius: 1.5 }}>
            {t("singleGroup.leftPanel.deleteDialog.confirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SingleGroup;