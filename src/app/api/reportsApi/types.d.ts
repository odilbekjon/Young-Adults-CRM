// Swagger documents every /reports endpoint's parameters but never expands the Responses, so the
// row shapes below are normalized defensively (as archivesApi and groupsApi do). The attendance
// report's `orderBy` enum (studentName, status, groupName, attendance) pins down the field names
// read first.
//
// `x-lang` and `x-branch-id` are sent by baseApi. `branchId` still appears in the request types
// because these reports have a branch filter of their own, independent of the globally selected
// branch.

// ── Attendance ───────────────────────────────────────────────────────────────
export type AttendanceReportOrderBy = "studentName" | "status" | "groupName" | "attendance";

export interface AttendanceReportRequest {
  startDate?: string;
  endDate?: string;
  branchId?: string;
  groupId?: string;
  orderBy?: AttendanceReportOrderBy;
}

export interface AttendanceReportRow {
  id: string;
  studentName: string;
  status: string;
  groupName: string;
  // Raw value as returned by the backend — it may be a boolean, a count or a
  // label, so it is preserved as-is and interpreted at render time.
  attendance: boolean | number | string | null;
}

// ── Conversion ───────────────────────────────────────────────────────────────
export interface ConversionReportRequest {
  startDate?: string;
  endDate?: string;
  sourceId?: string;
  userId?: string;
  branchId?: string;
}

export interface ConversionReportLead {
  id: string;
  fullName: string;
  phone: string;
  status: string;
  staffName: string;
}

export interface ConversionReportResult {
  leads: ConversionReportLead[];
  // Stage name → count, when the backend returns its own funnel totals.
  // Empty when it only returns rows (the page then derives the counts).
  stageCounts: Record<string, number>;
}

// ── Leads ────────────────────────────────────────────────────────────────────
export interface LeadsReportRequest {
  startDate?: string;
  endDate?: string;
  branchId?: string;
  status?: string;
}

export interface ReportBreakdownItem {
  name: string;
  value: number;
}

export interface LeadsReportResult {
  total: number;
  bySource: ReportBreakdownItem[];
  byMonth: ReportBreakdownItem[];
}

// ── Left students ────────────────────────────────────────────────────────────
export interface LeftStudentsReportRequest {
  startDate?: string;
  endDate?: string;
  branchId?: string;
  groupId?: string;
}

export interface LeftStudentsReportResult {
  total: number;
  byTeacher: ReportBreakdownItem[];
  byCourse: ReportBreakdownItem[];
  byMonth: ReportBreakdownItem[];
  byReason: ReportBreakdownItem[];
}
