import type { PaymentRow } from "../financeApi/types";

export interface StudentGroupRef {
  id: string;
  name: string;
}

export interface StudentTeacherRef {
  id: string;
  name: string;
}

export interface StudentBranchRef {
  id: string;
  name: string;
}

// Backend contract ma'lum bo'lgan maydonlar (CreateStudentRequest bilan bir xil
// nomlash) — GET javoblarida bu qo'shimcha maydonlar bo'lishi mumkin, lekin
// tasdiqlanmagan, shu sabab hammasi optional/nullable. UI shu maydonlar mavjud
// bo'lgandagina ko'rsatadi (teachersApi'dagi Teacher.gender/birthdate bilan
// bir xil yondashuv).
export interface StudentExtraFields {
  gender?: StudentGender | null;
  birthdate?: string | null;
  email?: string | null;
  parentName?: string | null;
  parentPhone?: string | null;
  schoolName?: string | null;
  location?: string | null;
  passport?: string | null;
  telegram?: string | null;
  instagram?: string | null;
  createdAt?: string | null;
  // The student's general note (POST /students `description`); read next to
  // the older `comment`/`comments` fields, whichever the backend returns.
  description?: string | null;
  // Tags attached to the student (PATCH/POST accept `tagIds`). The GET shape
  // isn't documented, so both a `tags` object list and a flat `tagIds` list
  // are tolerated when prefilling the edit forms.
  tags?: { id: string; name: string }[] | null;
  tagIds?: string[] | null;
}

export interface Student extends StudentExtraFields {
  id: string;
  photo: string | null;
  name: string;
  phone: string;
  balance: number;
  trainingDates: string | null;
  comments: string | null;
  groups: StudentGroupRef[];
  teachers: StudentTeacherRef[];
}

// GET /students/{id} javobi ro'yxatdagidan farq qiladi: groups/teachers o'rniga
// status, groupsStart va branch qaytadi.
export interface StudentDetail extends StudentExtraFields {
  id: string;
  photo?: string | null;
  name: string;
  phone: string;
  balance: number;
  status: string;
  groupsStart: string | null;
  branch: StudentBranchRef[];
  comment: string | null;
}

// `branchId` is sent centrally via the x-branch-id header (baseApi), but
// several other list endpoints in this backend (teachers, student-groups)
// document an *additional*, explicit branchId query param alongside that
// header — teachersApi already sends both. This field lets callers do the
// same for /students once a caller supplies it (see studentsApi.tsx).
//
// `status` (Swagger: "Status bo'yicha filter (ACTIVE/INACTIVE)") is confirmed
// on GET /students itself, distinct from studentsExcel's own StudentExcelStatus
// below — without it the endpoint only returns ACTIVE students, so an
// archived (INACTIVE, via toggleStudentStatus) student silently disappears
// from every list request unless this is explicitly set to "INACTIVE".
//
// Every other field is a server-side filter of the Students page (Swagger):
// courseId / teacherId, startDate / endDate (created from / to, YYYY-MM-DD),
// financeStatus and groupsCount (exact number of groups, 0 = none).
export interface studentsRequest {
  page?: number;
  limit?: number;
  search?: string;
  branchId?: string;
  status?: StudentExcelStatus;
  tagId?: string;
  courseId?: string;
  teacherId?: string;
  startDate?: string;
  endDate?: string;
  financeStatus?: StudentFinanceStatus;
  groupsCount?: number;
}

export type StudentFinanceStatus = "DEBTOR" | "DEBT_FREE" | "DISCOUNTED" | "POSITIVE_BALANCE" | "PAID_THIS_MONTH";

// GET /students/excel query params — confirmed against Swagger: search,
// status (ACTIVE/INACTIVE), page, limit, branchId; the remaining filters are
// the same ones GET /students takes, forwarded so the file matches what the
// page shows.
export type StudentExcelStatus = "ACTIVE" | "INACTIVE";

export type StudentsExcelQueryArgs = studentsRequest;

// Backend `data` ni to'g'ridan-to'g'ri massiv qilib qaytaradi (RoomsResponse/CoursesResponse
// bilan bir xil shakl); sahifalash meta'si hozircha kelmayapti, shu sabab optional.
export interface studentsResponse {
  success: boolean;
  message: string;
  data: Student[];
  meta?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface studentForEditResponse {
  success: boolean;
  data: StudentForEdit;
}

export interface studentByIdResponse {
  success: boolean;
  message: string;
  data: StudentDetail;
}

export type StudentGender = "MALE" | "FEMALE";

// GET /students/{id}/for-edit — "Talabani tahrirlash formasi uchun olish": a
// user-shaped payload ({id, name, phone, email, photo, gender, birthdate, ...,
// studentProfile: {parentName, parentPhone, schoolName, location, passport,
// telegram, instagram, ...}}) plus the student's branch ids. Normalized flat
// (see normalizeStudentForEdit in studentsApi.tsx); it carries no balance, so
// GET /students/{id} still supplies that.
export interface StudentForEdit extends StudentExtraFields {
  id: string;
  name: string;
  phone: string;
  photo: string | null;
  branchIds: string[];
}

export interface CreateStudentRequest {
  name: string;
  password?: string;
  photo?: string;
  gender?: StudentGender;
  birthdate?: string;
  email?: string;
  phone?: string;
  parentName?: string;
  parentPhone?: string;
  schoolName?: string;
  location?: string;
  passport?: string;
  telegram?: string;
  instagram?: string;
  branchIds?: string[];
  tagIds?: string[];
  // POST /students `description` (Swagger): the student's general note.
  description?: string;
}

export interface UpdateStudentRequest extends Partial<Omit<CreateStudentRequest, "name" | "password">> {
  id: string;
  name?: string;
  password?: string;
}

export interface StudentResponse {
  success: boolean;
  message: string;
  data: StudentDetail;
}

export interface DeleteStudentResponse {
  success: boolean;
  message: string;
}

// PATCH /students/{id}/toggle-status — Swagger: "Talaba holatini (status)
// ACTIVE va INACTIVE oralig'ida tezkor o'zgartirish", no request body (just
// the {id} path param). This is the dedicated "archive" action: it flips
// status to INACTIVE (or back to ACTIVE if already archived) WITHOUT
// removing the student, distinct from DELETE /students/{id} below which
// permanently deletes the record.
export interface ToggleStudentStatusResponse {
  success?: boolean;
  message?: string;
  data?: StudentDetail;
}

// POST /students/{id}/transfer-branch — Swagger: application/json body
// {newBranchId, reason, paymentEndDate} (the request body is marked
// required; paymentEndDate = the last day of the student's payment accounting
// in the old branch, YYYY-MM-DD). Unlike sending branchIds through updateStudent
// (which overwrites the branch list), this dedicated endpoint properly
// transfers the student: it ends their group memberships in the old branch
// and moves them to the new one while keeping their balance intact.
export interface TransferStudentBranchRequest {
  id: string;
  newBranchId: string;
  reason?: string;
  // Optional — the backend defaults to today when omitted.
  paymentEndDate?: string;
}

export interface TransferStudentBranchResponse {
  success?: boolean;
  message?: string;
  data?: unknown;
}

// GET /students/{id}/groups — "Talabaning hozirda o'qiyotgan, muzlatilgan va
// faol barcha guruhlar ro'yxati" (every group membership the student has,
// regardless of status). Response envelope/fields confirmed directly against
// the live API (Swagger documents only a bare 200, no schema): {success,
// data: [{id, name, courseName, status, paymentStartDate, joinedAt, exitedAt,
// customPrice, trainingStart, trainingEnd, teachers: [{id, name}]}]}. `id`
// here is the student-group membership id (same resource PATCH
// /student-groups/{id} etc. key off), not the group's own id.
export interface StudentGroupMembershipTeacher {
  id: string;
  name: string;
}

export interface StudentGroupMembership {
  id: string;
  name: string;
  courseName: string | null;
  status: string;
  paymentStartDate: string | null;
  joinedAt: string | null;
  exitedAt: string | null;
  customPrice: number | null;
  trainingStart: string | null;
  trainingEnd: string | null;
  teachers: StudentGroupMembershipTeacher[];
  // What the student still owes for THIS group (UZS, positive = owes), read from
  // `debt` / `debtAmount` / `groupDebt` of the row. null/absent = the backend does
  // not send it (yet) - the payment form then shows no figure.
  debt?: number | null;
}

export interface StudentGroupMembershipsResponse {
  success: boolean;
  data: StudentGroupMembership[];
}

// POST /students/{id}/status — Swagger: "Talaba profil holatini ACTIVE,
// INACTIVE, FROZEN, DEBTOR holatlariga o'tkazadi va sababini tarixga
// yozadi" (changes the student's account-wide status and records the
// reason to their history), application/json body. Distinct from
// toggleStudentStatus (PATCH .../toggle-status, a blind ACTIVE<->INACTIVE
// flip with no reason) — this is the endpoint to use whenever a reason
// needs to be attached (e.g. archiving from SingleGroup's remove dialog).
export type StudentStatusValue = "ACTIVE" | "INACTIVE" | "FROZEN" | "DEBTOR";

export interface UpdateStudentStatusRequest {
  id: string;
  status: StudentStatusValue;
  reason?: string;
  reasonId?: string;
  paymentEndDate?: string;
}

export interface UpdateStudentStatusResponse {
  success?: boolean;
  message?: string;
  data?: StudentDetail;
}

// GET /students/{id}/comments — "Admin va ustozlar tomonidan talaba haqida
// qoldirilgan ichki eslatmalar va izohlar" (internal notes/remarks left
// about the student).
export interface StudentComment {
  id: string;
  text: string;
  author: string | null;
  createdAt: string;
}

// POST /students/{id}/comments — Swagger: application/json {comment}, unlike
// most other POSTs in this app which use multipart/form-data (see
// AddNoteModal, which this now backs).
export interface CreateStudentCommentRequest {
  id: string;
  comment: string;
}

export interface CreateStudentCommentResponse {
  success?: boolean;
  message?: string;
  data?: StudentComment;
}

// GET /students/{id}/history — "Talaba bo'yicha sodir bo'lgan barcha
// voqealar xronologiyasi (status o'zgarishi, guruhga qo'shilish va h.k)".
// Envelope/fields aren't documented beyond a bare 200, so normalized
// defensively the same way groupsApi's normalizeHistory is.
// Same normalized shape as a group's history row (see groupsApi's
// normalizeHistory) — status moves, reasons, group names, field changes — so
// the student timeline can show everything the backend records. Rows also
// carry the raw `type` ("ACTION") and `category` ("SYSTEM") classifiers, and
// `title` is the backend's own sentence (`action`), empty when the row has none.
export type StudentHistoryEntry = import("../groupsApi/types").GroupHistoryEntry & {
  title: string;
  kind: string;
  category: string;
};

// GET /students/{id}/sms-history — "Bitta talabaga yuborilgan barcha SMS
// xabarlar tarixini olish". Envelope/fields aren't documented beyond a bare
// 200, so normalized defensively.
export interface StudentSmsEntry {
  id: string;
  text: string;
  status: string | null;
  createdAt: string;
}

export interface StudentSmsHistoryRequest {
  id: string;
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
  branchId?: string;
}

// GET /students/{id}/payments — "Talabaning to'lovlar tarixi va moliyaviy
// balansi": the student's own payment registry plus their totals
// (totalPaid/totalCharged/balance/totalDebt). Distinct from GET
// /finance/payments (the whole branch's registry, previously the only way
// this app could list a single student's payments — by name-searching that
// list client-side, which risked mixing up same-named students).
export interface StudentPaymentsRequest {
  id: string;
  page?: number;
  limit?: number;
  groupId?: string;
  paymentMethodId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
}

export interface StudentPaymentsSummary {
  totalPaid: number;
  totalCharged: number;
  balance: number;
  totalDebt: number;
}

export interface StudentPaymentsResult {
  rows: PaymentRow[];
  summary: StudentPaymentsSummary;
  meta: { total: number; page: number; limit: number; totalPages: number };
}

// GET /students/{id}/finance-history — confirmed live against the real
// backend (2026-09), and a completely different shape than previously
// assumed here: each month carries its own `debts` (system-generated
// monthly group charges) and `payments` (real payments) arrays, not a
// single flat charged/paid/balance row. This is the real source for a
// combined "system vs payment" transaction ledger (AUTH_ROLE_DOCS-style
// reference design), not just a monthly summary.
export interface StudentFinanceHistoryDebtEntry {
  type: "DEBT";
  amount: number;
  groupId: string | null;
  groupName: string | null;
  branchId: string | null;
  branchName: string | null;
  description: string | null;
  date: string;
  author: string | null;
}

export interface StudentFinanceHistoryPaymentEntry {
  type: "PAYMENT";
  amount: number;
  date: string;
  method: string | null;
  branchId: string | null;
  branchName: string | null;
  author: string | null;
  receiptUrl: string | null;
  notes: string | null;
}

export interface StudentFinanceHistoryEntry {
  month: string;
  debts: StudentFinanceHistoryDebtEntry[];
  payments: StudentFinanceHistoryPaymentEntry[];
  totalDebt: number;
  totalPaid: number;
  monthBalance: number;
  runningBalance: number;
}

// A debt (system charge) and a payment, flattened into one chronological
// row shape for the combined transactions table — built client-side from
// StudentFinanceHistoryEntry.debts/payments (see normalizeFinanceTransactions
// in studentsApi.tsx). Payment rows carry a real `paymentId` (from GET
// /students/{id}/payments, matched by amount+date) so Print/Edit/Remove can
// target the real payment record; debt rows have no backing record to edit.
export interface StudentFinanceTransaction {
  key: string;
  type: "DEBT" | "PAYMENT";
  date: string;
  amount: number;
  groupName: string | null;
  methodOrDescription: string | null;
  notes: string | null;
  author: string | null;
  // Only set for a PAYMENT row matched against the real payments list —
  // that's the one place with a precise entry timestamp (finance-history's
  // own payment entries only carry a `date`, no time-of-entry), the actual
  // paymentMethodId (vs. just the method's display name), and the
  // studentId/studentName EditPaymentTarget needs to open the edit form.
  createdAt: string | null;
  paymentId: string | null;
  paymentMethodId: string | null;
  studentId: string | null;
  studentName: string | null;
  // From the matched payment row's own `status` (e.g. REFUNDED once
  // deletePayment has run) — null for a DEBT row or an unmatched/normal
  // PAYMENT row. Lets the table refuse to offer a "paid" receipt for a
  // payment that's no longer actually paid.
  paymentStatus: string | null;
}

// GET /students/{id}/attendance-report — Swagger: "Talabaning markaziy davomat
// hisoboti — barcha guruhlar bo'yicha qatnashgan, sababli va sababsiz
// qoldirgan darslari statistikasi". The response body isn't documented, so
// studentsApi's normalizeStudentAttendanceReport maps plausible field-name
// variants into this shape (counts default to 0).
export interface StudentAttendanceReportGroup {
  groupId: string | null;
  groupName: string;
  attended: number;
  excused: number;
  absent: number;
}

export interface StudentAttendanceReport {
  attended: number;
  excused: number;
  absent: number;
  total: number;
  byGroup: StudentAttendanceReportGroup[];
}

// POST /students/{id}/write-off — PROPOSED contract, not yet confirmed
// against the live backend (no student-level write-off route is documented
// in Swagger; the backend developer needs to add it). "Write-off" cancels
// part of the student's debt WITHOUT any cash movement: the balance goes up
// by `amount`, `reason` is mandatory and is recorded in the audit log.
// application/json body. `groupId` ties the write-off to one of the
// student's groups (omitted = the student's overall balance).
export interface WriteOffStudentRequest {
  id: string;
  amount: number;
  reason: string;
  groupId?: string;
  date?: string;
}

export interface WriteOffStudentResponse {
  success: boolean;
  message?: string;
  data?: unknown;
}
