// src/pages/groups/Groups.tsx
// Branch filtering useBranch() orqali avtomatik ishlaydi

import {
  Box, Button, CircularProgress,
  Divider, IconButton, Menu, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TableSortLabel,
  TextField, Tooltip, Typography, Drawer,
  Dialog, DialogTitle, DialogContent, DialogActions,
} from "@mui/material";
import { GoPlus }                        from "react-icons/go";
import { MdEdit, MdSms, MdUnarchive, MdDelete } from "react-icons/md";
import { BsThreeDotsVertical }           from "react-icons/bs";
import { PiMicrosoftExcelLogoFill }      from "react-icons/pi";
import { IoClose }                       from "react-icons/io5";
import { TbAdjustmentsHorizontal, TbColumns3, TbCalendar } from "react-icons/tb";
import { HiChevronDown }                 from "react-icons/hi";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate }                   from "react-router-dom";
import { useTranslation }                from "react-i18next";
import { useSelector }                   from "react-redux";
import { usePersistedState }            from "../../hooks/usePersistedState";

import {
  useCreateGroupMutation, useUpdateGroupMutation,
  useToggleGroupStatusMutation, useDeleteGroupMutation, useLazyGroupsExcelQuery, useLazyStudentGroupsQuery,
  useStudentGroupsQuery,
} from "../../app/api/groupsApi";
import { useAllGroups } from "../../hooks/useAllGroups";
import { isArchivedGroupStatus } from "../../utils/groupStatus";
import type { Group, GroupDay } from "../../app/api/groupsApi/types";
import { useAllCoursesQuery, useCoursesSelectQuery } from "../../app/api/coursesApi";
import { useAllRoomsQuery } from "../../app/api/roomsApi";
import { useAllBranchesQuery } from "../../app/api/branchesApi";
import { useTeacherOptions } from "../../hooks/useTeacherOptions";
import { useAccessibleBranches } from "../../hooks/useAccessibleBranches";
import { useDropStaleFilter } from "../../hooks/useDropStaleFilter";
import { useTagsSelectQuery } from "../../app/api/tagsApi";
import type { RootState } from "../../app/store";
import { PortalPopover } from "../../components/common/PortalPopover";
import { GroupTagsSelect, getGroupTagIds } from "../../components/GroupTagsSelect";
import { useBranch } from "../../Context/BranchContext";
import { useToast } from "../../Context/ToastContext";
import { Calendar } from "../SingleGroup/Calendar";
import { DatePickerField } from "../SingleGroup/DatePickerField";
import { TimeSelectField } from "../SingleGroup/TimeSelectField";
import { SendSmsModal } from "../../components/SendSmsModal/SendSmsModal";
import {
  extractApiError, formatTrainingDate, addMonthsToIsoDate, classifyDays, classifyDayList, DAYS_PRESETS, downloadExcelBlob, submitOnEnter,
  branchIdOf, branchSelectOptions, clearStaleBranchChoices, compareNames, editBranchScope, filterByBranch, findBranchConflict, groupBranchId, singleBranchId,
} from "../../utils";
import type { Course } from "../../app/api/coursesApi/types";
import type { Room } from "../../app/api/roomsApi/types";
import { StudyPeriodCell } from "./StudyPeriodCell";

/* ─── types ─────────────────────────────────────────────── */
type SortKey = keyof GroupRow | "";
type SortDir = "asc" | "desc";

interface GroupRow {
  id: string;
  name: string;
  courseId: string;
  // The group's branch is its course's branch (see utils/groupBranch.ts).
  courseBranchId: string;
  course: string;
  roomId: string;
  room: string;
  teacherIds: string[];
  teacherNames: string[];
  teacher: string;
  days: string;
  dayList: GroupDay[];
  lessonStartTime: string;
  weekOfStudy: string;
  startDate: string;
  endDate: string;
  studentCount: number;
  studentIds: string[];
  tagIds: string[];
  status: string;
  createdAt: string;
}

interface Filters {
  status: string;        // "ACTIVE" | "ARCHIVE" | "COMPLETED" (see matchesStatus)
  teacher: string[];     // teacher ids (multi-select)
  course: string;        // course id
  days: string;
  tags: string[];
  startDate: string;
  endDate: string;
}

interface FormState {
  name: string;
  courseId: string;
  teacherIds: string[];
  roomId: string;
  days: GroupDay[];
  time: string;
  trainingStart: string;
  trainingEnd: string;
  tagIds: string[];
}

/* ─── static ─────────────────────────────────────────────── */
const WEEKDAY_VALUES: GroupDay[] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

const ALL_COLUMNS = [
  { key: "course",       label: "Course" },
  { key: "teacher",      label: "Teacher" },
  { key: "days",         label: "Days" },
  { key: "training",     label: "Training dates" },
  { key: "week",         label: "Week of study" },
  { key: "room",         label: "Room" },
  { key: "studentCount", label: "Students" },
];

// What the Archive filter asks GET /groups for. Swagger documents the `status` query
// of GET /groups as ACTIVE/INACTIVE only, and INACTIVE is how the server names the
// archived groups; the page's own status domain calls them ARCHIVE.
const ARCHIVE_STATUS_PARAM = "INACTIVE";
// ...and the Active filter: the running groups (the derived "completed" ones are among
// them, so the page still picks the ones it shows).
const ACTIVE_STATUS_PARAM = "ACTIVE";

const DEFAULT_FILTERS: Filters = {
  status: "ACTIVE", teacher: [], course: "", days: "", tags: [], startDate: "", endDate: "",
};

const FILTER_HEIGHT = 36;
const FILTER_WIDTH = 150;
const FILTER_BLUE = "#185FA5";

const EMPTY_FORM: FormState = {
  name: "", courseId: "", teacherIds: [], roomId: "", days: [],
  time: "", trainingStart: "", trainingEnd: "", tagIds: [],
};

/* ─── shared input sx ────────────────────────────────────── */
const inputSx = {
  "& .MuiOutlinedInput-root": {
    borderRadius: "6px",
    fontSize: 13,
    bgcolor: "var(--color-surface)",
    "& fieldset": { borderColor: "var(--color-border)" },
    "&:hover fieldset": { borderColor: "#a0aec0" },
    "&.Mui-focused fieldset": { borderColor: "#5c7fa3" },
  },
};

/* ─── helpers ────────────────────────────────────────────── */
// GroupRow.days holds a display string ("Even days"/"Odd days") or the raw
// daysType value itself (MIXED/OTHER) — map it back to the backend's
// daysType enum for the GET /groups/excel filter. Unrecognized values are
// dropped rather than guessed.
const toDaysType = (days: string): string | undefined => {
  if (days === "Even days") return "EVEN";
  if (days === "Odd days") return "ODD";
  if (days === "MIXED" || days === "OTHER") return days;
  // "Weekend days"/"Every day"/"Other" are derived client-side from the
  // concrete day list (see classifyDays) — the backend's daysType enum has
  // no equivalent value for them, so no daysType filter is sent for GET
  // /groups/excel in that case (other filters, e.g. status/date, still apply).
  return undefined;
};

// g.students is GET /groups' legacy relation — it keeps listing a student
// even after they've been removed from the group (status moved to
// INACTIVE/DELETED on their /student-groups membership), since that removal
// doesn't touch this relation. SingleGroup already works around the same
// quirk (see its toLegacyGroup/combinedStudents comments) by treating
// /student-groups as the authoritative membership list. archivedMembershipKeys
// (studentId|groupId pairs explicitly confirmed INACTIVE/DELETED via GET
// /student-groups?status=...) is used here to strip those stale members back
// out of the legacy relation, rather than trusting its raw length.
//
// A group that is itself archived is the other way round: its students did not
// "leave", the group ended with them (and the backend may well have ended their
// memberships with it), so they all still count - the ones its student list still
// names plus every student whose ended membership is in this group
// (endedMembers: groupId -> studentIds, from the same two lists).
const toGroupRow = (
  g: Group,
  archivedMembershipKeys: Set<string>,
  endedMembers?: Map<string, Set<string>>,
): GroupRow => ({
  id: g.id,
  name: g.name,
  courseId: g.courseId,
  courseBranchId: g.course?.branchId ?? "",
  course: g.course?.name ?? "—",
  roomId: g.roomId ?? "",
  room: g.room?.name ?? "—",
  teacherIds: g.teachers?.map((t) => t.id) ?? [],
  teacherNames: g.teachers?.map((t) => t.name) ?? [],
  teacher: g.teachers?.map((t) => t.name).join(", ") || "—",
  days: classifyDays(g.daysType, g.days ?? []),
  dayList: g.days ?? [],
  lessonStartTime: g.time ?? "",
  weekOfStudy: String(g.weekOfStudy ?? ""),
  startDate: g.trainingStart ?? "",
  endDate: g.trainingEnd ?? "",
  studentCount: isArchivedGroupStatus(g.status)
    ? new Set([...(g.students ?? []).map((s) => s.id), ...(endedMembers?.get(g.id) ?? [])]).size
    : (g.students ?? []).filter((s) => !archivedMembershipKeys.has(`${s.id}|${g.id}`)).length,
  studentIds: g.students?.map((s) => s.id) ?? [],
  tagIds: getGroupTagIds(g),
  status: g.status,
  createdAt: g.createdAt,
});

// GET /groups only exposes ACTIVE/ARCHIVE (PATCH /groups/{id}/toggle-status
// flips between them) — there is no COMPLETED value in the backend enum that
// the app knows of, so "completed" is derived: an explicit COMPLETED/FINISHED
// status if the backend ever sends one, otherwise a non-archived group whose
// trainingEnd date is already in the past.
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isCompletedGroup = (g: GroupRow, today: string): boolean => {
  const status = g.status.toUpperCase();
  if (status === "COMPLETED" || status === "FINISHED") return true;
  if (isArchivedGroupStatus(status)) return false;
  return Boolean(g.endDate) && g.endDate.slice(0, 10) < today;
};
const isArchivedGroup = (g: GroupRow): boolean => isArchivedGroupStatus(g.status);
// Archived ("deleted") groups are tinted red so they stand out in the
// archive filter and in the all-groups list; the tint follows the theme.
const ARCHIVED_ROW_BG = "color-mix(in srgb, var(--color-danger) 22%, var(--color-surface))";
const ARCHIVED_ROW_BG_HOVER = "color-mix(in srgb, var(--color-danger) 30%, var(--color-surface))";
const matchesStatus = (g: GroupRow, status: string, today: string): boolean => {
  if (!status) return true;
  if (status === "COMPLETED") return isCompletedGroup(g, today);
  if (status === "ARCHIVE")   return isArchivedGroup(g);
  return g.status.toUpperCase() === "ACTIVE" && !isCompletedGroup(g, today);
};

// Tag filtering itself is applied server-side (tagId forwarded to
// useAllGroupsQuery below) — groups carry no per-row tag list to re-check
// client-side against.
const matchesFilters = (g: GroupRow, filters: Filters, today: string): boolean => {
  if (!matchesStatus(g, filters.status, today)) return false;
  if (filters.teacher.length && !filters.teacher.some((id) => g.teacherIds.includes(id))) return false;
  if (filters.course  && g.courseId !== filters.course) return false;
  if (filters.days    && g.days   !== filters.days)     return false;
  if (filters.startDate && g.startDate && g.startDate < filters.startDate) return false;
  if (filters.endDate   && g.endDate   && g.endDate   > filters.endDate)   return false;
  return true;
};

/* ─── shared filter look ─────────────────────────────────── */
const filterTriggerSx = (active: boolean, open: boolean) => ({
  display: "flex", alignItems: "center", gap: "6px",
  width: FILTER_WIDTH, height: FILTER_HEIGHT, boxSizing: "border-box" as const,
  px: "10px", py: 0,
  border: "1px solid", borderColor: active || open ? FILTER_BLUE : "var(--color-border)",
  borderRadius: "6px", bgcolor: "var(--color-surface)",
  color: active ? FILTER_BLUE : "var(--color-text-secondary)",
  fontFamily: "inherit", fontSize: 13, fontWeight: 400, lineHeight: 1,
  textAlign: "left" as const, cursor: "pointer", outline: "none",
  "&:hover": { borderColor: FILTER_BLUE },
  "&:focus-visible": { borderColor: FILTER_BLUE, boxShadow: `0 0 0 2px ${FILTER_BLUE}22` },
});

const filterMenuPaperSx = {
  mt: "4px", minWidth: FILTER_WIDTH, maxHeight: 300,
  border: "1px solid var(--color-border)", borderRadius: "8px",
  boxShadow: "0 8px 24px rgba(16,24,40,0.12)",
  "& .MuiList-root": { py: "4px" },
};

const filterItemSx = (selected: boolean) => ({
  fontSize: 13, minHeight: 34, mx: "4px", px: "10px", py: "6px", borderRadius: "6px", gap: 1,
  color: selected ? FILTER_BLUE : "var(--color-text-primary)",
  fontWeight: selected ? 700 : 400,
  "&.Mui-selected": { bgcolor: "transparent" },
  "&:hover, &.Mui-selected:hover, &.Mui-focusVisible": { bgcolor: "var(--color-surface-alt)" },
});

/* ─── DropdownFilter ─────────────────────────────────────── */
interface DropdownProps {
  label: string;
  value: string[];
  options: { value: string; label: string }[];
  onChange: (v: string[]) => void;
  // multi: checkbox list + chip in the trigger; otherwise single choice
  multiple?: boolean;
  // shows an "x" in the trigger to reset just this filter
  clearable?: boolean;
  // text of the disabled row shown when there are no options
  emptyLabel?: string;
}
const DropdownFilter = ({ label, value, options, onChange, multiple = false, clearable = true, emptyLabel = "—" }: DropdownProps) => {
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const open = Boolean(anchor);
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const active = value.length > 0;

  const handlePick = (v: string) => {
    if (multiple) {
      onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
    } else {
      onChange([v]);
      setAnchor(null);
    }
  };

  return (
    <>
      <Box component="button" type="button" onClick={(e: React.MouseEvent<HTMLElement>) => setAnchor(e.currentTarget)} sx={filterTriggerSx(active, open)}>
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "4px" }}>
          {!active && (
            <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</Box>
          )}
          {active && multiple && (
            <>
              <Box
                component="span"
                sx={{
                  minWidth: 0, maxWidth: value.length > 1 ? 74 : "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  bgcolor: "var(--color-primary-surface)", borderRadius: "4px", px: "6px", py: "3px", fontSize: 12, fontWeight: 500,
                }}
              >
                {labelOf(value[0])}
              </Box>
              {value.length > 1 && (
                <Box component="span" sx={{ fontSize: 12, fontWeight: 600, flexShrink: 0 }}>+{value.length - 1}</Box>
              )}
            </>
          )}
          {active && !multiple && (
            <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>
              {labelOf(value[0])}
            </Box>
          )}
        </Box>
        {active && clearable && (
          <IoClose
            size={14}
            style={{ flexShrink: 0 }}
            onClick={(e) => { e.stopPropagation(); onChange([]); }}
          />
        )}
        <HiChevronDown
          size={14}
          style={{ flexShrink: 0, color: "var(--color-text-muted)", transform: open ? "rotate(180deg)" : undefined, transition: "transform 0.15s" }}
        />
      </Box>
      <Menu
        anchorEl={anchor}
        open={open}
        onClose={() => setAnchor(null)}
        PaperProps={{ sx: filterMenuPaperSx }}
      >
        {options.length === 0 && (
          <MenuItem disabled sx={{ fontSize: 13 }}>{emptyLabel}</MenuItem>
        )}
        {options.map((o) => {
          const selected = value.includes(o.value);
          return (
            <MenuItem key={o.value} selected={selected} onClick={() => handlePick(o.value)} sx={filterItemSx(selected)}>
              {multiple && (
                <Box
                  sx={{
                    width: 15, height: 15, borderRadius: "4px", border: "1.5px solid", flexShrink: 0,
                    borderColor: selected ? FILTER_BLUE : "var(--color-border)", bgcolor: selected ? FILTER_BLUE : "transparent",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  {selected && <Box sx={{ width: 7, height: 7, bgcolor: "white", borderRadius: "2px" }} />}
                </Box>
              )}
              <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.label}</Box>
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
};

/* ─── DateFilter ─────────────────────────────────────────── */
interface DateFilterProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
}
const DateFilter = ({ label, value, onChange, onClear }: DateFilterProps) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <Box component="button" type="button" onClick={() => setOpen((p) => !p)} sx={filterTriggerSx(Boolean(value), open)}>
        <TbCalendar size={14} style={{ flexShrink: 0 }} />
        <Box component="span" sx={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: value ? 500 : 400 }}>
          {value ? formatTrainingDate(value) : label}
        </Box>
        {value && (
          <IoClose
            size={14}
            style={{ flexShrink: 0 }}
            onClick={(e) => { e.stopPropagation(); onClear(); }}
          />
        )}
      </Box>
      <PortalPopover open={open} onClose={() => setOpen(false)} anchorRef={wrapRef}>
        <div
          style={{
            width: 300, maxWidth: "calc(100vw - 24px)", boxSizing: "border-box", background: "var(--color-surface)", border: "1px solid var(--color-border)",
            borderRadius: 12, boxShadow: "0 12px 32px var(--color-shadow)",
            padding: 16,
          }}
        >
          <Calendar
            value={value ? new Date(`${value}T00:00:00`) : null}
            onChange={(d) => {
              const y = d.getFullYear();
              const m = (d.getMonth() + 1).toString().padStart(2, "0");
              const day = d.getDate().toString().padStart(2, "0");
              onChange(`${y}-${m}-${day}`);
              setOpen(false);
            }}
          />
        </div>
      </PortalPopover>
    </div>
  );
};

/* ─── GroupTableRow ──────────────────────────────────────── */
// Memoised so a filter, sort or drawer change re-renders only the rows whose own props changed.
interface GroupTableRowProps {
  group: GroupRow;
  index: number;
  visibleCols: string[];
  menuAnchor: HTMLElement | null;
  smsLoading: boolean;
  onOpen: (id: string) => void;
  onMenuToggle: (e: React.MouseEvent<HTMLElement>, id: string) => void;
  onMenuClose: () => void;
  onEdit: (group: GroupRow) => void;
  onSms: (id: string) => void;
  onArchiveOrDelete: (group: GroupRow) => void;
}

const GroupTableRow = memo(({
  group: g, index, visibleCols, menuAnchor, smsLoading,
  onOpen, onMenuToggle, onMenuClose, onEdit, onSms, onArchiveOrDelete,
}: GroupTableRowProps) => {
  const { t } = useTranslation();
  const col = (key: string) => visibleCols.includes(key);

  return (
    <TableRow
      hover
      onClick={() => onOpen(g.id)}
      sx={{
        cursor: "pointer",
        bgcolor: isArchivedGroup(g) ? ARCHIVED_ROW_BG : "var(--color-surface)",
        boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
        "& td": { border: "none", py: 1.8, fontSize: 13 },
        "& td:first-of-type": { borderTopLeftRadius: 12, borderBottomLeftRadius: 12 },
        "& td:last-of-type": { borderTopRightRadius: 12, borderBottomRightRadius: 12 },
        "&:hover": { bgcolor: isArchivedGroup(g) ? ARCHIVED_ROW_BG_HOVER : "var(--color-surface-alt)" },
      }}
    >
      <TableCell sx={{ color: "var(--color-text-muted)", fontSize: 12 }}>{index + 1}.</TableCell>
      <TableCell sx={{ fontWeight: 500, color: "var(--color-text-primary)" }}>{g.name}</TableCell>
      {col("course")       && <TableCell>{g.course}</TableCell>}
      {col("teacher")      && <TableCell>{g.teacher}</TableCell>}
      {col("days")         && (
        <TableCell>
          <Box>{g.days}</Box>
          <Box sx={{ color: "var(--color-text-muted)", fontSize: 12 }}>{g.lessonStartTime}</Box>
        </TableCell>
      )}
      {col("training")     && (
        <TableCell>
          <Box>{formatTrainingDate(g.startDate)} —</Box>
          <Box>{formatTrainingDate(g.endDate)}</Box>
        </TableCell>
      )}
      {col("week")         && <TableCell><StudyPeriodCell startDate={g.startDate} endDate={g.endDate} fallback={g.weekOfStudy} /></TableCell>}
      {col("room")         && <TableCell>{g.room}</TableCell>}
      {col("studentCount") && <TableCell sx={{ fontWeight: 500 }}>{g.studentCount}</TableCell>}

      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
        <IconButton
          size="small"
          onClick={(e) => onMenuToggle(e, g.id)}
          sx={{ color: "var(--color-text-secondary)" }}
        >
          <BsThreeDotsVertical size={15} />
        </IconButton>
        <Menu
          anchorEl={menuAnchor}
          open={menuAnchor !== null}
          onClose={onMenuClose}
          PaperProps={{
            sx: { borderRadius: 2, minWidth: 130, boxShadow: "0 4px 16px rgba(0,0,0,0.12)" },
          }}
          transformOrigin={{ horizontal: "right", vertical: "top" }}
          anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
        >
          <MenuItem onClick={() => onEdit(g)} sx={{ fontSize: 13, gap: 1 }}>
            <MdEdit size={15} /> {t("groups.actions.edit")}
          </MenuItem>
          <MenuItem
            onClick={() => onSms(g.id)}
            disabled={smsLoading}
            sx={{ fontSize: 13, gap: 1 }}
          >
            <MdSms size={15} /> {t("groups.actions.sms")}
          </MenuItem>
          <Divider sx={{ my: 0.5 }} />
          {/* An active group is archived ("Delete" moves it to the archive); an
              archived one is deleted for good. Any other status keeps "Activate". */}
          <MenuItem
            onClick={() => onArchiveOrDelete(g)}
            sx={{ fontSize: 13, gap: 1, color: g.status === "ACTIVE" || isArchivedGroup(g) ? "#d32f2f" : undefined }}
          >
            {g.status === "ACTIVE" || isArchivedGroup(g)
              ? <><MdDelete size={15} /> {t("groups.deleteDialog.confirm")}</>
              : <><MdUnarchive size={15} /> {t("groups.actions.activate")}</>}
          </MenuItem>
        </Menu>
      </TableCell>
    </TableRow>
  );
});

/* ─── Groups ─────────────────────────────────────────────── */
export const Groups = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();

  const { branch: selectedBranch, branchLabel } = useBranch();
  const selectedBranchId = useSelector((s: RootState) => s.branch.selectedBranchId);

  // Declared ahead of useAllGroupsQuery below so filters.tags[0] can be
  // forwarded to it as a real server-side tagId filter.
  const [filters, setFilters] = usePersistedState<Filters>("groups:filters", DEFAULT_FILTERS);

  // The Archive and Active filters are answered by the SERVER: GET /groups?status=INACTIVE
  // (archived) or ?status=ACTIVE (running), paged, so only the groups of that kind are
  // downloaded - not every group of the branch to pick them out here. (An archived group
  // from last year used to drop off the list when the list read page 1 of everything
  // only.) The other views (Completed - derived from the end date -, and "all") need
  // groups of every status and read them all.
  //
  // If the server cannot answer that - it fails (a status value it does not know), or
  // says there are no such groups at all, which a value it quietly does not match would
  // say too - the groups are read unfiltered, as every other view does, and the filter
  // picks them out below, so the list never comes up wrong or empty because of the
  // status value.
  const tagId = filters.tags[0] || undefined;
  const archiveView = filters.status === "ARCHIVE";
  const serverStatus = archiveView ? ARCHIVE_STATUS_PARAM : filters.status === "ACTIVE" ? ACTIVE_STATUS_PARAM : undefined;
  const narrowed = useAllGroups({ tagId, status: serverStatus, skip: !serverStatus });
  const narrowedAnswered = Boolean(serverStatus) && !narrowed.isError && (narrowed.isFirstPageLoading || narrowed.groups.length > 0);
  // EVERY group, not just the first 100 the server sends: GET /groups is paged and
  // this list used to read page 1 only, so once the branch held more than 100
  // groups (running and archived together) the oldest silently dropped off the list.
  // Page 1 shows at once, the later pages join as they arrive.
  const everyGroup = useAllGroups({ tagId, skip: narrowedAnswered });
  const listed = narrowedAnswered ? narrowed : everyGroup;
  const { groups: allGroupsData, isFirstPageLoading: groupsLoading, isError: groupsError } = listed;
  // GET /student-groups, explicitly scoped to status=INACTIVE and
  // status=DELETED (branch-wide, same two calls SingleGroup already relies
  // on for its own "archived students" section — confirmed live there that
  // omitting `status` does NOT reliably exclude these on every query shape,
  // so an explicit status filter is the only thing trusted to work). Used
  // below to strip removed members out of each row's "Students" count,
  // since GET /groups' own `students` relation keeps listing them even
  // after their membership moved to INACTIVE/DELETED.
  const { data: inactiveStudentGroupsData } = useStudentGroupsQuery({
    branchId: selectedBranchId ?? undefined, status: "INACTIVE", limit: 1000,
  });
  const { data: deletedStudentGroupsData } = useStudentGroupsQuery({
    branchId: selectedBranchId ?? undefined, status: "DELETED", limit: 1000,
  });
  const { archivedMembershipKeys, endedMembersByGroup } = useMemo(() => {
    const set = new Set<string>();
    const byGroup = new Map<string, Set<string>>();
    [...(inactiveStudentGroupsData?.rows ?? []), ...(deletedStudentGroupsData?.rows ?? [])].forEach((r) => {
      if (!r.studentId || !r.groupId) return;
      set.add(`${r.studentId}|${r.groupId}`);
      const members = byGroup.get(r.groupId) ?? new Set<string>();
      members.add(r.studentId);
      byGroup.set(r.groupId, members);
    });
    return { archivedMembershipKeys: set, endedMembersByGroup: byGroup };
  }, [inactiveStudentGroupsData, deletedStudentGroupsData]);
  // Declared ahead of the queries below: only the create/edit drawer needs the
  // course and room lists, so they are fetched once it is opened. (The course
  // list is asked for further down, once the branch the form works in is known.)
  const [open, setOpen] = useState(false);
  const { data: roomsData } = useAllRoomsQuery(undefined, { skip: !open });
  const { data: branchesData } = useAllBranchesQuery();
  // GET /teachers/select — the dropdown-specific endpoint for group create/
  // edit's teacher picker, distinct from GET /teachers used by the Teachers
  // management page. Using the management list here previously left the
  // picker empty because its client-side branch-name filter depended on a
  // `branches` shape that endpoint doesn't reliably return.
  const {
    teachers: activeTeachers, isLoading: teachersLoading, isError: teachersError, refetch: refetchTeachers,
  } = useTeacherOptions();
  // A failed or empty answer would otherwise stay for the whole cache window
  // and the form would offer no teacher at all — opening it asks again.
  useEffect(() => {
    if (open && !teachersLoading && (teachersError || activeTeachers.length === 0)) refetchTeachers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // GET /courses/select — full course list for the Courses filter (the
  // filter used to be built from the courses of the already-loaded groups,
  // so a course without groups, or beyond the page limit, never showed up).
  // Only the header branch's courses (all of them on "All branches").
  const { currentData: courseOptions } = useCoursesSelectQuery({ branchId: selectedBranchId ?? "all" });
  // A saved course filter of another branch must not keep narrowing the list.
  const courseFilterIds = useMemo(() => courseOptions?.map((c) => c.id), [courseOptions]);
  useDropStaleFilter({
    value: filters.course,
    options: courseFilterIds,
    branchKey: selectedBranchId,
    onStale: () => setFilters((prev) => ({ ...prev, course: "" })),
  });
  // GET /tags/select — real, admin-managed tags for the Groups "Tags"
  // filter. `type` is required by the endpoint and the only enum values are
  // GROUP | STUDENT (Settings > Tags). Live data showed existing tags stored
  // as type=STUDENT, so a GROUP-only request came back empty; both types are
  // requested and merged (deduped by id) so every existing tag is offered.
  const { data: groupTagOptions } = useTagsSelectQuery({ type: "GROUP" });
  const { data: studentTagOptions } = useTagsSelectQuery({ type: "STUDENT" });
  const tagOptions = useMemo(() => {
    const seen = new Set<string>();
    const merged: { value: string; label: string }[] = [];
    [...(groupTagOptions ?? []), ...(studentTagOptions ?? [])].forEach((tag) => {
      if (!tag?.id || seen.has(tag.id)) return;
      seen.add(tag.id);
      merged.push({ value: tag.id, label: tag.name });
    });
    return merged;
  }, [groupTagOptions, studentTagOptions]);

  const [createGroup, { isLoading: isCreating }] = useCreateGroupMutation();
  const [updateGroup, { isLoading: isUpdating }] = useUpdateGroupMutation();
  const [toggleGroupStatus] = useToggleGroupStatusMutation();
  const [deleteGroup, { isLoading: isDeletingGroup }] = useDeleteGroupMutation();
  const [fetchGroupsExcel, { isFetching: isExportingExcel }] = useLazyGroupsExcelQuery();
  const [fetchGroupRoster, { isFetching: isLoadingSmsRoster }] = useLazyStudentGroupsQuery();

  // The list only carries each group's studentCount, not the member ids
  // POST /sms/send/students needs — fetched on demand right before the SMS
  // drawer opens (same unscoped-list convention SingleGroup's own roster
  // fetch uses: no status filter excludes INACTIVE/DELETED memberships).
  const handleOpenGroupSms = useCallback(async (groupId: string) => {
    setActionMenuAnchor(null);
    try {
      const result = await fetchGroupRoster({ groupId, limit: 500 }).unwrap();
      setSmsStudentIds(result.rows.map((r) => r.studentId).filter(Boolean));
      setSmsGroupId(groupId);
    } catch (err) {
      toast.error(extractApiError(err) || t("groups.sms.rosterError"));
    }
  }, [fetchGroupRoster, toast, t]);

  const WEEKDAY_LABELS: Record<GroupDay, string> = {
    MONDAY:    t("groups.weekdays.monday"),
    TUESDAY:   t("groups.weekdays.tuesday"),
    WEDNESDAY: t("groups.weekdays.wednesday"),
    THURSDAY:  t("groups.weekdays.thursday"),
    FRIDAY:    t("groups.weekdays.friday"),
    SATURDAY:  t("groups.weekdays.saturday"),
    SUNDAY:    t("groups.weekdays.sunday"),
  };

  const STATUS_OPTIONS = [
    { value: "ACTIVE",    label: t("groups.options.status.active") },
    { value: "ARCHIVE",   label: t("groups.options.status.archive") },
    { value: "COMPLETED", label: t("groups.options.status.completed") },
  ];

  const FILTER_TOGGLES: { key: string; label: string }[] = [
    { key: "status",  label: t("groups.filters.panel.groupStatus") },
    { key: "teacher", label: t("groups.filters.panel.teachers") },
    { key: "course",  label: t("groups.filters.panel.courses") },
    { key: "days",    label: t("groups.filters.panel.days") },
    { key: "tags",    label: t("groups.filters.panel.tags") },
    { key: "date",    label: t("groups.filters.panel.date") },
  ];

  const COLUMN_LABELS: Record<string, string> = {
    course:       t("groups.table.course"),
    teacher:      t("groups.table.teacher"),
    days:         t("groups.table.days"),
    training:     t("groups.table.trainingDates"),
    week:         t("groups.table.weekOfStudy"),
    room:         t("groups.table.room"),
    studentCount: t("groups.table.students"),
  };

  // Group javobida course/room ichida faqat branchId keladi (kengaytirilgan
  // branch obyekti yo'q), shu sabab filial nomini id orqali map qilamiz.
  const branchNameById = useMemo(
    () => Object.fromEntries((branchesData?.data ?? []).map((b) => [b.id, b.name])),
    [branchesData]
  );

  const branchFilteredGroups = useMemo(
    () => allGroupsData.filter((g) => {
      if (selectedBranch === "all") return true;
      const branchName = branchNameById[g.course?.branchId ?? ""] ?? (g.room ? branchNameById[g.room.branchId] : undefined);
      return branchName === selectedBranch;
    }),
    [allGroupsData, selectedBranch, branchNameById]
  );

  const allGroups: GroupRow[] = useMemo(
    () => branchFilteredGroups.map((g) => toGroupRow(g, archivedMembershipKeys, endedMembersByGroup)),
    [branchFilteredGroups, archivedMembershipKeys, endedMembersByGroup]
  );

  const DAY_FILTER_OPTIONS = [
    { value: "Odd days",     label: t("groups.options.days.odd") },
    { value: "Even days",    label: t("groups.options.days.even") },
    { value: "Weekend days", label: t("groups.options.days.weekend") },
    { value: "Every day",    label: t("groups.options.days.every") },
    { value: "Other",        label: t("groups.options.days.other") },
  ];

  const [editingId,         setEditingId]         = useState<string | null>(null);
  // What the group being edited had when the form opened: its course and room
  // stay offered (and are never cleared) whatever their branch, and its course's
  // branch is the branch the form works in.
  const [editingOrigin,     setEditingOrigin]     = useState<{
    courseId: string; roomId: string; branchId: string | null; teachers: { id: string; name: string }[];
  } | null>(null);
  // The branch picked in the edit form's Branch select (null = untouched). A
  // branch other than the group's own means the group is being moved there.
  const [pickedBranchId,    setPickedBranchId]    = useState<string | null>(null);
  const [form,              setForm]              = useState<FormState>(EMPTY_FORM);
  const [daysMode,          setDaysMode]          = useState<string>("");
  const [formErrors,        setFormErrors]        = useState<{ name?: string; course?: string; room?: string }>({});
  const [saveError,         setSaveError]         = useState<string | null>(null);
  const [actionMenuAnchor,  setActionMenuAnchor]  = useState<{ el: HTMLElement; id: string } | null>(null);
  const [deleteConfirmId,   setDeleteConfirmId]   = useState<string | null>(null);
  // An archived group about to be deleted for good (DELETE /groups/{id}).
  const [permanentDeleteId, setPermanentDeleteId] = useState<string | null>(null);
  const [permanentDeleteError, setPermanentDeleteError] = useState<string | null>(null);
  // What this page can see still tying a refused group to the server: its teacher(s)
  // and the students who were removed from it (their memberships stay).
  const [permanentDeleteLinks, setPermanentDeleteLinks] = useState<{ teachers: string[]; removedStudents: number } | null>(null);
  const [smsGroupId,        setSmsGroupId]        = useState<string | null>(null);
  const [smsStudentIds,     setSmsStudentIds]     = useState<string[]>([]);
  const [sortKey,           setSortKey]           = usePersistedState<SortKey>("groups:sortKey", "name");
  const [sortDir,           setSortDir]           = usePersistedState<SortDir>("groups:sortDir", "asc");
  // Groups are listed A -> Z by name until another column is picked (a "" saved by
  // an older tab, from before the list was sorted by default, counts as that too).
  const activeSortKey: SortKey = sortKey || "name";
  const activeSortDir: SortDir = sortKey ? sortDir : "asc";
  const [visibleCols,       setVisibleCols]       = usePersistedState<string[]>("groups:visibleCols", ALL_COLUMNS.map((c) => c.key));
  const [columnsAnchor,     setColumnsAnchor]     = useState<null | HTMLElement>(null);
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [visibleFilters,   setVisibleFilters]   = usePersistedState<string[]>("groups:visibleFilters", ["status", "teacher", "course", "days", "tags", "date"]);

  /* ── Which branch the group form works in ──────────────────
     A group lives in its COURSE's branch, so the course list is narrowed to the
     branch the group is created in (the one picked in the header; when the header
     names none, the user's only branch). On "All branches" nothing narrows it:
     every course the account can read is offered with its branch named and the
     group goes to the branch of the course picked. Editing keeps the group in
     the branch it already has. The rooms follow the same branch. */
  const allRooms = useMemo(() => roomsData?.data ?? [], [roomsData]);
  const headerBranchId = singleBranchId(selectedBranchId);
  // The branches the user may work in (the header offers the same ones). Also
  // the fallback for a header that names no branch: a user with a single branch
  // works in it, whether or not their selection has been settled yet.
  const { branches: accessibleBranches } = useAccessibleBranches();
  const defaultBranchId = headerBranchId ?? (accessibleBranches.length === 1 ? accessibleBranches[0].id : null);
  // Editing starts in the group's own branch and can be pointed at another one
  // on purpose (the Branch select): that moves the group, because a group
  // follows its course. Creating works in the header's branch.
  const { moving, moveToBranchId, scopeBranchId, keepCourseId, keepRoomId } = editBranchScope(
    editingId !== null
      ? {
          homeBranchId: editingOrigin?.branchId ?? defaultBranchId, pickedBranchId,
          courseId: editingOrigin?.courseId, roomId: editingOrigin?.roomId,
        }
      : { homeBranchId: defaultBranchId },
  );
  // GET /courses for the branch the form works in: named in the query and in
  // this request's own x-branch-id, the same request Settings > Courses makes, so
  // it is answered for every role that can work in that branch (CEO, branch
  // director, admin) and follows the form's branch when it changes. Never the
  // "x-branch-id: all" the form used to send: only a CEO can be expected to be
  // allowed to ask for every branch at once, and a refused or empty answer left
  // the picker without courses. With no single branch known (a CEO on "All
  // branches") nothing is named and the account's own scope decides, which is
  // what Settings > Courses sends there too.
  const coursesQuery = useAllCoursesQuery({ branchId: scopeBranchId ?? undefined }, { skip: !open });
  // currentData, not data: after a branch switch `data` still holds the previous
  // branch's list until the new one arrives.
  const listedCourses = coursesQuery.currentData?.data;
  const coursesLoaded = listedCourses !== undefined;
  const coursesLoading = coursesQuery.isLoading || (coursesQuery.isFetching && !coursesLoaded);
  const coursesFailed = coursesQuery.isError && !coursesLoaded;
  const allCourses = useMemo(() => listedCourses ?? [], [listedCourses]);
  // Every course listed since the form was opened, whichever branch's list it came
  // from. The list is read per branch, so a course picked in one branch is not in
  // the next branch's list - remembering it lets the form still tell which branch
  // that course belongs to (to drop it, or to refuse to save it). Reset on open.
  const [remembered, setRemembered] = useState<{ source: Course[] | undefined; byId: Record<string, Course> }>(
    { source: undefined, byId: {} },
  );
  if (listedCourses && listedCourses !== remembered.source) {
    setRemembered({
      source: listedCourses,
      byId: { ...remembered.byId, ...Object.fromEntries(listedCourses.map((c) => [c.id, c])) },
    });
  }
  const knownCourses = useMemo(() => Object.values(remembered.byId), [remembered.byId]);
  const courseChoices = useMemo(
    () => filterByBranch(allCourses.filter((c) => c.status === "ACTIVE"), scopeBranchId, keepCourseId),
    [allCourses, scopeBranchId, keepCourseId],
  );
  const chosenCourse = knownCourses.find((c) => c.id === form.courseId);
  const chosenRoom = allRooms.find((r) => r.id === form.roomId);
  // The branch the group will end up in; null while "All branches" and no course.
  const formBranchId = groupBranchId(scopeBranchId, chosenCourse);
  const roomChoices = useMemo(
    () => filterByBranch(allRooms.filter((r) => r.status === "ACTIVE"), formBranchId, keepRoomId),
    [allRooms, formBranchId, keepRoomId],
  );
  const branchNameOf = (item: Course | Room | undefined): string =>
    item?.branch?.name ?? branchNameById[branchIdOf(item) ?? ""] ?? "";

  // A course or room picked earlier is dropped as soon as it stops belonging to
  // the group's branch (the branch changed under the open form, or another
  // course was chosen on "All branches").
  useEffect(() => {
    if (!open) return;
    setForm((prev) => {
      const next = clearStaleBranchChoices(prev, {
        scopeBranchId, courses: knownCourses, rooms: allRooms,
        keepCourseId, keepRoomId,
      });
      return next.courseId === prev.courseId && next.roomId === prev.roomId ? prev : { ...prev, ...next };
    });
  }, [open, scopeBranchId, knownCourses, allRooms, keepCourseId, keepRoomId, form.courseId, form.roomId]);

  // The Branch select of the edit form: the branches the user may work in (see
  // accessibleBranches above), plus the group's own so it can show where the
  // group is now. A user with a single branch has nothing to choose.
  // (GET /branches is not readable by every role, so the user's own branches
  // name themselves first)
  const nameOfBranch = (id: string | null) =>
    accessibleBranches.find((b) => b.id === id)?.name ?? branchNameById[id ?? ""] ?? "";
  const homeBranchId = singleBranchId(editingOrigin?.branchId ?? defaultBranchId);
  const branchChoices = useMemo(
    () => branchSelectOptions(
      accessibleBranches,
      homeBranchId ? { id: homeBranchId, name: branchNameById[homeBranchId] ?? "" } : null,
    ),
    [accessibleBranches, homeBranchId, branchNameById],
  );
  const showBranchSelect = editingId !== null && accessibleBranches.length > 1;
  const targetBranchName = nameOfBranch(moveToBranchId);
  // (not claimed when the course list itself could not be read)
  const noCoursesToMoveTo = moving && coursesLoaded && courseChoices.length === 0;
  // The group's teachers stay selectable even when the teacher list (scoped to
  // the header's branch) does not contain them.
  const teacherChoices = useMemo(
    () => [
      ...activeTeachers,
      ...(editingOrigin?.teachers ?? []).filter((own) => !activeTeachers.some((tc) => tc.id === own.id)),
    ],
    [activeTeachers, editingOrigin],
  );

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const clearAllFilters = () => setFilters(DEFAULT_FILTERS);

  // status always holds one of the three options (default ACTIVE), so it only
  // counts as "changed" when it differs from the default.
  const hasActiveFilters = (Object.keys(filters) as (keyof Filters)[]).some((k) => {
    const v = filters[k];
    const def = DEFAULT_FILTERS[k];
    return Array.isArray(v) ? v.length > 0 : v !== def;
  });

  const filteredGroups = useMemo(() => {
    const today = todayIso();
    const list = allGroups.filter((g) => matchesFilters(g, filters, today));
    const sign = activeSortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const byColumn =
        activeSortKey === "studentCount"
          ? a.studentCount - b.studentCount
          : compareNames(String(a[activeSortKey as keyof GroupRow] ?? ""), String(b[activeSortKey as keyof GroupRow] ?? ""));
      // Groups that tie on the column (or every group, when sorted by name) come
      // out A -> Z by name, so the list is never in the server's arbitrary order.
      return sign * byColumn || compareNames(a.name, b.name);
    });
  }, [allGroups, filters, activeSortKey, activeSortDir]);

  const handleSort = (key: SortKey) => {
    setSortKey(key);
    setSortDir(activeSortKey === key && activeSortDir === "asc" ? "desc" : "asc");
  };

  const handleExportExcel = async () => {
    // GET /groups/excel only accepts a status of ACTIVE/INACTIVE — the app's
    // own status domain (ACTIVE/ARCHIVE/COMPLETED) is wider, so only ACTIVE
    // is forwarded as-is; other selections are left unfiltered rather than
    // risking a 400 from an unsupported enum value.
    // Excel endpoint takes a single teacherId — with several teachers picked
    // it is left unfiltered on that dimension rather than exporting a subset.
    const courseId = filters.course || undefined;
    const teacherId = filters.teacher.length === 1 ? filters.teacher[0] : undefined;
    try {
      const blob = await fetchGroupsExcel({
        status: filters.status === "ACTIVE" ? filters.status : undefined,
        branchId: selectedBranchId ?? undefined,
        courseId,
        teacherId,
        daysType: filters.days ? toDaysType(filters.days) : undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
        page: 1,
        // A large fixed limit instead of relying on `meta.total`/the on-screen
        // list (which is fetched with a hardcoded limit: 100) — this always
        // asks the backend for every matching record.
        limit: 1_000_000,
      }).unwrap();
      downloadExcelBlob(blob, "groups", branchLabel);
    } catch {
      toast.error(t("groups.actions.exportError"));
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // Course.months (duration in months) + trainingStart -> trainingEnd,
  // recomputed whenever either changes (course.months isn't guaranteed to be
  // set for every course — those quietly leave trainingEnd untouched rather
  // than clearing whatever the user may have entered manually).
  const recalcEndDate = (courseId: string, startDate: string) => {
    if (!startDate) return;
    const months = courseChoices.find((c) => c.id === courseId)?.months;
    if (!months) return;
    const end = addMonthsToIsoDate(startDate, months);
    if (end) setForm((prev) => ({ ...prev, trainingEnd: end }));
  };

  const handleCourseChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const courseId = e.target.value;
    setForm((prev) => ({ ...prev, courseId }));
    recalcEndDate(courseId, form.trainingStart);
  };

  const handleStartDateChange = (iso: string) => {
    setForm((prev) => ({ ...prev, trainingStart: iso }));
    recalcEndDate(form.courseId, iso);
  };

  const handleOpenAdd = () => {
    setEditingId(null);
    setEditingOrigin(null);
    setPickedBranchId(null);
    setRemembered({ source: undefined, byId: {} });
    setForm(EMPTY_FORM);
    setDaysMode("");
    setFormErrors({});
    setSaveError(null);
    setOpen(true);
  };

  const handleOpenEdit = useCallback((group: GroupRow) => {
    setEditingId(group.id);
    setEditingOrigin({
      courseId: group.courseId, roomId: group.roomId, branchId: singleBranchId(group.courseBranchId),
      teachers: group.teacherIds.map((id, i) => ({ id, name: group.teacherNames[i] ?? id })),
    });
    setPickedBranchId(null);
    setRemembered({ source: undefined, byId: {} });
    setForm({
      name: group.name,
      courseId: group.courseId,
      teacherIds: group.teacherIds,
      roomId: group.roomId,
      days: group.dayList,
      time: group.lessonStartTime,
      trainingStart: group.startDate,
      trainingEnd: group.endDate,
      tagIds: group.tagIds,
    });
    setDaysMode(classifyDayList(group.dayList));
    setFormErrors({});
    setSaveError(null);
    setOpen(true);
    setActionMenuAnchor(null);
  }, []);

  // The Branch select. Another branch than the group's own moves the group
  // there: its course and room belong to the old branch, so both are emptied and
  // must be picked again in the new one. Choosing the group's own branch again
  // cancels the move and gives its course and room back.
  const handleBranchPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.value;
    if (picked === homeBranchId) {
      setPickedBranchId(null);
      setForm((prev) => ({ ...prev, courseId: editingOrigin?.courseId ?? "", roomId: editingOrigin?.roomId ?? "" }));
    } else {
      setPickedBranchId(picked);
      setForm((prev) => ({ ...prev, courseId: "", roomId: "" }));
    }
    setFormErrors((prev) => ({ ...prev, course: undefined, room: undefined }));
  };

  const validate = () => {
    const errs: { name?: string; course?: string; room?: string } = {};
    if (!form.name.trim()) errs.name = t("groups.form.errors.name");
    if (!form.courseId)    errs.course = t("groups.form.errors.course");
    else {
      // Last line of defence: the pickers only offer the branch's own courses
      // and rooms, but a course of another branch would silently move the group
      // there, so nothing is sent while the choice does not fit the group's
      // branch. A course/room an edited group already had is not re-judged.
      const conflict = findBranchConflict({
        scopeBranchId,
        course: keepCourseId === form.courseId ? undefined : chosenCourse,
        room: form.roomId && keepRoomId !== form.roomId ? chosenRoom : undefined,
      });
      if (conflict === "course") {
        errs.course = t("groups.form.errors.courseBranch", {
          courseBranch: branchNameOf(chosenCourse), branch: nameOfBranch(scopeBranchId),
        });
      } else if (conflict === "room") {
        errs.room = t("groups.form.errors.roomBranch", {
          branch: nameOfBranch(formBranchId) || branchNameOf(chosenCourse),
        });
      }
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaveError(null);
    const payload = {
      name: form.name.trim(),
      courseId: form.courseId,
      teacherIds: form.teacherIds.length ? form.teacherIds : undefined,
      roomId: form.roomId || undefined,
      days: form.days.length ? form.days : undefined,
      time: form.time || undefined,
      trainingStart: form.trainingStart || undefined,
      // Only sent when editing; on create the backend computes it from the course.
      trainingEnd: editingId !== null ? form.trainingEnd || undefined : undefined,
      tagIds: form.tagIds.length ? form.tagIds : undefined,
    };
    try {
      if (editingId !== null) {
        // A move is just the new courseId: the group follows its course. No
        // x-branch-id of the target is added (unlike createGroup) - the group
        // still lives in its old branch when the request arrives, and a header
        // naming the target branch could make the backend fail to find it there.
        await updateGroup({ id: editingId, ...payload }).unwrap();
        toast.success(moving ? t("groups.toast.moved", { branch: targetBranchName }) : t("groups.toast.updated"));
      } else {
        // Names the branch the group is meant for (the course's branch decides
        // where the backend files it), rather than whatever the header holds.
        await createGroup({ ...payload, branchId: formBranchId ?? undefined }).unwrap();
        toast.success(t("groups.toast.created"));
      }
      setOpen(false);
    } catch (err) {
      const detail = extractApiError(err);
      console.error("Group save failed:", err);
      const message = detail ? `${t("groups.form.errors.save")}: ${detail}` : t("groups.form.errors.save");
      setSaveError(message);
      toast.error(message);
    }
  };

  // An active group's "Delete" is really an archive: PATCH
  // /groups/{id}/toggle-status (Swagger, same endpoint SingleGroup's own
  // "toggle status" button already uses) flips the group between ACTIVE and
  // ARCHIVE without touching its students/teachers/attendance. The real DELETE
  // /groups/{id} is only offered for a group that is already archived (see
  // handlePermanentDelete), since the backend rejects it while anything still
  // references the group.
  const handleToggleStatus = useCallback(async (id: string) => {
    setActionMenuAnchor(null);
    try {
      await toggleGroupStatus(id).unwrap();
      toast.success(t("groups.toast.statusToggled"));
    } catch (err) {
      const detail = extractApiError(err);
      const message = detail ? `${t("groups.toast.statusToggleError")}: ${detail}` : t("groups.toast.statusToggleError");
      toast.error(message);
    }
  }, [toggleGroupStatus, toast, t]);

  // After a refusal (409): the teacher(s) and the removed students that still
  // reference the group, as far as this page can tell. Attendance can't be
  // counted from here, so the dialog only names it as a possibility.
  const loadDeleteLinks = async (groupId: string) => {
    const teachers = allGroups.find((g) => g.id === groupId)?.teacherNames ?? [];
    setPermanentDeleteLinks({ teachers, removedStudents: 0 });
    try {
      const [inactive, deleted] = await Promise.all(
        (["INACTIVE", "DELETED"] as const).map((status) => fetchGroupRoster({ groupId, status, limit: 1 }).unwrap()),
      );
      const size = (r: { rows: unknown[]; meta?: { total?: number } }) => Math.max(r.meta?.total ?? 0, r.rows.length);
      setPermanentDeleteLinks({ teachers, removedStudents: size(inactive) + size(deleted) });
    } catch {
      /* best effort: the teacher line above is still shown */
    }
  };

  // An archived group's "Delete" is the real thing: DELETE /groups/{id} (Swagger:
  // "Hard Delete", refused with 409 Conflict while the group still has users —
  // students/teachers — or attendance records). A refusal keeps the dialog open
  // and shows the server's own reason, so the group is never reported deleted
  // when it isn't (and the real cause is never replaced by a guess).
  const handlePermanentDelete = async () => {
    const groupId = permanentDeleteId;
    if (!groupId) return;
    setPermanentDeleteError(null);
    try {
      await deleteGroup(groupId).unwrap();
      setPermanentDeleteId(null);
      toast.success(t("groups.toast.deleted"));
    } catch (err) {
      const detail = extractApiError(err);
      const generic = t("groups.toast.deleteError");
      const message = detail ? `${generic}: ${detail}` : generic;
      setPermanentDeleteError(message);
      toast.error(message);
      if ((err as { status?: unknown })?.status === 409) void loadDeleteLinks(groupId);
    }
  };

  // The row callbacks keep their identity between renders (see GroupTableRow).
  const openGroup = useCallback((id: string) => navigate(`/groups/${id}`), [navigate]);
  const toggleRowMenu = useCallback((e: React.MouseEvent<HTMLElement>, id: string) => {
    const el = e.currentTarget;
    setActionMenuAnchor((prev) => (prev?.id === id ? null : { el, id }));
  }, []);
  const closeRowMenu = useCallback(() => setActionMenuAnchor(null), []);
  const archiveOrDelete = useCallback((g: GroupRow) => {
    if (g.status === "ACTIVE") {
      setDeleteConfirmId(g.id);
      setActionMenuAnchor(null);
    } else if (isArchivedGroup(g)) {
      setPermanentDeleteError(null);
      setPermanentDeleteLinks(null);
      setPermanentDeleteId(g.id);
      setActionMenuAnchor(null);
    } else {
      handleToggleStatus(g.id);
    }
  }, [handleToggleStatus]);

  const col = (key: string) => visibleCols.includes(key);

  /* ── UI ─────────────────────────────────────────────────── */
  return (
    <Box sx={{ p: 3 }}>
      {/* HEADER */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={3}>
        <Stack direction="row" alignItems="baseline" gap={1.5}>
          <Typography variant="h5" fontWeight={700} fontSize={26}>{t("groups.pageTitle")}</Typography>
          <Typography fontSize={14} color="text.secondary">
            {t("groups.summary", { branch: branchLabel, count: filteredGroups.length })}
          </Typography>
        </Stack>
        <Button
          startIcon={<GoPlus />}
          variant="contained"
          onClick={handleOpenAdd}
          sx={{
            borderRadius: "12px", px: 3, py: 1.2, fontWeight: 700, fontSize: 13,
            textTransform: "uppercase", letterSpacing: 0.5,
            bgcolor: "#1a3a4a", "&:hover": { bgcolor: "#122a38" }, boxShadow: "none",
          }}
        >
          {t("groups.actions.addNew")}
        </Button>
      </Stack>

      {/* FILTERS — always visible, compact single row (wraps if it doesn't fit) */}
      <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1} mb={1.5}>
        {visibleFilters.includes("status") && (
          <DropdownFilter
            label={t("groups.filters.status")}
            value={filters.status ? [filters.status] : []}
            options={STATUS_OPTIONS}
            onChange={(v) => setFilter("status", v[0] ?? "")}
          />
        )}
        {visibleFilters.includes("teacher") && (
          <DropdownFilter
            label={t("groups.filters.teacher")}
            value={filters.teacher}
            options={activeTeachers.map((tc) => ({ value: tc.id, label: tc.name }))}
            onChange={(v) => setFilter("teacher", v)}
            multiple
          />
        )}
        {visibleFilters.includes("course") && (
          <DropdownFilter
            label={t("groups.filters.courses")}
            value={filters.course ? [filters.course] : []}
            options={(courseOptions ?? []).map((c) => ({ value: c.id, label: c.name }))}
            onChange={(v) => setFilter("course", v[0] ?? "")}
          />
        )}
        {visibleFilters.includes("days") && (
          <DropdownFilter
            label={t("groups.filters.days")}
            value={filters.days ? [filters.days] : []}
            options={DAY_FILTER_OPTIONS}
            onChange={(v) => setFilter("days", v[0] ?? "")}
          />
        )}
        {visibleFilters.includes("tags") && (
          <DropdownFilter
            label={t("groups.filters.tags")}
            value={filters.tags}
            options={tagOptions}
            emptyLabel={t("groups.filters.noOptions", { defaultValue: "No options" })}
            onChange={(v) => setFilter("tags", v)}
          />
        )}
        {visibleFilters.includes("date") && (
          <>
            <DateFilter
              label={t("groups.filters.startDate")}
              value={filters.startDate}
              onChange={(v) => setFilter("startDate", v)}
              onClear={() => setFilter("startDate", "")}
            />
            <DateFilter
              label={t("groups.filters.endDate")}
              value={filters.endDate}
              onChange={(v) => setFilter("endDate", v)}
              onClear={() => setFilter("endDate", "")}
            />
          </>
        )}
        {hasActiveFilters && (
          <IconButton
            onClick={clearAllFilters}
            title={t("groups.filters.clearAll")}
            sx={{
              width: FILTER_HEIGHT, height: FILTER_HEIGHT, border: "1px solid var(--color-border)", borderRadius: "6px",
              color: "var(--color-text-secondary)", bgcolor: "var(--color-surface)", "&:hover": { borderColor: FILTER_BLUE, color: FILTER_BLUE, bgcolor: "var(--color-surface)" },
            }}
          >
            <IoClose size={16} />
          </IconButton>
        )}
      </Stack>

      {/* FILTERS / COLUMNS toolbar */}
      <Stack direction="row" justifyContent="flex-end" gap={1} mb={1.5}>
        <Box sx={{ position: "relative" }}>
          <Button
            size="small"
            startIcon={<TbAdjustmentsHorizontal size={15} />}
            variant="outlined"
            onClick={() => setShowFiltersPanel((p) => !p)}
            sx={{
              borderRadius: "6px", height: FILTER_HEIGHT,
              borderColor: showFiltersPanel ? FILTER_BLUE : "var(--color-border)",
              color: showFiltersPanel ? FILTER_BLUE : "var(--color-text-secondary)",
              bgcolor: showFiltersPanel ? "var(--color-primary-surface)" : "var(--color-surface)",
              fontSize: 13, fontWeight: 500, px: 1.5, textTransform: "none",
            }}
          >
            {t("groups.filters.filtersButton")}
          </Button>
          {showFiltersPanel && (
            <Paper
              variant="outlined"
              sx={{
                position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 20,
                borderRadius: 2, borderColor: "var(--color-border)", p: 2, width: 300, maxWidth: "calc(100vw - 32px)",
                boxShadow: "0 12px 32px rgba(0,0,0,0.14)",
              }}
            >
              <Typography fontWeight={600} fontSize={13} color="var(--color-text-primary)" mb={1.5}>
                {t("groups.filters.filtersButton")}
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                {FILTER_TOGGLES.map((f) => {
                  const checked = visibleFilters.includes(f.key);
                  return (
                    <Box
                      key={f.key}
                      onClick={() =>
                        setVisibleFilters((prev) =>
                          prev.includes(f.key) ? prev.filter((k) => k !== f.key) : [...prev, f.key]
                        )
                      }
                      sx={{
                        display: "flex", alignItems: "center", gap: 1, cursor: "pointer",
                        border: "1px solid", borderColor: checked ? "primary.main" : "var(--color-border)",
                        borderRadius: "8px", px: 1.2, py: 0.6, bgcolor: checked ? "var(--color-primary-surface)" : "var(--color-surface)",
                      }}
                    >
                      <Box
                        sx={{
                          width: 14, height: 14, borderRadius: 0.5, border: "2px solid",
                          borderColor: checked ? "primary.main" : "var(--color-border)",
                          bgcolor: checked ? "primary.main" : "transparent",
                          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                        }}
                      >
                        {checked && <Box sx={{ width: 7, height: 7, bgcolor: "white", borderRadius: 0.25 }} />}
                      </Box>
                      <Typography fontSize={12} color={checked ? "primary.main" : "#344054"}>{f.label}</Typography>
                    </Box>
                  );
                })}
              </Stack>
            </Paper>
          )}
        </Box>
        <Button
          size="small"
          startIcon={<TbColumns3 size={15} />}
          variant="outlined"
          onClick={(e) => setColumnsAnchor(e.currentTarget)}
          sx={{
            borderRadius: "6px", height: FILTER_HEIGHT, borderColor: "var(--color-border)", color: "var(--color-text-secondary)",
            fontSize: 13, fontWeight: 500, px: 1.5, textTransform: "none",
          }}
        >
          {t("groups.filters.columns")}
        </Button>
        <Menu
          anchorEl={columnsAnchor}
          open={Boolean(columnsAnchor)}
          onClose={() => setColumnsAnchor(null)}
          PaperProps={{ sx: { borderRadius: 2, minWidth: 160, mt: 0.5 } }}
        >
          {ALL_COLUMNS.map((c) => (
            <MenuItem
              key={c.key}
              onClick={() =>
                setVisibleCols((prev) =>
                  prev.includes(c.key)
                    ? prev.filter((k) => k !== c.key)
                    : [...prev, c.key]
                )
              }
              sx={{ fontSize: 13, gap: 1 }}
            >
              <Box
                sx={{
                  width: 16, height: 16, borderRadius: 0.5, border: "2px solid",
                  borderColor: visibleCols.includes(c.key) ? "primary.main" : "var(--color-border)",
                  bgcolor: visibleCols.includes(c.key) ? "primary.main" : "transparent",
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                }}
              >
                {visibleCols.includes(c.key) && (
                  <Box sx={{ width: 8, height: 8, bgcolor: "white", borderRadius: 0.25 }} />
                )}
              </Box>
              {COLUMN_LABELS[c.key] ?? c.label}
            </MenuItem>
          ))}
        </Menu>
      </Stack>

      {/* TABLE */}
      <Box>
        {groupsLoading && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress size={28} />
          </Box>
        )}

        {!groupsLoading && groupsError && (
          <Box sx={{ py: 6, textAlign: "center" }}>
            <Typography color="error" fontSize={14}>{t("groups.loadError")}</Typography>
          </Box>
        )}

        {!groupsLoading && !groupsError && (
        <TableContainer>
          <Table sx={{ borderCollapse: "separate", borderSpacing: "0 10px" }}>
            <TableHead>
              <TableRow
                sx={{
                  "& th": {
                    fontWeight: 600, fontSize: 13, color: "var(--color-text-primary)",
                    py: 1.5, border: "none",
                  },
                }}
              >
                <TableCell sx={{ width: 40 }} />
                <TableCell>
                  <TableSortLabel
                    active={activeSortKey === "name"}
                    direction={activeSortDir}
                    onClick={() => handleSort("name")}
                  >
                    {t("groups.table.group")}
                  </TableSortLabel>
                </TableCell>
                {col("course")       && <TableCell><TableSortLabel active={activeSortKey === "course"}       direction={activeSortDir} onClick={() => handleSort("course")}>{t("groups.table.course")}</TableSortLabel></TableCell>}
                {col("teacher")      && <TableCell><TableSortLabel active={activeSortKey === "teacher"}      direction={activeSortDir} onClick={() => handleSort("teacher")}>{t("groups.table.teacher")}</TableSortLabel></TableCell>}
                {col("days")         && <TableCell><TableSortLabel active={activeSortKey === "days"}         direction={activeSortDir} onClick={() => handleSort("days")}>{t("groups.table.days")}</TableSortLabel></TableCell>}
                {col("training")     && <TableCell><TableSortLabel active={activeSortKey === "startDate"}    direction={activeSortDir} onClick={() => handleSort("startDate")}>{t("groups.table.trainingDates")}</TableSortLabel></TableCell>}
                {col("week")         && <TableCell>{t("groups.table.weekOfStudy")}</TableCell>}
                {col("room")         && <TableCell>{t("groups.table.room")}</TableCell>}
                {col("studentCount") && <TableCell><TableSortLabel active={activeSortKey === "studentCount"} direction={activeSortDir} onClick={() => handleSort("studentCount")}>{t("groups.table.students")}</TableSortLabel></TableCell>}
                <TableCell align="right">{t("groups.table.actions")}</TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {filteredGroups.map((g, i) => (
                <GroupTableRow
                  key={g.id}
                  group={g}
                  index={i}
                  visibleCols={visibleCols}
                  menuAnchor={actionMenuAnchor?.id === g.id ? actionMenuAnchor.el : null}
                  smsLoading={isLoadingSmsRoster}
                  onOpen={openGroup}
                  onMenuToggle={toggleRowMenu}
                  onMenuClose={closeRowMenu}
                  onEdit={handleOpenEdit}
                  onSms={handleOpenGroupSms}
                  onArchiveOrDelete={archiveOrDelete}
                />
              ))}
              {filteredGroups.length === 0 && (
                <TableRow>
                  <TableCell colSpan={12} align="center" sx={{ py: 6, color: "var(--color-text-muted)" }}>
                    {t("groups.table.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        )}
      </Box>

      {/* EXCEL */}
      <Tooltip title={t("groups.actions.exportExcel")} placement="left">
        <span style={{ position: "fixed", bottom: 28, right: 28 }}>
          <IconButton
            onClick={handleExportExcel}
            disabled={isExportingExcel}
            sx={{
              bgcolor: "var(--color-surface)", color: "#217346",
              width: 40, height: 40,
              boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
              border: "1px solid var(--color-border)",
              "&:hover": { bgcolor: "var(--color-success-surface)" },
            }}
          >
            {isExportingExcel ? <CircularProgress size={18} /> : <PiMicrosoftExcelLogoFill size={20} />}
          </IconButton>
        </span>
      </Tooltip>

      {/* ── DRAWER ───────────────────────────────────────────── */}
      <Drawer
        anchor="right"
        open={open}
        onClose={() => setOpen(false)}
        onKeyDown={submitOnEnter(handleSave, isCreating || isUpdating)}
        PaperProps={{ sx: { width: 420, maxWidth: "100vw", bgcolor: "var(--color-surface-alt)" } }}
      >
        {/* Header */}
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="center"
          sx={{ px: 3, py: 2.5, bgcolor: "var(--color-surface)", borderBottom: "1px solid var(--color-border)" }}
        >
          <Typography fontWeight={700} fontSize={17} color="var(--color-text-primary)">
            {editingId !== null ? t("groups.form.editTitle") : t("groups.form.addTitle")}
          </Typography>
          <IconButton size="small" onClick={() => setOpen(false)} sx={{ color: "var(--color-text-muted)" }}>
            <IoClose size={20} />
          </IconButton>
        </Stack>

        {/* Body */}
        <Box sx={{ px: 3, py: 3, overflowY: "auto", flex: 1 }}>

          {/* Name */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.name")}
            </Typography>
            <TextField
              name="name"
              value={form.name}
              onChange={handleChange}
              size="small"
              fullWidth
              error={!!formErrors.name}
              helperText={formErrors.name}
              sx={inputSx}
            />
          </Box>

          {/* Branch — edit only. Another branch than the group's own moves the
              group there (it follows its course), so it is a deliberate choice. */}
          {showBranchSelect && (
            <Box mb={2.5}>
              <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
                {t("groups.form.branch")}
              </Typography>
              <TextField
                select
                name="branchId"
                value={scopeBranchId ?? ""}
                onChange={handleBranchPick}
                size="small"
                fullWidth
                sx={inputSx}
              >
                {branchChoices.map((b) => (
                  <MenuItem key={b.id} value={b.id} sx={{ fontSize: 13 }}>{b.name}</MenuItem>
                ))}
              </TextField>
              {moving && (
                <Typography fontSize={12} color="warning.main" mt={0.8} role="status">
                  {t("groups.form.branchMoveNotice", { branch: targetBranchName })}
                </Typography>
              )}
            </Box>
          )}

          {/* Select course */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.course")}
            </Typography>
            <TextField
              select
              name="courseId"
              value={form.courseId}
              onChange={handleCourseChange}
              size="small"
              fullWidth
              error={!!formErrors.course || noCoursesToMoveTo}
              // On "All branches" the group goes to the branch of the course, so
              // that branch is spelled out once a course is picked. A branch
              // with no course to move the group into says what to do first.
              helperText={formErrors.course
                ?? (noCoursesToMoveTo
                  ? t("groups.form.branchNoCourses", { branch: targetBranchName })
                  : scopeBranchId === null && chosenCourse
                    ? t("groups.form.courseBranchNotice", { branch: branchNameOf(chosenCourse) })
                    : undefined)}
              sx={inputSx}
            >
              {courseChoices.length === 0 && (
                <MenuItem disabled sx={{ fontSize: 13 }}>
                  {coursesLoading
                    ? t("groups.form.coursesLoading")
                    : coursesFailed ? t("groups.form.coursesError") : t("groups.form.coursesEmpty")}
                </MenuItem>
              )}
              {courseChoices.map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ fontSize: 13 }}>
                  {scopeBranchId === null && branchNameOf(c) ? `${c.name} — ${branchNameOf(c)}` : c.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {/* Select teacher — single choice only, closes right after picking */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.teacher")}
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              value={form.teacherIds[0] ?? ""}
              onChange={(e) => setForm((p) => ({ ...p, teacherIds: e.target.value ? [e.target.value] : [] }))}
              error={teachersError && activeTeachers.length === 0}
              helperText={teachersError && activeTeachers.length === 0 ? t("groups.form.teachersError") : undefined}
              SelectProps={{
                displayEmpty: true,
                renderValue: (selected) =>
                  selected
                    ? teacherChoices.find((tc) => tc.id === selected)?.name ?? String(selected)
                    : <span style={{ color: "var(--color-text-muted)" }}>{t("groups.form.teacher")}</span>,
              }}
              sx={inputSx}
            >
              {teacherChoices.length === 0 && (
                <MenuItem disabled sx={{ fontSize: 13 }}>
                  {teachersLoading ? t("groups.form.teachersLoading") : t("groups.form.teachersEmpty")}
                </MenuItem>
              )}
              {teacherChoices.map((tc) => (
                <MenuItem key={tc.id} value={tc.id} sx={{ fontSize: 13 }}>{tc.name}</MenuItem>
              ))}
            </TextField>
          </Box>

          {/* Days — quick presets (Odd/Even/Weekend/Every day), "Other" reveals the manual weekday picker */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.days")}
            </Typography>
            <TextField
              select
              fullWidth
              size="small"
              value={daysMode}
              onChange={(e) => {
                const mode = e.target.value;
                setDaysMode(mode);
                if (mode !== "Other") setForm((p) => ({ ...p, days: DAYS_PRESETS[mode] ?? [] }));
              }}
              SelectProps={{
                displayEmpty: true,
                renderValue: (selected) =>
                  selected
                    ? DAY_FILTER_OPTIONS.find((o) => o.value === selected)?.label ?? String(selected)
                    : <span style={{ color: "var(--color-text-muted)" }}>{t("groups.form.days")}</span>,
              }}
              sx={inputSx}
            >
              {DAY_FILTER_OPTIONS.map((o) => (
                <MenuItem key={o.value} value={o.value} sx={{ fontSize: 13 }}>{o.label}</MenuItem>
              ))}
            </TextField>
            {daysMode === "Other" && (
              <TextField
                select
                fullWidth
                size="small"
                SelectProps={{
                  multiple: true,
                  value: form.days,
                  onChange: (e) => setForm((p) => ({ ...p, days: e.target.value as GroupDay[] })),
                  displayEmpty: true,
                  renderValue: (selected) =>
                    (selected as GroupDay[]).length
                      ? (selected as GroupDay[]).map((d) => WEEKDAY_LABELS[d]).join(", ")
                      : <span style={{ color: "var(--color-text-muted)" }}>{t("groups.form.days")}</span>,
                }}
                sx={{ ...inputSx, mt: 1 }}
              >
                {WEEKDAY_VALUES.map((day) => (
                  <MenuItem key={day} value={day} sx={{ fontSize: 13 }}>{WEEKDAY_LABELS[day]}</MenuItem>
                ))}
              </TextField>
            )}
          </Box>

          {/* Select room — right after Days, for both create and edit */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.room")}
            </Typography>
            <TextField
              select
              name="roomId"
              value={form.roomId}
              onChange={handleChange}
              size="small"
              fullWidth
              error={!!formErrors.room}
              helperText={formErrors.room}
              sx={inputSx}
            >
              <MenuItem value="" sx={{ fontSize: 13 }}>—</MenuItem>
              {roomChoices.map((r) => (
                <MenuItem key={r.id} value={r.id} sx={{ fontSize: 13 }}>
                  {/* Until a branch is settled (All branches, no course yet) the same room name can exist in several branches */}
                  {formBranchId === null && branchNameOf(r) ? `${r.name} — ${branchNameOf(r)}` : r.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {/* Lesson start time — 08:00–20:00 in 1-hour steps */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.lessonStartTime")}
            </Typography>
            <TimeSelectField
              value={form.time}
              onChange={(time) => setForm((p) => ({ ...p, time }))}
              placeholder={t("groups.form.noTimeSelected")}
            />
          </Box>

          {/* Group start date */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.startDate")}
            </Typography>
            <DatePickerField
              value={form.trainingStart}
              onChange={handleStartDateChange}
              shortcuts
            />
          </Box>

          {/* Group end date — edit only. A new group isn't asked for it (and
              none is posted): the backend derives it from the course's
              duration. */}
          {editingId !== null && (
            <Box mb={2.5}>
              <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
                {t("groups.form.endDate")}
              </Typography>
              <DatePickerField value={form.trainingEnd} onChange={(iso) => setForm((prev) => ({ ...prev, trainingEnd: iso }))} />
            </Box>
          )}

          {/* Tags — GROUP-type tags from Settings > Tags (GET /tags/select) */}
          <Box mb={2.5}>
            <Typography fontSize={13} fontWeight={500} color="var(--color-text-primary)" mb={0.8}>
              {t("groups.form.tags")}
            </Typography>
            <GroupTagsSelect
              value={form.tagIds}
              onChange={(tagIds) => setForm((p) => ({ ...p, tagIds }))}
              placeholder={t("singleGroup.editGroupDrawer.addNewTags")}
            />
          </Box>

          {saveError && (
            <Typography fontSize={13} color="error" mb={2}>{saveError}</Typography>
          )}

          {/* Submit */}
          <Button
            fullWidth
            variant="contained"
            onClick={handleSave}
            disabled={isCreating || isUpdating}
            startIcon={(isCreating || isUpdating) ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{
              borderRadius: "20px", py: 1.2,
              fontWeight: 600, fontSize: 14,
              bgcolor: "#5c7fa3",
              "&:hover": { bgcolor: "#4a6a8a" },
              boxShadow: "none",
              textTransform: "none",
            }}
          >
            {t("groups.actions.submit")}
          </Button>
        </Box>
      </Drawer>

      {/* SMS DRAWER */}
      <SendSmsModal
        open={smsGroupId !== null}
        onClose={() => { setSmsGroupId(null); setSmsStudentIds([]); }}
        studentIds={smsStudentIds}
        recipientLabel={t("groups.sms.recipientLabel")}
        sender="3700"
      />

      {/* DELETE CONFIRM */}
      <Dialog open={deleteConfirmId !== null} onClose={() => setDeleteConfirmId(null)} PaperProps={{ sx: { borderRadius: 2, minWidth: 360 } }}>
        <DialogTitle sx={{ fontWeight: 600 }}>{t("groups.deleteDialog.title")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">{t("groups.deleteDialog.body")}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button variant="outlined" onClick={() => setDeleteConfirmId(null)} sx={{ textTransform: "none", borderRadius: 1.5 }}>
            {t("groups.deleteDialog.cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => {
              if (deleteConfirmId) handleToggleStatus(deleteConfirmId);
              setDeleteConfirmId(null);
            }}
            sx={{ textTransform: "none", borderRadius: 1.5 }}
          >
            {t("groups.deleteDialog.confirm")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* PERMANENT DELETE CONFIRM (archived groups) */}
      <Dialog
        open={permanentDeleteId !== null}
        onClose={() => { if (!isDeletingGroup) setPermanentDeleteId(null); }}
        PaperProps={{ sx: { borderRadius: 2, minWidth: 360, maxWidth: 460 } }}
      >
        <DialogTitle sx={{ fontWeight: 600 }}>{t("groups.permanentDeleteDialog.title")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">{t("groups.permanentDeleteDialog.body")}</Typography>
          {permanentDeleteError && (
            <Typography variant="body2" sx={{ color: "#d32f2f", mt: 1.5 }}>{permanentDeleteError}</Typography>
          )}
          {permanentDeleteError && permanentDeleteLinks && (
            <Box sx={{ mt: 1.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{t("groups.permanentDeleteDialog.stillLinked")}</Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, fontSize: 13, color: "text.secondary" }}>
                {permanentDeleteLinks.teachers.length > 0 && (
                  <li>{t("groups.permanentDeleteDialog.linkedTeachers", { names: permanentDeleteLinks.teachers.join(", ") })}</li>
                )}
                {permanentDeleteLinks.removedStudents > 0 && (
                  <li>{t("groups.permanentDeleteDialog.linkedStudents", { count: permanentDeleteLinks.removedStudents })}</li>
                )}
                <li>{t("groups.permanentDeleteDialog.linkedAttendance")}</li>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {t("groups.permanentDeleteDialog.cannotRemove")}
              </Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            variant="outlined"
            disabled={isDeletingGroup}
            onClick={() => setPermanentDeleteId(null)}
            sx={{ textTransform: "none", borderRadius: 1.5 }}
          >
            {t("groups.permanentDeleteDialog.cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={isDeletingGroup}
            onClick={handlePermanentDelete}
            sx={{ textTransform: "none", borderRadius: 1.5 }}
          >
            {t("groups.permanentDeleteDialog.confirm")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
