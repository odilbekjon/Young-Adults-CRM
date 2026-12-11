import { baseApi } from "../baseApi";
import { PATHS } from "./paths";
import { decimalToNumber } from "../../../utils/decimal";
import {
    studentByIdResponse,
    StudentForEdit,
    studentForEditResponse,
    studentsRequest,
    studentsResponse,
    StudentsExcelQueryArgs,
    CreateStudentRequest,
    UpdateStudentRequest,
    StudentResponse,
    DeleteStudentResponse,
    ToggleStudentStatusResponse,
    TransferStudentBranchRequest,
    TransferStudentBranchResponse,
    StudentGroupMembership,
    StudentGroupMembershipsResponse,
    UpdateStudentStatusRequest,
    WriteOffStudentRequest,
    WriteOffStudentResponse,
    UpdateStudentStatusResponse,
    StudentComment,
    CreateStudentCommentRequest,
    CreateStudentCommentResponse,
    StudentHistoryEntry,
    StudentSmsEntry,
    StudentSmsHistoryRequest,
    StudentPaymentsRequest,
    StudentPaymentsResult,
    StudentFinanceHistoryEntry,
    StudentFinanceHistoryDebtEntry,
    StudentFinanceHistoryPaymentEntry,
    StudentFinanceTransaction,
    StudentAttendanceReport,
    StudentAttendanceReportGroup,
} from "./types";
import type { PaymentRow } from "../financeApi/types";
import { extractHistoryList, normalizeHistory } from "../groupsApi/groupsApi";
import { readGroupDebtAmount } from "../../../utils/groupDebt";

const asString = (raw: unknown): string | null => {
    if (raw === undefined || raw === null) return null;
    if (typeof raw === "object") return String((raw as Record<string, unknown>).name ?? (raw as Record<string, unknown>).id ?? "") || null;
    return String(raw);
};

// Confirmed live (2026-09): money fields on this backend aren't always
// plain numbers — some come back as a serialized decimal object
// ({s: sign, e: exponent, d: [digits]}, matching decimal.js's internal
// shape), which `Number(...)` on its own turns into NaN and silently
// coerces to 0. Same fix as financeApi.tsx's own `asMoney` (GET
// /students/{id}/payments returns amount this way, same as GET
// /finance/payments — this module didn't have the fix, so every payment
// amount and monthly charge/paid figure on StudentProfile showed 0 UZS).
// Goes through decimalToNumber so the sign (`s`) and multi-word digit arrays
// (amounts >= 10 000 000, fractions) are honored — reading only `d[0]` turned
// a -300 000 balance into +300 000 and 12 000 000 into 1.
const asMoney = (raw: unknown): number => decimalToNumber(raw) ?? 0;

// Backend's exact envelope for GET /students/{id}/comments isn't documented
// beyond a 200 status, so the list is looked up under the usual wrappers and
// each field under the names the backend might use (same defensive approach
// as groupsApi's normalizeComments, just wider — a comment whose text sits
// under an unexpected key used to render as an empty card).
const personName = (raw: unknown): string | null => {
    if (raw === undefined || raw === null || raw === "") return null;
    if (typeof raw !== "object") return String(raw);
    const o = raw as Record<string, unknown>;
    const full = [o.firstName, o.lastName].filter((x) => typeof x === "string" && x).join(" ");
    const name = o.name ?? o.fullName ?? (full || undefined) ?? o.username;
    return name === undefined || name === null || name === "" ? null : String(name);
};

const firstPresent = (r: Record<string, unknown>, keys: string[]): unknown => {
    for (const k of keys) {
        const v = r[k];
        if (v !== undefined && v !== null && v !== "") return v;
    }
    return undefined;
};

const COMMENT_TEXT_KEYS = ["text", "comment", "message", "content", "note", "body", "description"];
const COMMENT_AUTHOR_KEYS = ["author", "authorName", "createdBy", "createdByName", "user", "admin", "creator", "modifiedBy", "teacher"];

const findCommentList = (raw: unknown): unknown[] => {
    if (Array.isArray(raw)) return raw;
    if (!raw || typeof raw !== "object") return [];
    const c = raw as Record<string, unknown>;
    for (const k of ["comments", "rows", "items", "data"]) {
        const found = findCommentList(c[k]);
        if (found.length) return found;
    }
    return [];
};

const normalizeStudentComments = (raw: unknown): StudentComment[] =>
    (findCommentList(raw).filter((r) => !!r && typeof r === "object") as Record<string, unknown>[]).map((r, i) => {
        const text = firstPresent(r, COMMENT_TEXT_KEYS);
        return {
            id: String(r.id ?? r._id ?? i),
            text: typeof text === "string" ? text : text !== undefined ? String(text) : "",
            author: personName(firstPresent(r, COMMENT_AUTHOR_KEYS)),
            createdAt: String(firstPresent(r, ["createdAt", "created_at", "timestamp", "date", "updatedAt"]) ?? ""),
        };
    });

// GET /students/{id}/history — run through the same normalizer as a group's
// history (status transitions with reason/comment, group, field changes,
// actor, full timestamp) so every recorded event reaches the UI. Confirmed
// live: a row is {action: "Talaba X tomonidan yaratildi (holati: ACTIVE)",
// type: "ACTION", category: "SYSTEM", date, user: {name}, device: {deviceName}}
// - `action` is the backend's own sentence while `type`/`category` are mere
// classifiers, so the generic normalizer (which treats a present `type` as the
// event name) would reduce every row to a bare "Action". The sentence becomes
// the title here, and the rows come back newest first.
const normalizeStudentHistory = (raw: unknown): StudentHistoryEntry[] => {
    const rows = extractHistoryList(raw).filter((row): row is Record<string, unknown> => !!row && typeof row === "object");
    const stamp = (entry: StudentHistoryEntry) => new Date(entry.createdAt).getTime() || 0;
    return normalizeHistory(rows)
        .map((entry, i): StudentHistoryEntry => {
            const { type, action, category } = rows[i];
            return {
                ...entry,
                title: typeof action === "string" ? action.trim() : "",
                kind: typeof type === "string" ? type : "",
                category: typeof category === "string" ? category : "",
                // The category has its own chip, not a "Category: SYSTEM" field row.
                changes: entry.changes.filter((change) => change.key !== "category"),
            };
        })
        .sort((a, b) => stamp(b) - stamp(a));
};

const normalizeStudentSmsHistory = (raw: unknown): StudentSmsEntry[] => {
    const container = (raw ?? {}) as Record<string, unknown>;
    const list: unknown[] = Array.isArray(raw)
        ? raw
        : Array.isArray(container.rows)
        ? container.rows
        : Array.isArray(container.data)
        ? container.data
        : [];
    return (list as Record<string, unknown>[]).map((r, i) => ({
        id: String(r.id ?? r._id ?? i),
        text: String(r.text ?? r.message ?? r.content ?? ""),
        status: (r.status as string | undefined) ?? null,
        createdAt: String(r.createdAt ?? r.sentAt ?? r.date ?? ""),
    }));
};

// GET /students/{id}/payments' own summary block (totalPaid/totalCharged/
// balance/totalDebt) shares field names with GET /students/{id} — rows are
// normalized the same shape as financeApi's PaymentRow so PaymentsTable
// (StudentProfile) can consume either source interchangeably.
const normalizeStudentPayments = (raw: unknown): StudentPaymentsResult => {
    const container = (raw ?? {}) as Record<string, unknown>;
    const dataBlock = (container.data ?? container) as Record<string, unknown>;
    // Confirmed live: `data` is the bare rows array, with pagination in
    // top-level `meta`; the totals block, when sent, is a sibling `summary`
    // (or sits on `data` itself in the object-shaped variant).
    const summaryBlock = ((container.summary ?? (Array.isArray(dataBlock) ? {} : dataBlock)) as Record<string, unknown>);
    const list: unknown[] = Array.isArray(dataBlock)
        ? dataBlock
        : Array.isArray(dataBlock.rows)
        ? dataBlock.rows
        : Array.isArray(dataBlock.payments)
        ? dataBlock.payments
        : [];
    const rows = (list as Record<string, unknown>[]).map((r, i) => {
        // Confirmed live: `student` nests `{id, name, phone, photo}`, `group`
        // nests `{id, name, course:{...}}`, and `paymentMethod` nests
        // `{id, name, code}` — not the flat studentName/groupName/
        // paymentMethodName strings this was previously reading.
        const student = (r.student ?? {}) as Record<string, unknown>;
        const group = (r.group ?? {}) as Record<string, unknown>;
        const method = (r.paymentMethod ?? {}) as Record<string, unknown>;
        const branch = (r.branch ?? {}) as Record<string, unknown>;
        return {
            id: String(r.id ?? r._id ?? i),
            amount: asMoney(r.amount),
            studentId: asString(r.studentId ?? student.id),
            studentName: String(r.studentName ?? student.name ?? ""),
            studentPhone: String(r.studentPhone ?? student.phone ?? ""),
            groupId: asString(r.groupId ?? group.id),
            groupName: String(r.groupName ?? group.name ?? ""),
            paymentMethodId: asString(r.paymentMethodId ?? method.id),
            paymentMethodName: String(r.paymentMethodName ?? method.name ?? ""),
            branchId: asString(r.branchId ?? branch.id),
            branchName: r.branchName ? String(r.branchName) : (branch.name ? String(branch.name) : null),
            date: (r.date as string | undefined) ?? null,
            notes: String(r.notes ?? r.comment ?? ""),
            provider: (r.provider ? String(r.provider) : null) as PaymentRow["provider"],
            transactionId: r.transactionId ? String(r.transactionId) : null,
            receiptUrl: r.receiptUrl ? String(r.receiptUrl) : null,
            createdBy: asString(r.createdBy),
            createdAt: r.createdAt as string | undefined,
            status: asString(r.status),
        };
    });
    const meta = (container.meta ?? dataBlock.meta ?? {}) as Record<string, unknown>;
    const total = Number(meta.total ?? meta.totalItems) || rows.length;
    const limit = Number(meta.limit) || rows.length || 10;
    return {
        rows,
        summary: {
            totalPaid: asMoney(summaryBlock.totalPaid),
            totalCharged: asMoney(summaryBlock.totalCharged),
            balance: asMoney(summaryBlock.balance),
            totalDebt: asMoney(summaryBlock.totalDebt),
        },
        meta: {
            total,
            page: Number(meta.page) || 1,
            limit,
            totalPages: Number(meta.totalPages) || Math.max(1, Math.ceil(total / Math.max(limit, 1))),
        },
    };
};

const normalizeFinanceDebtEntry = (r: Record<string, unknown>): StudentFinanceHistoryDebtEntry => ({
    type: "DEBT",
    amount: asMoney(r.amount),
    groupId: asString(r.groupId),
    groupName: asString(r.groupName),
    branchId: asString(r.branchId),
    branchName: asString(r.branchName),
    description: asString(r.description),
    date: String(r.date ?? ""),
    author: asString(r.author),
});

const normalizeFinancePaymentEntry = (r: Record<string, unknown>): StudentFinanceHistoryPaymentEntry => ({
    type: "PAYMENT",
    amount: asMoney(r.amount),
    date: String(r.date ?? ""),
    method: asString(r.method),
    branchId: asString(r.branchId),
    branchName: asString(r.branchName),
    author: asString(r.author),
    receiptUrl: asString(r.receiptUrl),
    notes: asString(r.notes),
});

// GET /students/{id}/finance-history — confirmed live (2026-09): each
// month entry carries its own `debts` (system-generated monthly group
// charges) and `payments` (real payments) arrays — see the doc comment on
// StudentFinanceHistoryEntry in types.d.ts for the full real shape.
const normalizeStudentFinanceHistory = (raw: unknown): StudentFinanceHistoryEntry[] => {
    const container = (raw ?? {}) as Record<string, unknown>;
    const list: unknown[] = Array.isArray(raw)
        ? raw
        : Array.isArray(container.rows)
        ? container.rows
        : Array.isArray(container.data)
        ? container.data
        : [];
    return (list as Record<string, unknown>[]).map((r) => ({
        month: String(r.month ?? ""),
        debts: (Array.isArray(r.debts) ? r.debts : []).map((d) => normalizeFinanceDebtEntry(d as Record<string, unknown>)),
        payments: (Array.isArray(r.payments) ? r.payments : []).map((p) => normalizeFinancePaymentEntry(p as Record<string, unknown>)),
        totalDebt: asMoney(r.totalDebt),
        totalPaid: asMoney(r.totalPaid),
        monthBalance: asMoney(r.monthBalance),
        runningBalance: asMoney(r.runningBalance),
    }));
};

// Flattens every month's debts+payments into one chronological list for the
// combined "system vs payment" transactions table (AUTH_ROLE_DOCS-style
// reference design) — matched against the real payments list (which has
// the actual payment id + precise creator name/timestamp) by amount+date so
// Print/Edit/Remove on a PAYMENT row can target the real record. A DEBT row
// has no backing record — it's a computed monthly charge, not something to
// edit/delete.
export const normalizeFinanceTransactions = (
    history: StudentFinanceHistoryEntry[],
    payments: PaymentRow[]
): StudentFinanceTransaction[] => {
    const rows: StudentFinanceTransaction[] = [];
    history.forEach((month, monthIndex) => {
        month.debts.forEach((d, i) => {
            rows.push({
                key: `debt-${monthIndex}-${i}`,
                type: "DEBT",
                date: d.date,
                amount: d.amount,
                groupName: d.groupName,
                methodOrDescription: d.description,
                notes: null,
                author: d.author,
                createdAt: null,
                paymentId: null,
                paymentMethodId: null,
                studentId: null,
                studentName: null,
                paymentStatus: null,
            });
        });
        month.payments.forEach((p, i) => {
            // Same-day, same-amount match against the real payments list —
            // the finance-history payment entry itself carries no id.
            const matched = payments.find(
                (row) => (row.date ?? "").slice(0, 10) === (p.date ?? "").slice(0, 10) && Math.abs(row.amount - p.amount) < 1
            );
            rows.push({
                key: `payment-${monthIndex}-${i}`,
                type: "PAYMENT",
                date: p.date,
                amount: p.amount,
                groupName: matched?.groupName || null,
                methodOrDescription: p.method,
                notes: p.notes,
                author: matched?.createdBy ?? p.author,
                createdAt: matched?.createdAt ?? null,
                paymentId: matched?.id ?? null,
                paymentMethodId: matched?.paymentMethodId ?? null,
                studentId: matched?.studentId ?? null,
                studentName: matched?.studentName ?? null,
                paymentStatus: matched?.status ?? null,
            });
        });
    });
    return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
};


// GET /students/{id}/attendance-report — response body isn't documented, so
// every count is read from a few plausible field names (flat, or nested under
// summary/stats/total, or summed from a per-group array).
const pickCount = (obj: Record<string, unknown>, keys: string[]): number | null => {
    for (const k of keys) {
        const v = obj[k];
        if (v !== undefined && v !== null && v !== "" && !Number.isNaN(Number(v))) return Number(v);
    }
    return null;
};

const ATTENDED_KEYS = ["attended", "present", "was", "attendedCount", "presentCount", "totalAttended", "totalPresent"];
const EXCUSED_KEYS = ["excused", "excusedCount", "totalExcused", "withReason", "reasoned"];
const ABSENT_KEYS = ["absent", "unexcused", "absentCount", "unexcusedCount", "totalAbsent", "totalUnexcused", "notAttended", "withoutReason"];

const countsOf = (obj: Record<string, unknown>) => ({
    attended: pickCount(obj, ATTENDED_KEYS),
    excused: pickCount(obj, EXCUSED_KEYS),
    absent: pickCount(obj, ABSENT_KEYS),
});

const normalizeStudentAttendanceReport = (raw: unknown): StudentAttendanceReport => {
    const container = (raw ?? {}) as Record<string, unknown>;
    const block = (Array.isArray(container) ? container : container.data ?? container) as unknown;
    const obj = (Array.isArray(block) ? {} : block ?? {}) as Record<string, unknown>;
    const listRaw: unknown = Array.isArray(block)
        ? block
        : Array.isArray(obj.groups)
        ? obj.groups
        : Array.isArray(obj.byGroup)
        ? obj.byGroup
        : Array.isArray(obj.items)
        ? obj.items
        : [];
    const byGroup: StudentAttendanceReportGroup[] = (listRaw as Record<string, unknown>[]).map((r) => {
        const group = (r.group ?? {}) as Record<string, unknown>;
        const c = countsOf((r.stats ?? r.summary ?? r) as Record<string, unknown>);
        return {
            groupId: asString(r.groupId ?? group.id),
            groupName: String(r.groupName ?? group.name ?? (typeof r.group === "string" ? r.group : "")),
            attended: c.attended ?? 0,
            excused: c.excused ?? 0,
            absent: c.absent ?? 0,
        };
    });
    const top = countsOf((obj.summary ?? obj.stats ?? obj.total ?? obj) as Record<string, unknown>);
    const sum = (f: (g: StudentAttendanceReportGroup) => number) => byGroup.reduce((a, g) => a + f(g), 0);
    const attended = top.attended ?? sum((g) => g.attended);
    const excused = top.excused ?? sum((g) => g.excused);
    const absent = top.absent ?? sum((g) => g.absent);
    return { attended, excused, absent, total: attended + excused + absent, byGroup };
};

// GET /students/{id}/for-edit is a user object with the student-specific
// fields nested under `studentProfile`; every field is looked up on the profile
// first, then on the root, and empty values are dropped so they never overwrite
// what GET /students/{id} already knows.
const normalizeStudentForEdit = (raw: unknown): StudentForEdit => {
    const root = ((raw as { data?: unknown })?.data ?? raw ?? {}) as Record<string, unknown>;
    const profile = (root.studentProfile && typeof root.studentProfile === "object" ? root.studentProfile : {}) as Record<string, unknown>;
    const pick = (key: string): string | null => {
        const v = profile[key] ?? root[key];
        return v === undefined || v === null || v === "" ? null : String(v);
    };
    const idsOf = (v: unknown): string[] =>
        Array.isArray(v)
            ? v.map((x) => (x && typeof x === "object"
                ? String((x as Record<string, unknown>).id ?? (x as Record<string, unknown>).branchId ?? ((x as Record<string, unknown>).branch as Record<string, unknown> | undefined)?.id ?? "")
                : String(x ?? ""))).filter(Boolean)
            : [];
    const gender = pick("gender");
    return {
        id: String(root.id ?? ""),
        name: String(root.name ?? ""),
        phone: String(root.phone ?? ""),
        photo: pick("photo"),
        email: pick("email"),
        gender: gender === "MALE" || gender === "FEMALE" ? gender : null,
        birthdate: pick("birthdate"),
        parentName: pick("parentName"),
        parentPhone: pick("parentPhone"),
        schoolName: pick("schoolName"),
        location: pick("location"),
        passport: pick("passport"),
        telegram: pick("telegram"),
        instagram: pick("instagram"),
        description: pick("description") ?? pick("comment"),
        tagIds: idsOf(profile.tagIds ?? root.tagIds ?? profile.tags ?? root.tags),
        branchIds: idsOf(root.branchIds ?? profile.branchIds ?? root.branches ?? profile.branches),
    };
};

const appendStudentFormData = (formData: FormData, data: Partial<CreateStudentRequest>) => {
    const { branchIds, tagIds, ...rest } = data;
    (Object.keys(rest) as (keyof typeof rest)[]).forEach((key) => {
        const value = rest[key];
        if (value !== undefined && value !== null) formData.append(key, String(value));
    });
    if (branchIds) branchIds.forEach((id) => formData.append("branchIds", id));
    // Repeated multipart field, same as branchIds. An empty list sends nothing
    // (multipart can't express "no tags"), so the backend keeps what it has.
    if (tagIds) tagIds.forEach((id) => formData.append("tagIds", id));
};

// The Students page's server-side filters. GET /students and GET
// /students/excel take the same ones, so the file matches what the page shows.
const appendStudentListFilters = (
    params: URLSearchParams,
    { courseId, teacherId, startDate, endDate, financeStatus, groupsCount }: studentsRequest
) => {
    if (courseId) params.set("courseId", courseId);
    if (teacherId) params.set("teacherId", teacherId);
    // Created-at range, YYYY-MM-DD.
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    if (financeStatus) params.set("financeStatus", financeStatus);
    // 0 is a real value ("students without a group"), so only undefined is skipped.
    if (groupsCount !== undefined) params.set("groupsCount", String(groupsCount));
};

export const studentsApi = baseApi.injectEndpoints({
    endpoints: (builder) =>  ({
        allStudents: builder.query<studentsResponse, studentsRequest>({
            query: ({ page = 1, limit = 10, search, branchId, status, tagId, ...filters }) => {
                const params = new URLSearchParams();
                params.set("page", String(page));
                params.set("limit", String(limit));
                // Swagger: free-text `search` (name or phone). The Students page
                // relies on it server-side; the header/pickers still re-check
                // their few results client-side (Header.tsx'dagi StudentSearchBar).
                if (search) params.set("search", search);
                // x-branch-id header hamma so'rovga avtomatik qo'shiladi, lekin
                // teachersApi kabi bu yerda ham branchId'ni query param sifatida
                // aniq yuboramiz — faqat header'ga suyanish filialga tegishli
                // studentlarning ko'pchiligini yo'qotib qo'yayotgani aniqlangan
                // (guruh a'zoligi orqali filialga bog'langan studentlar GET
                // /students javobida chiqmayapti edi).
                if (branchId) params.set("branchId", branchId);
                // Swagger: GET /students' own `status` query param (ACTIVE/
                // INACTIVE) — without it the endpoint only returns ACTIVE
                // students, so this must be sent explicitly whenever the caller
                // wants archived (INACTIVE) students to show up at all.
                if (status) params.set("status", status);
                // GET /tags/select's own filter-by-id convention (tagId), reused
                // here to narrow students by an assigned tag from the Tags filter.
                if (tagId) params.set("tagId", tagId);
                appendStudentListFilters(params, filters);
                return {
                    url: `${PATHS.STUDENTS}?${params.toString()}`,
                    method: "GET"
                };
            },
            providesTags: ["student"],
        }),
        // GET /students/excel — downloads the (optionally filtered) students
        // list as a file. Same lazy-Blob approach as teachersApi's
        // teachersExcel / groupsApi's groupsExcel / financeApi's *Excel
        // endpoints — query params confirmed against Swagger (search,
        // status, page, limit, branchId).
        studentsExcel: builder.query<Blob, StudentsExcelQueryArgs | void>({
            query: ({ page, limit, search, status, branchId, tagId, ...filters } = {}) => {
                const params = new URLSearchParams();
                if (page) params.set("page", String(page));
                if (limit) params.set("limit", String(limit));
                if (search) params.set("search", search);
                if (status) params.set("status", status);
                if (branchId) params.set("branchId", branchId);
                if (tagId) params.set("tagId", tagId);
                appendStudentListFilters(params, filters);
                return {
                    url: `${PATHS.STUDENTS}/excel?${params.toString()}`,
                    method: "GET",
                    responseHandler: (response) => response.blob(),
                };
            },
        }),
        studentById: builder.query<studentByIdResponse, string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}`,
                method: "GET"
            }),
            providesTags: ["student"],
        }),
        // GET /students/{id}/groups — every group membership the student has
        // (currently studying, frozen, or trial), used by Student Profile's
        // Groups tab. This is distinct from GET /students (list) and GET
        // /students/{id} (StudentDetail), neither of which include per-group
        // status/course/teacher/dates — those pages previously fell back to
        // unrelated mock data for this.
        // GET /students/{id}/for-edit — every personal/contact field of the
        // student plus branch ids; used by the profile card and the edit forms.
        studentForEdit: builder.query<studentForEditResponse, string>({
            query: (id) => ({ url: `${PATHS.STUDENTS}/${id}/for-edit`, method: "GET" }),
            transformResponse: (response: unknown) => ({ success: true, data: normalizeStudentForEdit(response) }),
            providesTags: ["student"],
        }),
        studentGroupMemberships: builder.query<StudentGroupMembership[], string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}/groups`,
                method: "GET",
            }),
            transformResponse: (response: StudentGroupMembershipsResponse) =>
                (Array.isArray(response?.data) ? response.data : []).map((m) => ({ ...m, debt: readGroupDebtAmount(m) })),
            providesTags: ["student", "studentGroup"],
        }),
        createStudent: builder.mutation<StudentResponse, CreateStudentRequest>({
            query: (data) => {
                const formData = new FormData();
                appendStudentFormData(formData, data);
                return {
                    url: PATHS.STUDENTS,
                    method: "POST",
                    body: formData,
                };
            },
            invalidatesTags: ["student"],
        }),
        updateStudent: builder.mutation<StudentResponse, UpdateStudentRequest>({
            query: ({ id, ...data }) => {
                const formData = new FormData();
                appendStudentFormData(formData, data);
                return {
                    url: `${PATHS.STUDENTS}/${id}`,
                    method: "PATCH",
                    body: formData,
                };
            },
            invalidatesTags: ["student"],
        }),
        // DELETE /students/{id} — Swagger: "Talabani tizimdan xavfsiz tarzda
        // butunlay o'chiradi. Agar talabaning faol guruhlari mavjud bo'lsa
        // xatolik qaytaradi." i.e. permanent delete; the backend itself
        // rejects it while the student still has active group memberships.
        // Distinct from toggleStudentStatus below, which archives (INACTIVE)
        // without deleting anything.
        deleteStudent: builder.mutation<DeleteStudentResponse, string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}`,
                method: "DELETE",
            }),
            // Also drops the student out of the Archive page (GET /archives)
            // whenever a permanent delete is issued directly from there, and
            // out of every group roster / membership list that still showed them.
            invalidatesTags: ["student", "archive", "group", "studentGroup"],
        }),
        toggleStudentStatus: builder.mutation<ToggleStudentStatusResponse, string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}/toggle-status`,
                method: "PATCH",
            }),
            // Flipping status moves the student between the Students list and
            // the Archive page — both must refetch, not just "student". An
            // archive also ends the student's group memberships server-side,
            // so group rosters (studentGroup/group) refetch too.
            invalidatesTags: ["student", "archive", "studentGroup", "group"],
        }),
        transferStudentBranch: builder.mutation<TransferStudentBranchResponse, TransferStudentBranchRequest>({
            query: ({ id, newBranchId, reason, paymentEndDate }) => ({
                url: `${PATHS.STUDENTS}/${id}/transfer-branch`,
                method: "POST",
                body: { newBranchId, ...(reason ? { reason } : {}), ...(paymentEndDate ? { paymentEndDate } : {}) },
            }),
            // A failed transfer is always logged with the HTTP status and the
            // backend's body, so "branch transfer doesn't work" can be answered
            // from the console without guessing.
            onQueryStarted: async ({ id, newBranchId, reason, paymentEndDate }, { queryFulfilled }) => {
                try {
                    await queryFulfilled;
                } catch (e) {
                    const rejection = e as { error?: { status?: unknown; data?: unknown } };
                    console.error("[transferStudentBranch] FAILED", {
                        url: `${PATHS.STUDENTS}/${id}/transfer-branch`,
                        body: { newBranchId, reason, paymentEndDate },
                        status: rejection.error?.status,
                        response: rejection.error?.data ?? rejection.error,
                    });
                }
            },
            // Per this endpoint's own doc comment above (TransferStudentBranchRequest
            // in types.d.ts), the backend ends the student's group memberships in
            // the old branch as part of this call — invalidating only "student"
            // left SingleGroup's own roster (useGroupByIdQuery/useStudentGroupsQuery,
            // tagged "group"/"studentGroup") stale, so the student kept showing in
            // their old group's page until an unrelated refetch happened to occur.
            invalidatesTags: ["student", "group", "studentGroup"],
        }),
        // POST /students/{id}/status — sets the student's account-wide status
        // (ACTIVE/INACTIVE/FROZEN/DEBTOR) and records `reason` to their
        // history, application/json body. Used instead of the blind
        // toggleStudentStatus whenever a reason needs to be attached (e.g.
        // SingleGroup's "remove student" dialog archiving them with the
        // selected reason/comment).
        updateStudentStatus: builder.mutation<UpdateStudentStatusResponse, UpdateStudentStatusRequest>({
            query: ({ id, ...data }) => ({
                url: `${PATHS.STUDENTS}/${id}/status`,
                method: "POST",
                body: data,
            }),
            // "studentGroup"/"group": archiving (INACTIVE) also drops the
            // student out of every group roster (SingleGroup, Groups list).
            invalidatesTags: ["student", "archive", "studentGroup", "group"],
        }),
        // POST /students/{id}/write-off — PROPOSED endpoint (see
        // WriteOffStudentRequest in types.d.ts): cancels part of the student's
        // debt with a mandatory reason, no cash movement. Until the backend
        // ships it this surfaces the server's error to the caller.
        writeOffStudent: builder.mutation<WriteOffStudentResponse, WriteOffStudentRequest>({
            query: ({ id, ...data }) => ({
                url: `${PATHS.STUDENTS}/${id}/write-off`,
                method: "POST",
                body: data,
            }),
            invalidatesTags: ["student", "payment", "group", "studentGroup"],
        }),
        studentComments: builder.query<StudentComment[], string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}/comments`,
                method: "GET",
            }),
            transformResponse: (response: unknown) => normalizeStudentComments((response as { data?: unknown })?.data ?? response),
            providesTags: ["student", "studentComment"],
        }),
        // POST /students/{id}/comments — JSON body, not multipart (see
        // CreateStudentCommentRequest's doc comment).
        createStudentComment: builder.mutation<CreateStudentCommentResponse, CreateStudentCommentRequest>({
            query: ({ id, comment }) => ({
                url: `${PATHS.STUDENTS}/${id}/comments`,
                method: "POST",
                body: { comment },
            }),
            // Only the comment list (and the history timeline) change. Invalidating
            // "student" made a profile, or the group page's 100-student list, read
            // the student, their payments, groups and finance history again to add
            // one note.
            invalidatesTags: ["studentComment"],
        }),
        studentHistory: builder.query<StudentHistoryEntry[], string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}/history`,
                method: "GET",
            }),
            transformResponse: (response: unknown) => normalizeStudentHistory((response as { data?: unknown })?.data ?? response),
            // The timeline records group joins/removals too, so a membership
            // change refreshes it like a profile change does, and a new note.
            providesTags: ["student", "studentGroup", "studentComment"],
        }),
        studentSmsHistory: builder.query<StudentSmsEntry[], StudentSmsHistoryRequest>({
            query: ({ id, ...args }) => {
                const params = new URLSearchParams();
                if (args.search) params.set("search", args.search);
                if (args.status) params.set("status", args.status);
                if (args.page) params.set("page", String(args.page));
                if (args.limit) params.set("limit", String(args.limit));
                if (args.branchId) params.set("branchId", args.branchId);
                return {
                    url: `${PATHS.STUDENTS}/${id}/sms-history?${params.toString()}`,
                    method: "GET",
                };
            },
            transformResponse: (response: unknown) => normalizeStudentSmsHistory((response as { data?: unknown })?.data ?? response),
            // "smsHistory": what sendSmsToStudents invalidates (see smsApi).
            providesTags: ["student", "smsHistory"],
        }),
        // GET /students/{id}/payments — the student's own payment registry
        // plus totals (totalPaid/totalCharged/balance/totalDebt), scoped
        // server-side by id rather than the name-search this app previously
        // had to do against the whole-branch GET /finance/payments registry.
        studentPayments: builder.query<StudentPaymentsResult, StudentPaymentsRequest>({
            query: ({ id, ...args }) => {
                const params = new URLSearchParams();
                if (args.page) params.set("page", String(args.page));
                if (args.limit) params.set("limit", String(args.limit));
                if (args.groupId) params.set("groupId", args.groupId);
                if (args.paymentMethodId) params.set("paymentMethodId", args.paymentMethodId);
                if (args.status) params.set("status", args.status);
                if (args.startDate) params.set("startDate", args.startDate);
                if (args.endDate) params.set("endDate", args.endDate);
                return {
                    url: `${PATHS.STUDENTS}/${id}/payments?${params.toString()}`,
                    method: "GET",
                };
            },
            transformResponse: (response: unknown) => normalizeStudentPayments(response),
            providesTags: ["student", "payment"],
        }),
        studentFinanceHistory: builder.query<StudentFinanceHistoryEntry[], string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}/finance-history`,
                method: "GET",
            }),
            transformResponse: (response: unknown) => normalizeStudentFinanceHistory((response as { data?: unknown })?.data ?? response),
            providesTags: ["student", "payment"],
        }),
        // GET /students/{id}/attendance-report — the student's central
        // attendance stats across ALL groups (attended / excused / unexcused).
        studentAttendanceReport: builder.query<StudentAttendanceReport, string>({
            query: (id) => ({
                url: `${PATHS.STUDENTS}/${id}/attendance-report`,
                method: "GET",
            }),
            transformResponse: (response: unknown) => normalizeStudentAttendanceReport(response),
            providesTags: ["student", "attendance"],
        }),
    })
})

export const {
    useAllStudentsQuery,
    useLazyAllStudentsQuery,
    useLazyStudentsExcelQuery,
    useStudentByIdQuery,
    useStudentForEditQuery,
    useLazyStudentByIdQuery,
    useStudentGroupMembershipsQuery,
    useCreateStudentMutation,
    useUpdateStudentMutation,
    useDeleteStudentMutation,
    useToggleStudentStatusMutation,
    useTransferStudentBranchMutation,
    useUpdateStudentStatusMutation,
    useWriteOffStudentMutation,
    useStudentCommentsQuery,
    useCreateStudentCommentMutation,
    useStudentHistoryQuery,
    useStudentSmsHistoryQuery,
    useStudentPaymentsQuery,
    useStudentFinanceHistoryQuery,
    useStudentAttendanceReportQuery,
} = studentsApi;
