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

// `branchId` is sent via the x-branch-id header (baseApi); this field lets a caller also send the
// explicit branchId query param that other list endpoints (teachers, student-groups) document.
//
// `status` (Swagger: ACTIVE/INACTIVE) is confirmed on GET /students: without it only ACTIVE
// students are returned, so an archived (INACTIVE) student disappears from every list unless
// "INACTIVE" is set explicitly.
//
// Every other field is a server-side filter of the Students page: courseId / teacherId, startDate /
// endDate (created from / to, YYYY-MM-DD), financeStatus and groupsCount (exact number of groups, 0
// = none).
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

// GET /students/{id}/for-edit ("Talabani tahrirlash formasi uchun olish"): a user-shaped payload
// ({id, name, phone, email, photo, gender, birthdate, ..., studentProfile: {parentName,
// parentPhone, schoolName, location, passport, telegram, instagram, ...}}) plus the student's
// branch ids, normalized flat (see normalizeStudentForEdit). It carries no balance; GET
// /students/{id} supplies that.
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

// PATCH /students/{id}/toggle-status: no request body; flips status between ACTIVE and INACTIVE
// WITHOUT removing the student (DELETE /students/{id} below deletes the record).
export interface ToggleStudentStatusResponse {
  success?: boolean;
  message?: string;
  data?: StudentDetail;
}

// POST /students/{id}/transfer-branch: application/json body {newBranchId, reason, paymentEndDate}
// (required; paymentEndDate = the last day of payment accounting in the old branch, YYYY-MM-DD).
// Unlike sending branchIds through updateStudent (which overwrites the list), this ends the
// student's group memberships in the old branch and moves them to the new one, keeping their
// balance.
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

// GET /students/{id}/groups: every group membership the student has, regardless of status. Response
// (Swagger shows only a bare 200): {success, data: [{id, name, courseName, status,
// paymentStartDate, joinedAt, exitedAt, customPrice, trainingStart, trainingEnd, teachers: [{id,
// name}]}]}. `id` is the GROUP's own id, not a membership-row id (see StudentProfile).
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

// POST /students/{id}/status ("Talaba profil holatini ACTIVE, INACTIVE, FROZEN, DEBTOR holatlariga
// o'tkazadi va sababini tarixga yozadi"), application/json: changes the account-wide status and
// records the reason in the history. Unlike toggleStudentStatus (a blind ACTIVE<->INACTIVE flip
// with no reason), use it whenever a reason must be attached (e.g. archiving from SingleGroup's
// remove dialog).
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

// GET /students/{id}/history ("Talaba bo'yicha sodir bo'lgan barcha voqealar xronologiyasi"): the
// envelope is not documented beyond a bare 200, so it is normalized defensively like groupsApi's
// normalizeHistory. Same shape as a group's history row: status moves, reasons, group names, field
// changes. Rows also carry the raw `type` ("ACTION") and `category` ("SYSTEM") classifiers, and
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

// GET /students/{id}/payments ("Talabaning to'lovlar tarixi va moliyaviy balansi"): the student's
// own payment registry plus totals (totalPaid/totalCharged/balance/totalDebt), distinct from GET
// /finance/payments (the whole branch's registry).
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

// GET /students/{id}/finance-history: each month carries its own `debts` (system-generated monthly
// group charges) and `payments` (real payments) arrays. It is the source of the combined "system vs
// payment" transaction ledger.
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

// A debt (system charge) and a payment, flattened into one chronological row shape for the combined
// transactions table, built from StudentFinanceHistoryEntry.debts/payments (see
// normalizeFinanceTransactions). Payment rows carry a real `paymentId` (from GET
// /students/{id}/payments, matched by amount+date) so Print/Edit/Remove can target the payment
// record; debt rows have no record to edit.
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
  // The matched payment row's own `status` (e.g. REFUNDED once deletePayment has run); null for a
  // DEBT row or an unmatched/normal PAYMENT row. Lets the table refuse a "paid" receipt for a
  // payment that is no longer paid.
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

// POST /students/{id}/write-off: PROPOSED contract, not in Swagger (the backend developer needs to
// add it). "Write-off" cancels part of the student's debt WITHOUT any cash movement: the balance
// goes up by `amount`, `reason` is mandatory and goes to the audit log. application/json body;
// `groupId` ties it to one of the student's groups (omitted = the overall balance).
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
