import type { FetchBaseQueryError } from "@reduxjs/toolkit/query/react";
import { baseApi } from "../baseApi";
import { PATHS } from "./paths";
import { decimalToNumber } from "../../../utils/decimal";
import { runLimitedSettled } from "../../../utils/runLimited";
import {
    CreatePaymentRequest,
    UpdatePaymentRequest,
    PaymentResponse,
    FinanceChartQueryArgs,
    FinanceChartMonth,
    FinanceChartResponse,
    DebtorsQueryArgs,
    DebtorRow,
    DebtorsResult,
    DebtorsRangeQueryArgs,
    DebtorsRangeResult,
    PaymentMethod,
    PaymentMethodsResponse,
    ExpenseCategory,
    ExpenseCategoriesResponse,
    UpdateDebtRequest,
    UpdateDebtResponse,
    FinanceListQueryArgs,
    FinanceListMeta,
    ExpenseRow,
    ExpensesResult,
    PaymentRow,
    PaymentPerson,
    PaymentsListResult,
    PaymentsRangeQueryArgs,
    PaymentsRangeResult,
    PaymentDetail,
    PaymentReceipt,
    FinanceStats,
    FinanceOutflow,
    FinanceOutflowsQueryArgs,
    FinanceOutflowsResult,
    WithdrawalRow,
    WithdrawalsResult,
    CreateExpenseCategoryRequest,
    CreateExpenseCategoryResponse,
    CreateExpenseRequest,
    CreateExpenseResponse,
    CreatePaymentMethodRequest,
    CreatePaymentMethodResponse,
    UpdatePaymentMethodRequest,
    CreateWithdrawalRequest,
    CreateWithdrawalResponse,
    FinanceTotalResult,
    DebtorReceipt,
    UpdateExpenseCategoryRequest,
    FinanceDeleteResponse,
} from "./types";

// Payment statuses confirmed to exist by DELETE /finance/payments/{id}'s own
// doc comment (soft-delete sets REFUNDED) — the other values are the plain-
// English/likely equivalents a payment could carry once it's no longer a
// valid completed transaction. Anything else (including no status at all,
// the overwhelmingly common case on this backend) is treated as a normal
// completed payment rather than guessed at.
const NON_COMPLETED_PAYMENT_STATUSES = new Set(["REFUNDED", "CANCELLED", "CANCELED", "FAILED", "VOID", "DECLINED", "PENDING"]);

// Whether a payment's own `status` still represents money actually received
// — used to stop a refunded/cancelled/pending payment from ever being
// offered as a printable "paid" receipt (StudentProfile's TransactionsTable/
// PaymentReceiptModal).
export const isCompletedPaymentStatus = (status: string | null | undefined): boolean =>
    !status || !NON_COMPLETED_PAYMENT_STATUSES.has(status.toUpperCase());

// paymentsRange asks for big pages first: a month of payments is usually one
// request. A backend that caps the page size and answers 400/422 to the big
// ask is asked again with the smaller one; a cap it applies silently shows up
// in meta.totalPages, which drives the paging below either way.
const PAYMENTS_RANGE_PAGE_SIZES = [1000, 100];
// More payments than this in one period (a multi-year range) are not pulled
// into the browser: the page asks for a narrower range instead.
const PAYMENTS_RANGE_MAX_ROWS = 20000;
const PAYMENTS_RANGE_MAX_PARALLEL = 3;
const TOO_MANY_PAYMENTS = "TOO_MANY_PAYMENTS";
const INCOMPLETE_PAYMENTS = "INCOMPLETE_PAYMENTS";

const isPageSizeRejection = (error: FetchBaseQueryError | undefined): boolean =>
    error?.status === 400 || error?.status === 422;

// A 400/422 whose message names the query parameter: the backend does not take it.
const refusesParam = (error: FetchBaseQueryError | undefined, param: string): boolean =>
    isPageSizeRejection(error) && JSON.stringify((error as { data?: unknown })?.data ?? "").includes(param);

// How many payments the period holds when paymentsRange refused to load them
// all (see PAYMENTS_RANGE_MAX_ROWS); null for any other outcome.
export const getTooManyPaymentsTotal = (error: unknown): number | null => {
    const e = error as { status?: unknown; error?: unknown; data?: { total?: unknown } } | undefined;
    if (e?.status !== "CUSTOM_ERROR" || e.error !== TOO_MANY_PAYMENTS) return null;
    return Number(e.data?.total) || 0;
};

const appendPaymentFormData = (formData: FormData, data: Partial<CreatePaymentRequest>) => {
    const { receiptUrl, ...rest } = data;
    (Object.keys(rest) as (keyof typeof rest)[]).forEach((key) => {
        const value = rest[key];
        // Empty values are never sent: on a multipart body they'd arrive as
        // a literal empty string and either fail the backend's validators
        // (dates, ids) or silently blank a field on the
        // PATCH /finance/payments/{id} partial update.
        if (value === undefined || value === null || value === "") return;
        formData.append(key, String(value));
    });
    if (receiptUrl) formData.append("receiptUrl", receiptUrl);
};

// `isDefault` is never sent — confirmed live that this backend's validator
// on both create and update rejects it outright ("isDefault must be a
// boolean value") for ANY value, true or false, because multipart/form-data
// can only carry it as a string. Omitting it entirely is the only request
// that succeeds, and the backend then defaults it to false, so the "Set as
// default" checkbox can't actually persist true until the backend accepts a
// string/boolean-coerced value here.
const appendPaymentMethodFormData = (formData: FormData, data: CreatePaymentMethodRequest) => {
    formData.append("name", data.name);
    if (data.code !== undefined && data.code !== null) formData.append("code", data.code);
    if (data.branchId) formData.append("branchId", data.branchId);
};

const appendUpdatePaymentMethodFormData = (data: Omit<UpdatePaymentMethodRequest, "id">) => {
    const formData = new FormData();
    if (data.name !== undefined) formData.append("name", data.name);
    if (data.code !== undefined) formData.append("code", data.code);
    if (data.status !== undefined) formData.append("status", data.status);
    return formData;
};

const appendExpenseCategoryFormData = (data: { name?: string; branchId?: string }) => {
    const formData = new FormData();
    if (data.name !== undefined) formData.append("name", data.name);
    if (data.branchId) formData.append("branchId", data.branchId);
    return formData;
};

const appendUpdateExpenseCategoryFormData = (data: Omit<UpdateExpenseCategoryRequest, "id">) => {
    const formData = new FormData();
    if (data.name !== undefined) formData.append("name", data.name);
    if (data.status !== undefined) formData.append("status", data.status);
    return formData;
};

const appendWithdrawalFormData = (data: CreateWithdrawalRequest) => {
    const formData = new FormData();
    formData.append("recipientName", data.recipientName);
    formData.append("amount", String(data.amount));
    formData.append("paymentMethodId", data.paymentMethodId);
    formData.append("branchId", data.branchId);
    if (data.date) formData.append("date", data.date);
    if (data.reason) formData.append("reason", data.reason);
    return formData;
};

const appendExpenseFormData = (formData: FormData, data: Partial<CreateExpenseRequest>) => {
    const { receiptUrl, ...rest } = data;
    (Object.keys(rest) as (keyof typeof rest)[]).forEach((key) => {
        const value = rest[key];
        if (value !== undefined && value !== null) formData.append(key, String(value));
    });
    if (receiptUrl) formData.append("receiptUrl", receiptUrl);
};

const asString = (raw: unknown): string =>
    raw === undefined || raw === null ? "" : String(raw);

const asId = (raw: unknown): string => {
    if (raw && typeof raw === "object") {
        return String((raw as Record<string, unknown>).id ?? "");
    }
    return raw === undefined || raw === null ? "" : String(raw);
};

// Confirmed live (2026-09): money fields on this backend (payment.amount,
// course.price, ...) aren't always plain numbers — some come back as a
// serialized decimal object ({s: sign, e: exponent, d: [digits]}, matching
// decimal.js's internal shape), which `Number(...)` on its own turns into
// NaN and silently coerces to 0. GroupCourse.price already established
// `.d[0]` as the actual amount for this exact shape (see groupsApi's
// GroupCoursePrice) — every payment/expense/withdrawal row in "All
// payments" showed "0 UZS" before this because of it.
// Goes through decimalToNumber so the sign (`s`) and multi-word digit arrays
// (amounts >= 10 000 000, fractions) are honored — reading only `d[0]` turned
// a -300 000 balance into +300 000 and 12 000 000 into 1.
const asMoney = (raw: unknown): number => decimalToNumber(raw) ?? 0;

// Backend's exact row shape isn't documented beyond the endpoint
// description, so each field is read from a few plausible name variants
// (flat or nested under student/group objects) — same defensive approach
// used for attendancesApi's report normalizer.
const normalizeDebtorRow = (raw: unknown, index: number): DebtorRow => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const student = (obj.student ?? {}) as Record<string, unknown>;
    const group = (obj.group ?? {}) as Record<string, unknown>;
    // Confirmed live (2026-09): GET /finance/debtors actually returns a
    // plural `groups: [{id, name, courseName, status}]` array (a debtor can
    // be enrolled in more than one), not the singular group/groupName this
    // was originally guessed as — so groupId/groupName always came back
    // empty and every row showed "—" regardless of real enrollment.
    const groupsArray = Array.isArray(obj.groups) ? (obj.groups as Record<string, unknown>[]) : [];

    const groupId = asId(obj.groupId ?? group.id ?? groupsArray[0]?.id ?? (typeof obj.group === "string" ? obj.group : undefined)) || null;
    const groupName = asString(
        obj.groupName ?? group.name ?? (typeof obj.group === "string" ? obj.group : "")
    ) || groupsArray.map((g) => asString(g.name)).filter(Boolean).join(", ");
    // Every group of the debtor; a row that only names one group (flat or nested) has that one.
    const groups = groupsArray.length > 0
        ? groupsArray
            .map((g) => ({ id: asId(g.id), name: asString(g.name), status: g.status ? asString(g.status) : null }))
            .filter((g) => g.id !== "")
        : groupId ? [{ id: groupId, name: groupName, status: null }] : [];

    return {
        id: asString(obj.id ?? obj.studentId ?? student.id ?? `row-${index}`),
        studentId: asId(obj.studentId ?? student.id ?? obj.id) || null,
        name: asString(obj.name ?? student.name ?? obj.studentName),
        phone: asString(obj.phone ?? student.phone ?? obj.studentPhone),
        groupId,
        groupName,
        groups,
        // `debtAmount` (Swagger sample: amount 207692, paidAmount 0, debtAmount 207692) is what the
        // row still owes; `amount` is the month's charge, which a part payment leaves bigger.
        balance: asMoney(obj.balance ?? obj.debtAmount ?? obj.debt ?? obj.amount),
        status: obj.status ? asString(obj.status) : null,
    };
};

const normalizeDebtorRows = (raw: unknown): DebtorRow[] => {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((item, index) => normalizeDebtorRow(item, index));
};

// Backend ba'zan ro'yxatni tekis massiv, ba'zan {data: [...]} ko'rinishida
// qaytarishi mumkin — branchesApi/teachersApi'dagi bir xil naqsh.
const normalizeList = <T,>(data: unknown): T[] => {
    if (Array.isArray(data)) return data as T[];
    if (data && typeof data === "object" && Array.isArray((data as { data?: unknown }).data)) {
        return (data as { data: T[] }).data;
    }
    return [];
};

// Query-string builder shared by the paginated finance list endpoints
// (expenses, payments registry, withdrawals) — same param set as debtors.
const buildFinanceListQueryString = (args: FinanceListQueryArgs): string => {
    const qs = new URLSearchParams();
    qs.set("page", String(args.page ?? 1));
    qs.set("limit", String(args.limit ?? 20));
    if (args.branchId) qs.set("branchId", args.branchId);
    if (args.startDate) qs.set("startDate", args.startDate);
    if (args.endDate) qs.set("endDate", args.endDate);
    if (args.search) qs.set("search", args.search);
    if (args.categoryId) qs.set("categoryId", args.categoryId);
    if (args.paymentMethodId) qs.set("paymentMethodId", args.paymentMethodId);
    if (args.includeInactive) qs.set("includeInactive", "true");
    return qs.toString();
};

const normalizeListMeta = (raw: unknown): FinanceListMeta => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    return {
        total: Number(obj.total ?? 0) || 0,
        page: Number(obj.page ?? 1) || 1,
        limit: Number(obj.limit ?? 20) || 20,
        totalPages: Number(obj.totalPages ?? 0) || 0,
    };
};

// Backend's exact row shape for /finance/expenses isn't documented beyond
// the endpoint description, so it's read from a few plausible name variants
// (flat or nested under category/paymentMethod objects) — same defensive
// approach as normalizeDebtorRow.
const normalizeExpenseRow = (raw: unknown, index: number): ExpenseRow => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const category = (obj.category ?? {}) as Record<string, unknown>;
    const method = (obj.paymentMethod ?? {}) as Record<string, unknown>;
    const creator = (obj.createdBy ?? obj.creator ?? {}) as Record<string, unknown>;

    return {
        id: asString(obj.id ?? `row-${index}`),
        amount: asMoney(obj.amount),
        categoryId: asId(obj.categoryId ?? category.id) || null,
        categoryName: asString(obj.categoryName ?? category.name),
        paymentMethodId: asId(obj.paymentMethodId ?? method.id) || null,
        paymentMethodName: asString(obj.paymentMethodName ?? method.name),
        branchId: asId(obj.branchId) || null,
        // Backend can return a full ISO timestamp here (confirmed for
        // attendance dates — see attendancesApi's same `.slice(0, 10)`), and
        // fmtDate()'s naive `split("-").reverse()` would otherwise mangle
        // the day segment with a trailing time/offset.
        date: obj.date ? asString(obj.date).slice(0, 10) : null,
        description: asString(obj.title ?? obj.description ?? obj.notes),
        createdBy: asString(creator.name ?? obj.createdBy) || null,
        createdAt: obj.createdAt ? asString(obj.createdAt) : undefined,
    };
};

const normalizeExpenseRows = (raw: unknown): ExpenseRow[] => {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((item, index) => normalizeExpenseRow(item, index));
};

// An id as the backend writes them. A bare string in a person field is either
// the person's name or their id; these shapes are never a name.
const looksLikeId = (value: string): boolean =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) || /^\d+$/.test(value);

// The display name of a person however the backend spells it: a plain name
// string, or an object with `name`, `fullName`, `firstName` + `lastName` or a
// username. An id-only value has no name (it is "", never the id itself and
// never "[object Object]").
const personName = (raw: unknown): string => {
    if (typeof raw === "string") {
        const value = raw.trim();
        return looksLikeId(value) ? "" : value;
    }
    if (!raw || typeof raw !== "object") return "";
    const o = raw as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const full = [o.firstName ?? o.first_name, o.lastName ?? o.last_name].map(text).filter(Boolean).join(" ");
    return text(o.name) || text(o.fullName) || text(o.full_name) || full || text(o.username) || text(o.login);
};

const personId = (raw: unknown): string => {
    if (typeof raw === "string") {
        const value = raw.trim();
        return looksLikeId(value) ? value : "";
    }
    if (!raw || typeof raw !== "object") return "";
    const o = raw as Record<string, unknown>;
    return asId(o.id ?? o.userId ?? o.uuid);
};

// Who recorded a payment/expense/withdrawal row: `createdBy` / `creator` is
// either an object (name, fullName, firstName + lastName, username, optionally
// with the id) or a bare name or id, with `createdById` / `createdByName`
// beside it. Each of them is tried, so a row that names the person in one
// field and gives the id in another still resolves to both.
const readCreator = (obj: Record<string, unknown>): { id: string | null; name: string | null } => {
    const candidates = [obj.createdBy, obj.creator, obj.createdByUser, obj.cashier, obj.user];
    const name =
        candidates.map(personName).find(Boolean) ||
        personName(obj.createdByName ?? obj.creatorName ?? obj.cashierName ?? obj.createdByFullName);
    const id = candidates.map(personId).find(Boolean) || asId(obj.createdById ?? obj.creatorId ?? obj.cashierId ?? obj.userId);
    return { id: id || null, name: name || null };
};

// The teachers a payment row carries itself (on its group, or beside it).
const readPaymentTeachers = (obj: Record<string, unknown>, group: Record<string, unknown>): PaymentPerson[] => {
    const lists = [group.teachers, obj.teachers].filter(Array.isArray).flat() as unknown[];
    const people = [...lists, obj.teacher, group.teacher, obj.teacherName];
    const seen = new Set<string>();
    const result: PaymentPerson[] = [];
    people.forEach((person) => {
        const name = personName(person);
        if (!name) return;
        const id = personId(person);
        const key = id || name;
        if (seen.has(key)) return;
        seen.add(key);
        result.push({ id, name });
    });
    return result;
};

// GET /finance/payments (registry) row shape confirmed live (2026-09):
// nested student/group/branch/paymentMethod/createdBy objects.
const normalizePaymentRow = (raw: unknown, index: number): PaymentRow => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const student = (obj.student ?? {}) as Record<string, unknown>;
    const group = (obj.group ?? {}) as Record<string, unknown>;
    const branch = (obj.branch ?? {}) as Record<string, unknown>;
    const method = (obj.paymentMethod ?? {}) as Record<string, unknown>;
    const course = (obj.course ?? group.course ?? {}) as Record<string, unknown>;
    const creator = readCreator(obj);
    const teachers = readPaymentTeachers(obj, group);

    return {
        id: asString(obj.id ?? `row-${index}`),
        amount: asMoney(obj.amount),
        studentId: asId(obj.studentId ?? student.id) || null,
        studentName: asString(obj.studentName ?? student.name),
        studentPhone: asString(obj.studentPhone ?? student.phone),
        groupId: asId(obj.groupId ?? group.id ?? (typeof obj.group === "string" ? obj.group : undefined)) || null,
        groupName: asString(obj.groupName ?? group.name ?? (typeof obj.group === "string" ? obj.group : "")),
        paymentMethodId: asId(obj.paymentMethodId ?? method.id) || null,
        paymentMethodName: asString(obj.paymentMethodName ?? method.name),
        branchId: asId(obj.branchId ?? branch.id) || null,
        branchName: asString(obj.branchName ?? branch.name) || null,
        date: obj.date ? asString(obj.date).slice(0, 10) : null,
        notes: asString(obj.notes ?? obj.comment),
        provider: (obj.provider ? asString(obj.provider) : null) as PaymentRow["provider"],
        transactionId: obj.transactionId ? asString(obj.transactionId) : null,
        receiptUrl: obj.receiptUrl ? asString(obj.receiptUrl) : null,
        createdBy: creator.name,
        createdById: creator.id,
        createdAt: obj.createdAt ? asString(obj.createdAt) : undefined,
        status: obj.status ? asString(obj.status) : null,
        courseId: asId(obj.courseId ?? course.id) || null,
        courseName: asString(obj.courseName ?? course.name),
        teachers,
    };
};

const normalizePaymentRows = (raw: unknown): PaymentRow[] => {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((item, index) => normalizePaymentRow(item, index));
};

const normalizePaymentDetail = (raw: unknown): PaymentDetail => {
    const row = normalizePaymentRow(raw, 0);
    const obj = (raw ?? {}) as Record<string, unknown>;
    const branch = (obj.branch ?? {}) as Record<string, unknown>;
    const student = (obj.student ?? {}) as Record<string, unknown>;
    const group = (obj.group ?? {}) as Record<string, unknown>;
    const course = (group.course ?? obj.course ?? {}) as Record<string, unknown>;
    const teacher = (obj.teacher ?? {}) as Record<string, unknown>;
    const groupTeachers = Array.isArray(group.teachers) ? (group.teachers as Record<string, unknown>[]) : [];
    const coursePriceRaw = obj.coursePrice ?? course.price ?? obj.price;
    const balanceRaw = obj.balance ?? student.balance;
    return {
        ...row,
        receiptUrl: obj.receiptUrl ? asString(obj.receiptUrl) : null,
        checkNumber: asString(
            obj.checkNumber ?? obj.checkNo ?? obj.receiptNumber ?? obj.receiptNo ?? obj.number
        ) || null,
        branchName: asString(obj.branchName ?? branch.name) || null,
        teacherName: asString(obj.teacherName ?? teacher.name ?? groupTeachers[0]?.name) || null,
        coursePrice: coursePriceRaw !== undefined ? asMoney(coursePriceRaw) : null,
        balance: balanceRaw !== undefined ? asMoney(balanceRaw) : null,
    };
};

// GET /finance/payments/{id}/receipt row shape confirmed live (2026-09) —
// see PaymentReceipt's doc comment for how it differs from PaymentDetail.
const normalizePaymentReceipt = (raw: unknown): PaymentReceipt => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const student = (obj.student ?? {}) as Record<string, unknown>;
    const group = obj.group as Record<string, unknown> | null | undefined;
    const branch = obj.branch as Record<string, unknown> | null | undefined;
    const paidMonths = Array.isArray(obj.paidMonths) ? obj.paidMonths : [];
    // Print-oriented fields that the live response doesn't always carry
    // (confirmed: `cashier` is an id only) — read defensively from the few
    // shapes a backend would plausibly use, left null when absent so the
    // receipt UI can fall back to the payments-list row or hide the line.
    const creatorObj = [obj.creator, obj.createdBy, obj.cashier].find(
        (c): c is Record<string, unknown> => Boolean(c) && typeof c === "object"
    );
    const teacherObj = (obj.teacher ?? {}) as Record<string, unknown>;
    const groupTeachers = Array.isArray(group?.teachers) ? (group!.teachers as Record<string, unknown>[]) : [];
    const groupCourse = (group?.course ?? obj.course ?? {}) as Record<string, unknown>;
    const coursePriceRaw = obj.coursePrice ?? group?.price ?? groupCourse.price;
    const teacherName = asString(obj.teacherName ?? teacherObj.name ?? groupTeachers[0]?.name);
    const creatorName = asString(creatorObj?.name ?? obj.creatorName ?? obj.cashierName);

    return {
        receiptNumber: obj.receiptNumber ? asString(obj.receiptNumber) : null,
        date: obj.date ? asString(obj.date) : null,
        createdAt: obj.createdAt ? asString(obj.createdAt) : null,
        creatorName: creatorName || null,
        teacherName: teacherName || null,
        coursePrice: coursePriceRaw !== undefined && coursePriceRaw !== null ? asMoney(coursePriceRaw) : null,
        amount: asMoney(obj.amount),
        paymentMethod: asString(obj.paymentMethod),
        student: {
            id: asString(student.id),
            name: asString(student.name),
            phone: asString(student.phone),
        },
        group: group ? { id: asString(group.id), name: asString(group.name) } : null,
        branch: branch
            ? {
                id: asString(branch.id),
                name: asString(branch.name),
                phone: branch.phone ? asString(branch.phone) : null,
                address: branch.address ? asString(branch.address) : null,
            }
            : null,
        notes: obj.notes ? asString(obj.notes) : null,
        paidMonths: paidMonths.map((m) => asString(m)).filter(Boolean),
    };
};

// GET /finance/withdrawals row shape confirmed live (2026-09): recipientName
// + reason (not comment/notes/description), nested paymentMethod/branch/
// createdBy objects.
const normalizeWithdrawalRow = (raw: unknown, index: number): WithdrawalRow => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const method = (obj.paymentMethod ?? {}) as Record<string, unknown>;
    const branch = (obj.branch ?? {}) as Record<string, unknown>;
    const creator = (obj.createdBy ?? obj.creator ?? {}) as Record<string, unknown>;

    return {
        id: asString(obj.id ?? `row-${index}`),
        amount: asMoney(obj.amount),
        recipientName: asString(obj.recipientName),
        reason: asString(obj.reason ?? obj.comment ?? obj.notes),
        paymentMethodId: asId(obj.paymentMethodId ?? method.id) || null,
        paymentMethodName: asString(obj.paymentMethodName ?? method.name),
        branchId: asId(obj.branchId ?? branch.id) || null,
        branchName: asString(obj.branchName ?? branch.name) || null,
        date: obj.date ? asString(obj.date).slice(0, 10) : null,
        createdBy: asString(creator.name ?? obj.createdBy) || null,
        createdAt: obj.createdAt ? asString(obj.createdAt) : undefined,
    };
};

const normalizeWithdrawalRows = (raw: unknown): WithdrawalRow[] => {
    const list = Array.isArray(raw) ? raw : [];
    return list.map((item, index) => normalizeWithdrawalRow(item, index));
};

const normalizeFinanceTotal = (raw: unknown): FinanceTotalResult => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    if (typeof raw === "number") return { total: raw };
    return { total: asMoney(obj.total ?? obj.totalAmount ?? obj.totalPayments ?? obj.sum ?? obj.amount) };
};

const normalizeDebtorReceipt = (raw: unknown): DebtorReceipt => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const student = (obj.student ?? {}) as Record<string, unknown>;
    const branch = obj.branch as Record<string, unknown> | null | undefined;
    const groups = Array.isArray(obj.groups) ? (obj.groups as Record<string, unknown>[]) : [];

    return {
        student: {
            id: asString(student.id),
            name: asString(student.name),
            phone: asString(student.phone),
        },
        branch: branch
            ? {
                id: asString(branch.id),
                name: asString(branch.name),
                phone: branch.phone ? asString(branch.phone) : null,
                address: branch.address ? asString(branch.address) : null,
            }
            : null,
        date: obj.date ? asString(obj.date) : null,
        totalPaid: asMoney(obj.totalPaid),
        totalCharged: asMoney(obj.totalCharged),
        debtAmount: asMoney(obj.debtAmount),
        balance: asMoney(obj.balance),
        groups: groups.map((g) => ({
            name: asString(g.name),
            price: asMoney(g.price),
        })),
    };
};

const normalizeFinanceStats = (raw: unknown): FinanceStats => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    return {
        totalIncomeThisMonth: asMoney(obj.totalIncomeThisMonth),
        totalExpensesThisMonth: asMoney(obj.totalExpensesThisMonth),
        totalSalariesThisMonth: asMoney(obj.totalSalariesThisMonth),
        totalWithdrawalsThisMonth: asMoney(obj.totalWithdrawalsThisMonth),
        netProfitThisMonth: asMoney(obj.netProfitThisMonth),
    };
};

export const financeApi = baseApi.injectEndpoints({
    endpoints: (builder) => ({
        createPayment: builder.mutation<PaymentResponse, CreatePaymentRequest>({
            query: (data) => {
                const formData = new FormData();
                appendPaymentFormData(formData, data);
                return {
                    url: PATHS.PAYMENTS,
                    method: "POST",
                    body: formData,
                };
            },
            invalidatesTags: ["payment", "student", "group"],
        }),
        // PATCH /finance/payments/{id} — see UpdatePaymentRequest's doc comment
        // for how its existence was confirmed.
        updatePayment: builder.mutation<PaymentResponse, UpdatePaymentRequest>({
            query: ({ id, ...data }) => {
                const formData = new FormData();
                appendPaymentFormData(formData, data);
                return {
                    url: `${PATHS.PAYMENTS}/${id}`,
                    method: "PATCH",
                    body: formData,
                };
            },
            invalidatesTags: ["payment", "student", "group"],
        }),
        financeChart: builder.query<FinanceChartMonth[], FinanceChartQueryArgs>({
            query: ({ year, branchId }) => {
                const qs = new URLSearchParams();
                qs.set("year", String(year));
                if (branchId) qs.set("branchId", branchId);
                return {
                    url: `${PATHS.CHART}?${qs.toString()}`,
                    method: "GET",
                };
            },
            transformResponse: (response: FinanceChartResponse) => response?.data ?? [],
            providesTags: ["payment"],
        }),
        debtors: builder.query<DebtorsResult, DebtorsQueryArgs>({
            query: (args) => ({
                url: `${PATHS.DEBTORS}?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown; meta?: unknown }) => ({
                // Envelope confirmed live (2026-09): a flat `data` array with
                // pagination in a sibling `meta`, same as every other list
                // endpoint here — an empty result for a given branchId/date
                // range means the backend genuinely found no debtors
                // matching those filters, not a parsing issue.
                rows: normalizeDebtorRows(response?.data),
                meta: normalizeListMeta(response?.meta),
            }),
            providesTags: ["payment", "student"],
        }),
        // GET /finance/debtors walked page by page until EVERY debtor of the search / dates /
        // branch is here. The backend filters only by those, so the Debtors page applies its
        // other filters (status, group, debt amount) to this complete list and pages it on
        // its own side - which is only honest if the list is complete: one that cannot be
        // loaded in full is an error, never a silently shortened result.
        debtorsRange: builder.query<DebtorsRangeResult, DebtorsRangeQueryArgs>({
            queryFn: async (args, _api, _extra, fetchWithBQ) => {
                const fetchPage = (page: number, limit: number) =>
                    fetchWithBQ({ url: `${PATHS.DEBTORS}?${buildFinanceListQueryString({ ...args, page, limit })}`, method: "GET" });
                type PageBody = { data?: unknown; meta?: unknown } | undefined;

                let limit = PAYMENTS_RANGE_PAGE_SIZES[0];
                let first = await fetchPage(1, limit);
                for (const smaller of PAYMENTS_RANGE_PAGE_SIZES.slice(1)) {
                    if (!isPageSizeRejection(first.error)) break;
                    limit = smaller;
                    first = await fetchPage(1, limit);
                }
                if (first.error) return { error: first.error };

                const firstBody = first.data as PageBody;
                const meta = normalizeListMeta(firstBody?.meta);
                if (meta.total > PAYMENTS_RANGE_MAX_ROWS) {
                    return { error: { status: "CUSTOM_ERROR", error: TOO_MANY_PAYMENTS, data: { total: meta.total } } };
                }

                // In the backend's order (largest debt first); a row met twice is kept once.
                const rows = new Map<string, DebtorRow>();
                normalizeDebtorRows(firstBody?.data).forEach((row) => rows.set(row.id, row));

                const lastPage = meta.totalPages || Math.ceil(meta.total / limit);
                const otherPages = Array.from({ length: Math.max(0, lastPage - 1) }, (_, i) => i + 2);
                const fetched = await runLimitedSettled(otherPages, PAYMENTS_RANGE_MAX_PARALLEL, async (page) => fetchPage(page, limit));
                for (const page of fetched) {
                    if (page.status === "rejected") return { error: { status: "FETCH_ERROR", error: String(page.reason) } };
                    if (page.value.error) return { error: page.value.error };
                    normalizeDebtorRows((page.value.data as PageBody)?.data).forEach((row) => rows.set(row.id, row));
                }

                if (rows.size < meta.total) return { error: { status: "CUSTOM_ERROR", error: INCOMPLETE_PAYMENTS } };
                return { data: { rows: [...rows.values()] } };
            },
            providesTags: ["payment", "student"],
        }),
        debtorsTotal: builder.query<FinanceTotalResult, DebtorsQueryArgs>({
            query: (args) => ({
                url: `${PATHS.DEBTORS}/total?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizeFinanceTotal(response?.data),
            providesTags: ["payment", "student"],
        }),
        // GET /finance/debtors/excel — downloads the current (filtered) debtors
        // list as a file. Modeled as a lazy query returning a Blob, same
        // approach as attendancesApi's groupAttendanceExcel.
        debtorsExcel: builder.query<Blob, DebtorsQueryArgs>({
            query: (args) => ({
                url: `${PATHS.DEBTORS}/excel?${buildFinanceListQueryString(args)}`,
                method: "GET",
                responseHandler: (response) => response.blob(),
            }),
        }),
        // GET /finance/debtors/{studentId}/receipt — the student's full current
        // debt/payment balance, for printing.
        debtorReceipt: builder.query<DebtorReceipt, string>({
            query: (studentId) => ({
                url: `${PATHS.DEBTORS}/${studentId}/receipt`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizeDebtorReceipt(response?.data),
            providesTags: ["payment", "student"],
        }),
        // PATCH /finance/debt/{studentId}/{groupId} — plain JSON body per
        // Swagger, unlike every other Finance mutation here (all
        // multipart/form-data), so this is the one endpoint that doesn't go
        // through a FormData builder.
        updateDebt: builder.mutation<UpdateDebtResponse, UpdateDebtRequest>({
            query: ({ studentId, groupId, ...body }) => ({
                url: `${PATHS.DEBT}/${studentId}/${groupId}`,
                method: "PATCH",
                body,
            }),
            invalidatesTags: ["payment", "student", "group"],
        }),
        paymentMethods: builder.query<PaymentMethod[], void>({
            query: () => ({
                url: PATHS.PAYMENT_METHODS,
                method: "GET",
            }),
            transformResponse: (response: PaymentMethodsResponse | PaymentMethod[]) =>
                normalizeList<PaymentMethod>(response),
            providesTags: ["payment"],
        }),
        createPaymentMethod: builder.mutation<PaymentMethod, CreatePaymentMethodRequest>({
            query: (data) => {
                const formData = new FormData();
                appendPaymentMethodFormData(formData, data);
                return {
                    url: PATHS.PAYMENT_METHODS,
                    method: "POST",
                    body: formData,
                };
            },
            transformResponse: (response: CreatePaymentMethodResponse | PaymentMethod) =>
                (response && typeof response === "object" && "data" in response)
                    ? (response as CreatePaymentMethodResponse).data
                    : (response as PaymentMethod),
            invalidatesTags: ["payment"],
        }),
        updatePaymentMethod: builder.mutation<PaymentMethod, UpdatePaymentMethodRequest>({
            query: ({ id, ...data }) => ({
                url: `${PATHS.PAYMENT_METHODS}/${id}`,
                method: "PATCH",
                body: appendUpdatePaymentMethodFormData(data),
            }),
            transformResponse: (response: CreatePaymentMethodResponse | PaymentMethod) =>
                (response && typeof response === "object" && "data" in response)
                    ? (response as CreatePaymentMethodResponse).data
                    : (response as PaymentMethod),
            invalidatesTags: ["payment"],
        }),
        deletePaymentMethod: builder.mutation<FinanceDeleteResponse, string>({
            query: (id) => ({
                url: `${PATHS.PAYMENT_METHODS}/${id}`,
                method: "DELETE",
            }),
            invalidatesTags: ["payment"],
        }),
        expenseCategories: builder.query<ExpenseCategory[], void>({
            query: () => ({
                url: PATHS.EXPENSE_CATEGORIES,
                method: "GET",
            }),
            transformResponse: (response: ExpenseCategoriesResponse | ExpenseCategory[]) =>
                normalizeList<ExpenseCategory>(response),
            providesTags: ["payment"],
        }),
        // Swagger labels this endpoint's body as multipart/form-data (same as
        // createExpense/createPaymentMethod) — previously sent as a plain
        // JSON object, which doesn't match the documented content-type.
        createExpenseCategory: builder.mutation<ExpenseCategory, CreateExpenseCategoryRequest>({
            query: (data) => ({
                url: PATHS.EXPENSE_CATEGORIES,
                method: "POST",
                body: appendExpenseCategoryFormData(data),
            }),
            transformResponse: (response: CreateExpenseCategoryResponse | ExpenseCategory) =>
                (response && typeof response === "object" && "data" in response)
                    ? (response as CreateExpenseCategoryResponse).data
                    : (response as ExpenseCategory),
            invalidatesTags: ["payment"],
        }),
        updateExpenseCategory: builder.mutation<ExpenseCategory, UpdateExpenseCategoryRequest>({
            query: ({ id, ...data }) => ({
                url: `${PATHS.EXPENSE_CATEGORIES}/${id}`,
                method: "PATCH",
                body: appendUpdateExpenseCategoryFormData(data),
            }),
            transformResponse: (response: CreateExpenseCategoryResponse | ExpenseCategory) =>
                (response && typeof response === "object" && "data" in response)
                    ? (response as CreateExpenseCategoryResponse).data
                    : (response as ExpenseCategory),
            invalidatesTags: ["payment"],
        }),
        deleteExpenseCategory: builder.mutation<FinanceDeleteResponse, string>({
            query: (id) => ({
                url: `${PATHS.EXPENSE_CATEGORIES}/${id}`,
                method: "DELETE",
            }),
            invalidatesTags: ["payment"],
        }),
        createExpense: builder.mutation<CreateExpenseResponse, CreateExpenseRequest>({
            query: (data) => {
                const formData = new FormData();
                appendExpenseFormData(formData, data);
                return {
                    url: PATHS.EXPENSES,
                    method: "POST",
                    body: formData,
                };
            },
            invalidatesTags: ["payment"],
        }),
        deleteExpense: builder.mutation<FinanceDeleteResponse, string>({
            query: (id) => ({
                url: `${PATHS.EXPENSES}/${id}`,
                method: "DELETE",
            }),
            invalidatesTags: ["payment"],
        }),
        expenses: builder.query<ExpensesResult, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.EXPENSES}?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown; meta?: unknown }) => ({
                rows: normalizeExpenseRows(response?.data),
                meta: normalizeListMeta(response?.meta),
            }),
            providesTags: ["payment"],
        }),
        expensesTotal: builder.query<FinanceTotalResult, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.EXPENSES}/total?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizeFinanceTotal(response?.data),
            providesTags: ["payment"],
        }),
        // GET /finance/expenses/excel — downloads the current (filtered)
        // expenses list as a file. Same lazy-Blob approach as debtorsExcel.
        expensesExcel: builder.query<Blob, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.EXPENSES}/excel?${buildFinanceListQueryString(args)}`,
                method: "GET",
                responseHandler: (response) => response.blob(),
            }),
        }),
        paymentsList: builder.query<PaymentsListResult, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.PAYMENTS}?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown; meta?: unknown }) => ({
                rows: normalizePaymentRows(response?.data),
                meta: normalizeListMeta(response?.meta),
            }),
            providesTags: ["payment"],
        }),
        // GET /finance/payments walked page by page until the period's payments
        // are ALL here. The backend has no per-day series (GET /finance/chart is
        // one point per month), so the page builds its daily chart, cards and
        // table from these rows — which is only honest if the list is complete:
        // a list that can't be loaded in full is an error (too many payments, a
        // page that failed, rows that went missing between pages), never a
        // silently shortened result.
        paymentsRange: builder.query<PaymentsRangeResult, PaymentsRangeQueryArgs>({
            queryFn: async (args, _api, _extra, fetchWithBQ) => {
                // The registry holds the payments of the students who LEFT too, but the backend
                // leaves them out unless asked (`includeInactive`) - a payment taken from a student
                // who was archived since would vanish from the list and from every sum made of it.
                // A backend that refuses the parameter is asked again without it.
                let includeInactive = true;
                const fetchPage = (page: number, limit: number) =>
                    fetchWithBQ({ url: `${PATHS.PAYMENTS}?${buildFinanceListQueryString({ ...args, page, limit, includeInactive })}`, method: "GET" });
                type PageBody = { data?: unknown; meta?: unknown } | undefined;

                let limit = PAYMENTS_RANGE_PAGE_SIZES[0];
                let first = await fetchPage(1, limit);
                if (includeInactive && refusesParam(first.error, "includeInactive")) {
                    includeInactive = false;
                    first = await fetchPage(1, limit);
                }
                for (const smaller of PAYMENTS_RANGE_PAGE_SIZES.slice(1)) {
                    if (!isPageSizeRejection(first.error)) break;
                    limit = smaller;
                    first = await fetchPage(1, limit);
                }
                // Still refused at the smallest page: the new parameter may be what it objects to.
                if (includeInactive && isPageSizeRejection(first.error)) {
                    includeInactive = false;
                    first = await fetchPage(1, limit);
                }
                if (first.error) return { error: first.error };

                const firstBody = first.data as PageBody;
                const meta = normalizeListMeta(firstBody?.meta);
                if (meta.total > PAYMENTS_RANGE_MAX_ROWS) {
                    return { error: { status: "CUSTOM_ERROR", error: TOO_MANY_PAYMENTS, data: { total: meta.total } } };
                }

                const rows = new Map<string, PaymentRow>();
                normalizePaymentRows(firstBody?.data).forEach((row) => rows.set(row.id, row));

                const lastPage = meta.totalPages || Math.ceil(meta.total / limit);
                const otherPages = Array.from({ length: Math.max(0, lastPage - 1) }, (_, i) => i + 2);
                const fetched = await runLimitedSettled(otherPages, PAYMENTS_RANGE_MAX_PARALLEL, async (page) => fetchPage(page, limit));
                for (const page of fetched) {
                    if (page.status === "rejected") return { error: { status: "FETCH_ERROR", error: String(page.reason) } };
                    if (page.value.error) return { error: page.value.error };
                    normalizePaymentRows((page.value.data as PageBody)?.data).forEach((row) => rows.set(row.id, row));
                }

                if (rows.size < meta.total) return { error: { status: "CUSTOM_ERROR", error: INCOMPLETE_PAYMENTS } };
                return { data: { rows: [...rows.values()] } };
            },
            providesTags: ["payment"],
        }),
        // What LEFT the cashbox in a period, per payment method: all the expenses and all
        // the withdrawals of it (every page of both lists). The All payments page sets
        // it against each method's payments to break the net profit down, and asks only
        // when that breakdown is opened. A list that cannot be read in full is an error,
        // never a silently shortened sum.
        financeOutflows: builder.query<FinanceOutflowsResult, FinanceOutflowsQueryArgs>({
            queryFn: async (args, _api, _extra, fetchWithBQ) => {
                type PageBody = { data?: unknown; meta?: unknown } | undefined;
                const byMethod = new Map<string, FinanceOutflow>();
                const sources = [
                    { path: PATHS.EXPENSES, normalize: normalizeExpenseRows },
                    { path: PATHS.WITHDRAWALS, normalize: normalizeWithdrawalRows },
                ];

                for (const { path, normalize } of sources) {
                    let limit = PAYMENTS_RANGE_PAGE_SIZES[0];
                    const fetchPage = (page: number) =>
                        fetchWithBQ({ url: `${path}?${buildFinanceListQueryString({ ...args, page, limit })}`, method: "GET" });

                    let first = await fetchPage(1);
                    for (const smaller of PAYMENTS_RANGE_PAGE_SIZES.slice(1)) {
                        if (!isPageSizeRejection(first.error)) break;
                        limit = smaller;
                        first = await fetchPage(1);
                    }
                    if (first.error) return { error: first.error };

                    const firstBody = first.data as PageBody;
                    const meta = normalizeListMeta(firstBody?.meta);
                    const rows: Array<ExpenseRow | WithdrawalRow> = [...normalize(firstBody?.data)];
                    const lastPage = meta.totalPages || Math.ceil(meta.total / limit);
                    for (let page = 2; page <= lastPage; page += 1) {
                        const next = await fetchPage(page);
                        if (next.error) return { error: next.error };
                        rows.push(...normalize((next.data as PageBody)?.data));
                    }
                    if (rows.length < meta.total) return { error: { status: "CUSTOM_ERROR", error: INCOMPLETE_PAYMENTS } };

                    rows.forEach((row) => {
                        const key = row.paymentMethodId || row.paymentMethodName || "";
                        const entry = byMethod.get(key) ?? { id: row.paymentMethodId, name: row.paymentMethodName, amount: 0 };
                        entry.amount += row.amount;
                        byMethod.set(key, entry);
                    });
                }
                return { data: { rows: [...byMethod.values()] } };
            },
            providesTags: ["payment"],
        }),
        paymentById: builder.query<PaymentDetail, string>({
            query: (id) => ({
                url: `${PATHS.PAYMENTS}/${id}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) => {
                // TEMP DEBUG — remove once the real checkNumber/branch field names are confirmed.
                if (import.meta.env.DEV) console.log("[financeApi] payment detail raw response:", response);
                return normalizePaymentDetail(response?.data);
            },
            providesTags: ["payment"],
        }),
        // GET /finance/payments/{id}/receipt — the dedicated print endpoint
        // ("bitta to'lov bo'yicha chop etish uchun kerakli barcha
        // ma'lumotlarni qaytaradi"), distinct from the plain detail endpoint
        // above. This is what PaymentReceiptModal is backed by.
        paymentReceipt: builder.query<PaymentReceipt, string>({
            query: (id) => ({
                url: `${PATHS.PAYMENTS}/${id}/receipt`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizePaymentReceipt(response?.data),
            providesTags: ["payment"],
        }),
        paymentsTotal: builder.query<FinanceTotalResult, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.PAYMENTS}/total?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizeFinanceTotal(response?.data),
            providesTags: ["payment"],
        }),
        // GET /finance/payments/excel — downloads the current (filtered)
        // payments registry as a file. Same lazy-Blob approach as debtorsExcel.
        paymentsExcel: builder.query<Blob, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.PAYMENTS}/excel?${buildFinanceListQueryString(args)}`,
                method: "GET",
                responseHandler: (response) => response.blob(),
            }),
        }),
        // DELETE /finance/payments/{id} — "Xato kiritilgan to'lovni bekor
        // qiladi (status: REFUNDED) va audit log yozadi." A refund/soft-delete,
        // not a hard delete, but modeled the same way as the other Finance
        // DELETE endpoints since Swagger gives no distinct response shape.
        deletePayment: builder.mutation<FinanceDeleteResponse, string>({
            query: (id) => ({
                url: `${PATHS.PAYMENTS}/${id}`,
                method: "DELETE",
            }),
            // "group" too (like create/update): a group's roster shows each
            // student's balance and debtor mark, and would stay stale otherwise.
            invalidatesTags: ["payment", "student", "group"],
        }),
        financeStats: builder.query<FinanceStats, void>({
            query: () => ({
                url: PATHS.STATS,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizeFinanceStats(response?.data),
            providesTags: ["payment"],
        }),
        withdrawals: builder.query<WithdrawalsResult, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.WITHDRAWALS}?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown; meta?: unknown }) => ({
                rows: normalizeWithdrawalRows(response?.data),
                meta: normalizeListMeta(response?.meta),
            }),
            providesTags: ["payment"],
        }),
        withdrawalsTotal: builder.query<FinanceTotalResult, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.WITHDRAWALS}/total?${buildFinanceListQueryString(args)}`,
                method: "GET",
            }),
            transformResponse: (response: { success: boolean; data: unknown }) =>
                normalizeFinanceTotal(response?.data),
            providesTags: ["payment"],
        }),
        // GET /finance/withdrawals/excel — downloads the current (filtered)
        // withdrawals list as a file. Same lazy-Blob approach as debtorsExcel.
        withdrawalsExcel: builder.query<Blob, FinanceListQueryArgs>({
            query: (args) => ({
                url: `${PATHS.WITHDRAWALS}/excel?${buildFinanceListQueryString(args)}`,
                method: "GET",
                responseHandler: (response) => response.blob(),
            }),
        }),
        // Swagger labels this endpoint's body as multipart/form-data (same as
        // createExpense/createPaymentMethod) — previously sent as a plain
        // JSON object, which doesn't match the documented content-type.
        createWithdrawal: builder.mutation<CreateWithdrawalResponse, CreateWithdrawalRequest>({
            query: (data) => ({
                url: PATHS.WITHDRAWALS,
                method: "POST",
                body: appendWithdrawalFormData(data),
            }),
            invalidatesTags: ["payment"],
        }),
        deleteWithdrawal: builder.mutation<FinanceDeleteResponse, string>({
            query: (id) => ({
                url: `${PATHS.WITHDRAWALS}/${id}`,
                method: "DELETE",
            }),
            invalidatesTags: ["payment"],
        }),
    })
})

export const {
    useCreatePaymentMutation,
    useUpdatePaymentMutation,
    useFinanceChartQuery,
    useDebtorsQuery,
    useDebtorsRangeQuery,
    useDebtorsTotalQuery,
    useLazyDebtorsExcelQuery,
    useDebtorReceiptQuery,
    useUpdateDebtMutation,
    usePaymentMethodsQuery,
    useCreatePaymentMethodMutation,
    useUpdatePaymentMethodMutation,
    useDeletePaymentMethodMutation,
    useExpenseCategoriesQuery,
    useCreateExpenseCategoryMutation,
    useUpdateExpenseCategoryMutation,
    useDeleteExpenseCategoryMutation,
    useExpensesQuery,
    useExpensesTotalQuery,
    useLazyExpensesExcelQuery,
    useCreateExpenseMutation,
    useDeleteExpenseMutation,
    usePaymentsListQuery,
    usePaymentsRangeQuery,
    usePaymentByIdQuery,
    usePaymentReceiptQuery,
    usePaymentsTotalQuery,
    useLazyPaymentsExcelQuery,
    useDeletePaymentMutation,
    useFinanceStatsQuery,
    useFinanceOutflowsQuery,
    useWithdrawalsQuery,
    useWithdrawalsTotalQuery,
    useLazyWithdrawalsExcelQuery,
    useCreateWithdrawalMutation,
    useDeleteWithdrawalMutation,
} = financeApi;
