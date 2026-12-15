export type GroupDay =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

// Backend stores course price as a range/tier structure on read (Decimal.js
// serialization), but accepts a plain number on write — same shape as
// coursesApi's CoursePrice.
export interface GroupCoursePrice {
  s: number;
  e: number;
  d: number[];
}

export interface GroupCourse {
  id: string;
  name: string;
  price: GroupCoursePrice;
  branchId: string;
  status: string;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GroupRoom {
  id: string;
  name: string;
  capacity: number;
  branchId: string;
  status: string;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GroupPersonRef {
  id: string;
  name: string;
  role: string;
  photo: string | null;
  phone: string;
  // Only on GET /groups/{id} `students[]` (Swagger) — the member's own place
  // in THIS group (their /student-groups membership), next to the account-wide
  // studentStatus. Absent on teachers and on older responses.
  studentStatus?: string;
  studentGroupStatus?: StudentGroupStatus;
  studentGroupId?: string;
  joinedAt?: string | null;
  paymentStartDate?: string | null;
  customPrice?: number | null;
  // Only on GET /groups/{id} `students[]`: whether the member owes for THIS group
  // (not the account-wide balance), with aliases, and how much (see
  // utils/groupDebt). Absent on older responses.
  buQarzmi?: boolean;
  hasDebt?: boolean;
  isDebtor?: boolean;
  isDebt?: boolean;
  debt?: number;
  debtAmount?: number;
  groupDebt?: number;
}

export interface GroupTagRef {
  id: string;
  name: string;
}

export interface Group {
  id: string;
  name: string;
  status: string;
  courseId: string;
  roomId: string | null;
  days: GroupDay[];
  time: string | null;
  // GET /groups sends a number (e.g. 14), not only free text.
  weekOfStudy: string | number | null;
  trainingStart: string | null;
  trainingEnd: string | null;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
  course: GroupCourse;
  room: GroupRoom | null;
  daysType: "EVEN" | "ODD" | string;
  teachers: GroupPersonRef[];
  students: GroupPersonRef[];
  // Tags attached to the group — backend shape not confirmed, either may come.
  tags?: GroupTagRef[];
  tagIds?: string[];
}

export interface groupsRequest {
  page?: number;
  limit?: number;
  tagId?: string;
  // Only the groups this teacher teaches (the teacher's profile list).
  teacherId?: string;
  // Narrows the list on the server (the Groups page's Archive filter asks for
  // ARCHIVE). Left out, every group comes back, whatever its status.
  status?: string;
}

export interface groupsResponse {
  success: boolean;
  data: Group[];
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface GroupResponse {
  success: boolean;
  message?: string;
  data: Group;
}

// GET /groups/{id} ro'yxatdagidan farqli, tekislangan shaklda qaytadi:
// course/room ichma-ich obyekt o'rniga courseName/coursePrice/roomName/roomCapacity
// to'g'ridan-to'g'ri Group darajasida keladi.
export interface GroupDetail {
  id: string;
  name: string;
  status?: string;
  courseId: string;
  courseName: string;
  coursePrice: GroupCoursePrice;
  daysType: "EVEN" | "ODD" | string;
  days?: GroupDay[];
  time: string | null;
  weekOfStudy?: string | number | null;
  roomId: string | null;
  roomName: string | null;
  roomCapacity: number | null;
  trainingStart: string | null;
  trainingEnd: string | null;
  teachers: GroupPersonRef[];
  students?: GroupPersonRef[];
  tags?: GroupTagRef[];
  tagIds?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface GroupDetailResponse {
  success: boolean;
  message?: string;
  data: GroupDetail;
}

export interface CreateGroupRequest {
  name: string;
  courseId: string;
  roomId?: string;
  days?: GroupDay[];
  time?: string;
  weekOfStudy?: string;
  trainingStart?: string;
  trainingEnd?: string;
  teacherIds?: string[];
  studentIds?: string[];
  tagIds?: string[];
  // The branch the group is created in. NOT a body field (Swagger's body for
  // POST /groups lists none, so none is sent): it only becomes this request's
  // x-branch-id header, the same way createCourse names its branch.
  branchId?: string;
}

export interface UpdateGroupRequest extends Partial<Omit<CreateGroupRequest, "name" | "courseId" | "branchId">> {
  id: string;
  name?: string;
  courseId?: string;
}

export interface DeleteGroupResponse {
  success: boolean;
  message?: string;
}

// POST /groups/{id}/students/assign — the one way students join a group (one
// or many per request). Swagger (JSON body) lists studentIds, paymentStartDate,
// joinedAt, date and status; only studentIds is treated as required. Dates are
// YYYY-MM-DD. Swagger doesn't say what `date` means, so it isn't sent.
export interface AssignStudentsRequest {
  id: string;
  studentIds: string[];
  status?: "PROBATION" | "ACTIVE";
  joinedAt?: string;
  paymentStartDate?: string;
}

// Swagger documents the response as a bare 201, so no membership ids are
// modeled: a caller that needs them (to set a custom price on the new
// membership, say) looks them up with GET /student-groups.
export interface AssignStudentsResponse {
  success: boolean;
  message?: string;
}

export interface RemoveStudentFromGroupRequest {
  id: string;
  studentId: string;
}

export interface RemoveStudentFromGroupResponse {
  success: boolean;
  message?: string;
}

// POST /groups/{id}/students/transfer — Swagger's body is {studentId, newGroupId,
// reason, paymentEndDate, paymentStartDate, keepCustomPrice}. The live backend
// rejects a request that omits reason with "reason should not be empty" + "reason
// must be a string" (both class-validator messages for a missing/undefined
// field), so it's required here, not optional.
//
// The two dates are optional; left out, the backend picks the day itself (today):
//   - paymentEndDate: the last day payment is calculated in the OLD group (the day
//     before the student moves, see transferEndDate). The UI sends it.
//   - paymentStartDate: the first day payment is calculated in the NEW group, which
//     would start billing there from the move. The UI does NOT send it: a moved
//     student joins the new group on a trial lesson (PROBATION, payment not
//     calculated) and billing starts when staff activate them, from the day they pick.
export interface TransferStudentRequest {
  id: string;
  studentId: string;
  newGroupId: string;
  reason: string;
  paymentStartDate?: string;
  paymentEndDate?: string;
  // Swagger also takes keepCustomPrice (carry the student's custom price to the
  // new group); not sent - the base price of the other group may differ.
  keepCustomPrice?: boolean;
}

export interface TransferStudentResponse {
  success: boolean;
  message?: string;
}

// Backend's exact envelope for /groups/{id}/history isn't documented beyond
// a 200 status, so this is our normalized shape (see normalizeHistory in
// groupsApi.tsx) rather than a literal mirror of the raw response.
export interface GroupHistoryChange {
  key: string;
  label: string;
  value: string;
  from: string | null;
}

export interface GroupHistoryEntry {
  id: string;
  type: string;
  // The backend's own (already localized) description, when it sends one
  // instead of a machine `type`; empty otherwise.
  title?: string;
  // Browser/device the change was made from (e.g. "Chrome").
  device?: string | null;
  studentId: string | null;
  studentName: string | null;
  studentPhone: string | null;
  groupId: string | null;
  groupName: string | null;
  groupCode: string | null;
  detail: string;
  transition: { from: string | null; to: string | null } | null;
  activatedFrom: string | null;
  changes: GroupHistoryChange[];
  createdAt: string;
  actor: string | null;
}

// Backend's exact envelope for /groups/{id}/comments isn't documented beyond
// a 200 status, so this is our normalized shape (see normalizeComments in
// groupsApi.tsx) rather than a literal mirror of the raw response.
export interface GroupComment {
  id: string;
  text: string;
  author: string | null;
  createdAt: string;
}

export interface AssignTeachersRequest {
  id: string;
  teacherIds: string[];
}

export interface AssignTeachersResponse {
  success: boolean;
  message?: string;
}

export interface RemoveTeacherFromGroupRequest {
  id: string;
  teacherId: string;
}

export interface RemoveTeacherFromGroupResponse {
  success: boolean;
  message?: string;
}

export interface UpdateGroupStatusRequest {
  id: string;
  status: string;
}

export interface UpdateGroupStatusResponse {
  success: boolean;
  message?: string;
  data?: Group;
}

export interface ToggleGroupStatusResponse {
  success: boolean;
  message?: string;
  data?: Group;
}

// ── /student-groups — each row is one student's membership in one group.
// Its own `id` is distinct from both studentId and groupId, and is what
// freeze/unfreeze/graduate-trial/update/status/delete below all key off —
// confirmed against Swagger, which documents this as a full CRUD resource
// (GET list, GET/{id}, GET/{id}/for-edit, POST, POST/{id}/freeze,
// POST/{id}/unfreeze, POST/{id}/graduate-trial, PATCH/{id},
// PATCH/{id}/status, DELETE/{id}). GET envelopes aren't documented beyond a
// 200 status, so responses are normalized defensively (same approach as
// GroupHistoryEntry/GroupComment above).
export type StudentGroupStatus = "PROBATION" | "ACTIVE" | "FROZEN" | "INACTIVE" | "DELETED";

export interface StudentGroupRecord {
  id: string;
  studentId: string;
  studentName: string;
  studentPhone: string;
  groupId: string;
  groupName: string;
  status: StudentGroupStatus | string;
  joinedAt: string | null;
  exitedAt: string | null;
  paymentStartDate: string | null;
  customPrice: number | null;
  discountReason: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  // GET /student-groups' Responses section isn't expanded in Swagger (same
  // situation as the rest of this file), so these are modeled defensively —
  // same approach archivesApi/types.d.ts takes for ArchiveRecord. A real row
  // (2026-12-14, an ACTIVE membership, so every value was null) carries
  // exitType, finalDebt, leaveReasonId, leaveNote and updatedById, and
  // GET /archives names the same pair leaveReasonId/leaveNote: those are read
  // first (reasonId, comment, processedById). reason/processedBy stay as
  // fallbacks for a response that sends a name directly. updatedById is the
  // LAST editor of the row, not necessarily who removed the student.
  reason: string | null;
  reasonId: string | null;
  comment: string | null;
  processedBy: string | null;
  processedById: string | null;
}

export interface StudentGroupsRequest {
  // "high": the request goes ahead of the other queued reads (see baseApi).
  priority?: "high";
  branchId?: string;
  groupId?: string;
  studentId?: string;
  status?: StudentGroupStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface StudentGroupsMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface StudentGroupsResult {
  rows: StudentGroupRecord[];
  meta: StudentGroupsMeta;
}

// POST /student-groups/{id}/freeze — {id} is the membership's own id
// (StudentGroupRecord.id), NOT the student id. Swagger: multipart/form-data,
// startDate required.
export interface FreezeStudentGroupRequest {
  id: string;
  startDate: string;
  endDate?: string;
  reason?: string;
  // The "Recalculate the balance" checkbox of the freeze dialog. Swagger names
  // the multipart field `recalculate` (boolean): "true - no debt is calculated
  // for the frozen days, false - debt is written for the frozen days too". It
  // was sent as `recalculateBalance` until 2026-12-15, a name the backend does
  // not read. Only `true` goes on the wire (multipart `false` is skipped, like
  // every boolean on these endpoints), so what the backend does when the field
  // is missing is its own default - not confirmed.
  recalculate?: boolean;
}

// POST /student-groups/{id}/unfreeze — same membership id as freeze.
// Swagger: multipart/form-data, `endDate` (YYYY-MM-DD, the date the freeze
// ends / the student is released) is the only body field. Callers that don't
// care about the date may still pass just the id string.
export interface UnfreezeStudentGroupRequest {
  id: string;
  endDate?: string;
}

export interface StudentGroupActionResponse {
  success?: boolean;
  message?: string;
  data?: unknown;
}

// What activateTrialStudentGroup resolves with: it only rejects when the
// ACTIVATION itself failed. The follow-up step that records the billing start
// date can fail on its own - the student is active by then - and is reported
// here, so the caller can tell "activated, but the date was not saved" apart from
// "could not activate". (Unfreezing has no such second step.)
export interface ActivateStudentGroupResult {
  dateError?: import("@reduxjs/toolkit/query").FetchBaseQueryError;
}

// PROBATION -> ACTIVE: POST /student-groups/{id}/graduate-trial, then PATCH
// /student-groups/{id} {paymentStartDate}. {id} is the membership's own id.
export interface ActivateTrialStudentGroupRequest {
  id: string;
  paymentStartDate: string;
}

// FROZEN -> ACTIVE: POST /student-groups/{id}/unfreeze {endDate} and nothing
// else (no paymentStartDate is sent). `endDate` is the day staff picked for the
// freeze to end; studentId + groupId locate the membership's running freeze
// (GET /student-freezes) so the unfreeze never ends before the freeze began, and
// `fallbackFreezeStart` (the join date) stands in when that lookup finds nothing.
export interface ActivateFrozenStudentGroupRequest {
  id: string;
  studentId: string;
  groupId: string;
  endDate: string;
  fallbackFreezeStart?: string;
}

// PATCH /student-groups/{id} — edits the membership's own fields (dates,
// custom price), distinct from PATCH /student-groups/{id}/status below.
export interface UpdateStudentGroupRequest {
  id: string;
  // Swagger body also takes `status` (PROBATION/ACTIVE/FROZEN/INACTIVE/
  // DELETED), so status and dates can be changed in one call.
  status?: StudentGroupStatus;
  joinedAt?: string;
  paymentStartDate?: string;
  exitedAt?: string;
  customPrice?: number;
  discountReason?: string;
}

// PATCH /student-groups/{id}/status — Swagger: status is required;
// studentDelete's own description reads "Talabani o'chirish (INACTIVE
// qilish)" — it's a separate flag from `status`, not an alias for it.
export interface UpdateStudentGroupStatusRequest {
  id: string;
  status: StudentGroupStatus;
  reason?: string;
  reasonId?: string;
  isAllGroup?: boolean;
  studentDelete?: boolean;
}

// GET /groups/select — simplified dropdown list, distinct from GET /groups
// (which returns the full Group shape with course/room/teachers/students).
export interface GroupSelectOption {
  id: string;
  name: string;
}

// GET /groups/excel query params — confirmed against Swagger: search, status,
// page, limit, branchId, courseId, teacherId, daysType, startDate, endDate.
// branchId is also sent centrally via the x-branch-id header (baseApi), but
// Swagger documents it as its own explicit query param on this endpoint too
// (same "UUID or 'all'" convention as teachersApi/groupsSelect), so it's
// included here and sent explicitly, not just relied on via the header.
export interface GroupsExcelQueryArgs {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
  branchId?: string;
  courseId?: string;
  teacherId?: string;
  daysType?: string;
  startDate?: string;
  endDate?: string;
  // Same tag filter GET /groups accepts, so the file matches the Tags filter.
  tagId?: string;
}

// GET /groups/by-course?courseId=... — Swagger: "Frontend query orqali
// courseId yuboradi va ushbu kursga tegishli barcha guruhlar ro'yxatini
// to'liq ma'lumotlari bilan qaytaradi." Only the fields the SingleCourse
// groups tab renders; teacher info is collected from whichever of
// teachers[]/teacher/teacherName the response carries (see
// normalizeCourseGroup in groupsApi).
export interface CourseGroup {
  id: string;
  name: string;
  status: string;
  courseId: string;
  daysType: string;
  days: GroupDay[];
  time: string | null;
  trainingStart: string | null;
  trainingEnd: string | null;
  teacherNames: string[];
}
