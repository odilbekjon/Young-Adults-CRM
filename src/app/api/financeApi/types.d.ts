export type PaymentProvider = "MANUAL" | "PAYME" | "CLICK" | "UZUM" | "STRIPE" | "PAYPAL";

// PATCH /finance/payments/{id} — confirmed live against the real backend
// (2026-09): a fake id returns {"error":["To'lov topilmadi"]} (404, a real
// "not found" business error, not a route-missing 404), proving this route
// exists even though it wasn't visible in the Swagger screenshots this app
// was otherwise built from. multipart/form-data, same fields as create,
// all optional (partial update).
export interface UpdatePaymentRequest extends Partial<CreatePaymentRequest> {
  id: string;
}

// POST /finance/payments — Swagger'da tasdiqlangan yagona endpoint (multipart/form-data).
export interface CreatePaymentRequest {
  amount: number;
  paymentMethodId: string;
  studentId: string;
  branchId: string;
  groupId?: string;
  date?: string;
  // "Qaysi oy uchun to'lov qilinmoqda (YYYY-MM-DD)" per Swagger — distinct
  // from `date` (when the payment was made). This is what backend's
  // GET /finance/payments/{id}/receipt paidMonths is computed from, so
  // omitting it (as this app previously did) leaves that receipt field
  // permanently empty/wrong for every new payment.
  forMonth?: string;
  notes?: string;
  receiptUrl?: File;
  provider?: PaymentProvider;
  transactionId?: string;
  metadata?: string;
}

// Backend javob shakli GET orqali tasdiqlanmagani uchun so'rov maydonlariga
// asoslangan taxminiy shakl — studentsApi/groupsApi'dagi *Response patterniga mos.
export interface Payment {
  id: string;
  amount: number;
  paymentMethodId: string;
  studentId: string;
  branchId: string;
  groupId: string | null;
  date: string | null;
  notes: string | null;
  receiptUrl: string | null;
  provider: PaymentProvider | null;
  transactionId: string | null;
  createdAt?: string;
}

export interface PaymentResponse {
  success: boolean;
  message?: string;
  data: Payment;
}

// GET /finance/chart — response shape fully confirmed via Swagger "Try it
// out" (see FinanceChartResponse below), no defensive guessing needed.
export interface FinanceChartQueryArgs {
  year: number;
  branchId?: string;
}

export interface FinanceChartMonth {
  month: string;
  monthNumber: number;
  totalPayments: number;
  totalExpenses: number;
  totalSalaries: number;
  totalWithdrawals: number;
  netProfit: number;
}

export interface FinanceChartResponse {
  success: boolean;
  data: FinanceChartMonth[];
}

// GET /finance/debtors
export interface DebtorsQueryArgs {
  page?: number;
  limit?: number;
  branchId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  categoryId?: string;
  paymentMethodId?: string;
}

// Backend's exact row envelope for /finance/debtors isn't documented beyond
// the endpoint description ("dynamically computes each student's balance
// across their groups' course prices and entered payments, returns those
// with a debt, sorted largest debt first"); normalizeDebtorRow in
// financeApi.tsx maps plausible field-name variants (flat or nested under
// student/group) into this shape rather than a literal mirror of the raw
// response.
export interface DebtorRow {
  id: string;
  studentId: string | null;
  name: string;
  phone: string;
  groupId: string | null;
  groupName: string;
  // Every group the debtor is in (the list above carries only the first id): what
  // the Debtors page's Group filter looks at.
  groups: DebtorGroupRef[];
  balance: number;
  status: string | null;
}

export interface DebtorGroupRef {
  id: string;
  name: string;
  status: string | null;
}

// Everything GET /finance/debtors can narrow by itself. The Debtors page's other
// filters (status, group, debt amount) are applied on this side to the complete list.
export type DebtorsRangeQueryArgs = Pick<DebtorsQueryArgs, "branchId" | "startDate" | "endDate" | "search">;

export interface DebtorsRangeResult {
  rows: DebtorRow[];
}

export interface DebtorsMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DebtorsResult {
  rows: DebtorRow[];
  meta: DebtorsMeta;
}

// PATCH /finance/debt/{studentId}/{groupId} — "Maxsus qarz yoki joriy guruh
// oylik to'lov miqdorini tahrirlaydi." The one Finance endpoint whose
// Swagger body is application/json (not multipart/form-data) — a plain
// {amount, reason, month} object, both path ids carried in the URL instead.
// `month` names the month of the charge being edited ("2026-09", the ledger's
// own label). Swagger types it only as "string"; without it the backend picks
// the month itself and the edit lands on the NEXT month's charge.
export interface UpdateDebtRequest {
  studentId: string;
  groupId: string;
  amount: number;
  reason?: string;
  month?: string;
}

export interface UpdateDebtResponse {
  success: boolean;
  message?: string;
  data?: unknown;
}

// GET /finance/payment-methods — response shape confirmed live (2026-09).
export interface PaymentMethod {
  id: string;
  name: string;
  code?: string | null;
  status?: string;
  isDefault?: boolean;
  branchId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface PaymentMethodsResponse {
  success: boolean;
  message?: string;
  data: PaymentMethod[];
}

// POST /finance/payment-methods (multipart/form-data) — only `name` is
// required per Swagger; branchId left empty makes the method global.
export interface CreatePaymentMethodRequest {
  name: string;
  code?: string;
  isDefault?: boolean;
  branchId?: string;
}

export interface CreatePaymentMethodResponse {
  success: boolean;
  message?: string;
  data: PaymentMethod;
}

// PATCH /finance/payment-methods/{id} (multipart/form-data) — all fields
// optional per Swagger; only the ones provided are updated.
export interface UpdatePaymentMethodRequest {
  id: string;
  name?: string;
  code?: string;
  status?: "ACTIVE" | "INACTIVE";
  isDefault?: boolean;
}

// Generic soft-delete response shared by every Finance DELETE endpoint
// (payment-methods, expense-categories, expenses, withdrawals) — none of
// them document a response body beyond a 200/success envelope.
export interface FinanceDeleteResponse {
  success: boolean;
  message?: string;
}

// GET /finance/expense-categories — response shape confirmed live (2026-09).
export interface ExpenseCategory {
  id: string;
  name: string;
  status?: string;
  branchId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface ExpenseCategoriesResponse {
  success: boolean;
  message?: string;
  data: ExpenseCategory[];
}

// POST /finance/expense-categories (multipart/form-data) — only `name` is
// required per Swagger; branchId left empty makes the category shared
// across every branch.
export interface CreateExpenseCategoryRequest {
  name: string;
  branchId?: string;
}

export interface CreateExpenseCategoryResponse {
  success: boolean;
  message?: string;
  data: ExpenseCategory;
}

// PATCH /finance/expense-categories/{id} (multipart/form-data) — both
// fields optional per Swagger; only the ones provided are updated.
export interface UpdateExpenseCategoryRequest {
  id: string;
  name?: string;
  status?: "ACTIVE" | "INACTIVE";
}

// POST /finance/expenses (multipart/form-data)
export interface CreateExpenseRequest {
  title: string;
  amount: number;
  categoryId: string;
  paymentMethodId: string;
  branchId: string;
  date?: string;
  notes?: string;
  receiptUrl?: File;
}

export interface CreateExpenseResponse {
  success: boolean;
  message?: string;
  data: unknown;
}

// Shared query args + meta for the paginated finance list endpoints
// (expenses, payments registry, withdrawals) — same shape as DebtorsQueryArgs.
export interface FinanceListQueryArgs {
  page?: number;
  limit?: number;
  branchId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  categoryId?: string;
  paymentMethodId?: string;
  // Swagger (GET /finance/payments, GET /finance/debtors): "Chiqib ketgan (faol bo'lmagan)
  // talabalarni ham qo'shish" - include the students who left too. Without it the list is
  // read to be the active students' rows only.
  includeInactive?: boolean;
}

export interface FinanceListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// GET /finance/expenses — row shape isn't confirmed beyond the endpoint
// description, so it's read from a few plausible field-name variants
// (same defensive approach as DebtorRow).
export interface ExpenseRow {
  id: string;
  amount: number;
  categoryId: string | null;
  categoryName: string;
  paymentMethodId: string | null;
  paymentMethodName: string;
  branchId: string | null;
  date: string | null;
  description: string;
  createdBy: string | null;
  createdAt?: string;
}

export interface ExpensesResult {
  rows: ExpenseRow[];
  meta: FinanceListMeta;
}

// GET /finance/payments — the full payments registry (list), distinct from
// the single POST /finance/payments mutation above. Row shape confirmed
// live (2026-09): nested student/group/branch/paymentMethod/createdBy
// objects, plus provider/transactionId/receiptUrl alongside status.
export interface PaymentRow {
  id: string;
  amount: number;
  studentId: string | null;
  studentName: string;
  studentPhone: string;
  groupId: string | null;
  groupName: string;
  paymentMethodId: string | null;
  paymentMethodName: string;
  branchId: string | null;
  branchName: string | null;
  date: string | null;
  notes: string;
  provider: PaymentProvider | null;
  transactionId: string | null;
  receiptUrl: string | null;
  // The display name of whoever recorded the payment (never an id) and, when
  // the backend sends it, that person's id.
  createdBy: string | null;
  createdById?: string | null;
  createdAt?: string;
  status: string | null;
  // Course and teachers of the payment's group, only when the payment row itself
  // carries them (the All payments page otherwise looks them up by `groupId`).
  courseId?: string | null;
  courseName?: string;
  teachers?: PaymentPerson[];
}

// A person embedded in a payment row (a teacher of its group). `id` is empty
// when the backend names the person without an id.
export interface PaymentPerson {
  id: string;
  name: string;
}

export interface PaymentsListResult {
  rows: PaymentRow[];
  meta: FinanceListMeta;
}

// Filters of one paymentsRange request: the period (and what the backend can
// narrow it by) without paging — the endpoint walks every page itself.
export type PaymentsRangeQueryArgs = Omit<FinanceListQueryArgs, "page" | "limit" | "categoryId">;

// Every payment of the period, all pages merged (refunded/cancelled ones
// included, flagged by their own `status`).
export interface PaymentsRangeResult {
  rows: PaymentRow[];
}

// GET /finance/payments/{id} — plain detail row. Not yet confirmed live
// against a real response (only the list and the /receipt variant below
// have been); kept as a defensive superset of PaymentRow until confirmed.
export interface PaymentDetail extends PaymentRow {
  checkNumber: string | null;
  teacherName: string | null;
  coursePrice: number | null;
  balance: number | null;
}

// GET /finance/payments/{id}/receipt — the dedicated print endpoint,
// confirmed live (2026-09): a much smaller, print-oriented shape than
// PaymentDetail — no status/teacher/course-price/balance, but a
// receiptNumber, the payment method as a plain name string, a `cashier`
// (creator id only, no name), and a `paidMonths` list.
export interface PaymentReceiptStudent {
  id: string;
  name: string;
  phone: string;
}

export interface PaymentReceiptGroup {
  id: string;
  name: string;
}

export interface PaymentReceiptBranch {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
}

export interface PaymentReceipt {
  receiptNumber: string | null;
  date: string | null;
  // Optional print fields — null whenever the backend response omits them
  // (see normalizePaymentReceipt); the receipt modal then falls back to the
  // caller-provided payments-list row or hides the line.
  createdAt: string | null;
  creatorName: string | null;
  teacherName: string | null;
  coursePrice: number | null;
  amount: number;
  paymentMethod: string;
  student: PaymentReceiptStudent;
  group: PaymentReceiptGroup | null;
  branch: PaymentReceiptBranch | null;
  notes: string | null;
  paidMonths: string[];
}

// GET /finance/stats — response shape confirmed live (2026-09).
export interface FinanceStats {
  totalIncomeThisMonth: number;
  totalExpensesThisMonth: number;
  totalSalariesThisMonth: number;
  totalWithdrawalsThisMonth: number;
  netProfitThisMonth: number;
}

// Money that LEFT the cashbox in a period, per payment method: every expense plus
// every withdrawal (GET /finance/expenses and GET /finance/withdrawals, all pages).
// `id` is null when the row names no method id (it is then told apart by `name`).
// The All payments page sets it against the payments of each method to break the
// net profit down by method.
export type FinanceOutflowsQueryArgs = Pick<FinanceListQueryArgs, "branchId" | "startDate" | "endDate">;

export interface FinanceOutflow {
  id: string | null;
  name: string;
  amount: number;
}

export interface FinanceOutflowsResult {
  rows: FinanceOutflow[];
}

// POST /finance/withdrawals — cashbox withdrawal / dividend payout
export interface CreateWithdrawalRequest {
  recipientName: string;
  amount: number;
  paymentMethodId: string;
  branchId: string;
  date?: string;
  reason?: string;
}

export interface CreateWithdrawalResponse {
  success: boolean;
  message?: string;
  data: unknown;
}

// GET /finance/withdrawals — row shape confirmed live (2026-09): the field
// guessed as `comment`/`notes`/`description` is actually `reason`, and a
// `recipientName` (who the cash was paid out to) exists but wasn't
// captured at all before.
export interface WithdrawalRow {
  id: string;
  amount: number;
  recipientName: string;
  reason: string;
  paymentMethodId: string | null;
  paymentMethodName: string;
  branchId: string | null;
  branchName: string | null;
  date: string | null;
  createdBy: string | null;
  createdAt?: string;
}

export interface WithdrawalsResult {
  rows: WithdrawalRow[];
  meta: FinanceListMeta;
}

// GET /finance/debtors/total and GET /finance/expenses/total — both take the
// same filter set as their respective list endpoints (see DebtorsQueryArgs /
// FinanceListQueryArgs) and return a single aggregate sum. Backend's exact
// envelope isn't documented beyond a 200, so the field is read defensively
// (same approach as FinanceStats).
export interface FinanceTotalResult {
  total: number;
}

// GET /finance/debtors/{studentId}/receipt — response shape confirmed live
// (2026-09): nested student/branch objects, a `groups` array (each group the
// student is enrolled in, with its price) rather than a single group name,
// and a full charged/paid/debt breakdown rather than just a balance.
export interface DebtorReceiptStudent {
  id: string;
  name: string;
  phone: string;
}

export interface DebtorReceiptBranch {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
}

export interface DebtorReceiptGroup {
  name: string;
  price: number;
}

export interface DebtorReceipt {
  student: DebtorReceiptStudent;
  branch: DebtorReceiptBranch | null;
  date: string | null;
  totalPaid: number;
  totalCharged: number;
  debtAmount: number;
  balance: number;
  groups: DebtorReceiptGroup[];
}
