import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { BsCashStack } from "react-icons/bs";
import { FiMail, FiAlertCircle, FiDownload, FiFileText, FiEdit2, FiSliders } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import {
  CircularProgress, IconButton, Tooltip,
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField,
} from "@mui/material";

// Reuse the SAME SMS drawer/modal used on the Students page
import { SendSmsModal } from "../../../../components/SendSmsModal";
import { DebtorReceiptModal } from "../../../../components/DebtorReceiptModal";
import { useDebtorsRangeQuery, useLazyDebtorsExcelQuery, useUpdateDebtMutation } from "../../../../app/api/financeApi";
import type { DebtorRow } from "../../../../app/api/financeApi/types";
import { useToast } from "../../../../Context/ToastContext";
import { extractApiError } from "../../../../utils/extractApiError";
import { DatePickerField } from "../../../SingleGroup/DatePickerField";
import { formatUZS, submitOnEnter } from "../../../../utils";
import { useDebtorBalances } from "../../../../hooks/useDebtorBalances";
import { useStudentBalances } from "../../../../hooks/useStudentBalances";
import type { RootState } from "../../../../app/store";
import { useBranch } from "../../../../Context/BranchContext";
import { downloadExcelBlob } from "../../../../utils/downloadExcel";
import { usePersistedState } from "../../../../hooks/usePersistedState";
import { MoneyInput } from "../../../../components/MoneyInput";
import {
  EMPTY_FILTERS, filterDebtors, groupOptionsOf, listedDebtOf, orderedDebtRange, serverArgsOf, withinDebtRange,
  type DebtorFilters, type DebtorSearchBy, type DebtorStatusFilter,
} from "./clientFilters";

const PAGE_SIZE_OPTIONS = [20, 25, 50];

export const Debtors = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();
  const branchId = useSelector((s: RootState) => s.branch.selectedBranchId);
  const { branchLabel } = useBranch();

  // Draft inputs — only committed on "Filter" click (v2: the filters are one object now)
  const [draft, setDraft] = usePersistedState<DebtorFilters>("debtors:v2:draft", EMPTY_FILTERS);
  const [applied, setApplied] = usePersistedState<DebtorFilters>("debtors:v2:applied", EMPTY_FILTERS);
  const [page, setPage] = usePersistedState("debtors:v2:page", 1);
  const [limit, setLimit] = usePersistedState("debtors:v2:limit", 20);
  const [showFilters, setShowFilters] = useState(true);
  const setField = <K extends keyof DebtorFilters>(key: K, value: DebtorFilters[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const [selected, setSelected] = useState<string[]>([]); // uid based
  // DebtorRow.id (the row/uid key `selected` above tracks) is a different
  // value from DebtorRow.studentId (what POST /sms/send/students actually
  // needs) — and `selected` persists across pagination while `rows` only
  // ever holds the current page, so the studentId has to be captured at
  // select-time into this parallel map rather than re-derived from `rows`
  // when the SMS drawer opens (a debtor selected on an earlier page would
  // otherwise silently drop out of the send).
  const [selectedStudentIds, setSelectedStudentIds] = useState<Record<string, string>>({});
  const [sendSmsOpen, setSendSmsOpen] = useState(false);
  const [receiptStudentId, setReceiptStudentId] = useState<string | null>(null);

  // PATCH /finance/debt/{studentId}/{groupId} — edit a debtor's custom
  // debt/group price. DebtorRow only carries one groupId even when a
  // student is enrolled in several groups (see normalizeDebtorRow's own
  // comment on that), so this targets whichever group the row shows.
  const [debtEditTarget, setDebtEditTarget] = useState<DebtorRow | null>(null);
  const [debtAmount, setDebtAmount] = useState("");
  const [debtReason, setDebtReason] = useState("");
  const [debtEditError, setDebtEditError] = useState<string | null>(null);
  const [updateDebt, { isLoading: isSavingDebt }] = useUpdateDebtMutation();

  const openDebtEdit = (d: DebtorRow) => {
    setDebtEditTarget(d);
    setDebtAmount(String(d.balance ?? 0));
    setDebtReason("");
    setDebtEditError(null);
  };

  const closeDebtEdit = () => {
    setDebtEditTarget(null);
    setDebtAmount("");
    setDebtReason("");
    setDebtEditError(null);
  };

  const confirmDebtEdit = async () => {
    if (!debtEditTarget?.studentId || !debtEditTarget.groupId) return;
    if (!debtAmount || Number.isNaN(Number(debtAmount))) {
      setDebtEditError(t("finance.debtors.editDebt.errors.amount"));
      return;
    }
    setDebtEditError(null);
    try {
      await updateDebt({
        studentId: debtEditTarget.studentId,
        groupId: debtEditTarget.groupId,
        amount: Number(debtAmount),
        reason: debtReason.trim() || undefined,
      }).unwrap();
      toast.success(t("finance.debtors.editDebt.toast.updated"));
      closeDebtEdit();
    } catch (err) {
      setDebtEditError(extractApiError(err) || t("finance.debtors.editDebt.errors.save"));
    }
  };

  // The backend narrows by the search text, the dates and the branch; the page loads
  // every debtor for those and applies the rest (status, group, debt amount) itself,
  // then pages the result.
  const serverArgs = useMemo(() => serverArgsOf(applied, branchId), [applied, branchId]);
  const { data, isLoading, isFetching, isError, refetch } = useDebtorsRangeQuery(serverArgs);
  const [fetchDebtorsExcel, { isFetching: isExporting }] = useLazyDebtorsExcelQuery();

  const allRows = useMemo(() => data?.rows ?? [], [data]);
  const groupOptions = useMemo(() => groupOptionsOf(allRows), [allRows]);
  const filteredRows = useMemo(() => filterDebtors(allRows, applied), [allRows, applied]);

  const total = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filteredRows.slice((currentPage - 1) * limit, currentPage * limit),
    [filteredRows, currentPage, limit]
  );

  // The amount owed is the student's own balance (GET /students/{id}.balance —
  // exactly what the student profile shows), not the debtors endpoint's
  // separately computed figure, so this page can never disagree with the
  // profile. Rows whose real balance turns out not to be a debt are dropped, and
  // so are rows whose own debt falls outside the debt amount asked for (the
  // filter itself works on the figure the list states, which can differ).
  // The balances come in bulk - ONE list of the students GET /students calls debtors, not
  // one GET /students/{id} per row on screen (20-50 requests a page turn). Whoever is
  // not in that list (a positive balance, an archived student, or the list failed) is
  // read the old way, by id; `data` is the refresh key: the list is reloaded after a
  // payment or a debt edit, and the balances read one by one before it are read again.
  const bulk = useDebtorBalances({ branchId: branchId ?? undefined, skip: !data });
  const pageStudentIds = pageRows.map((d) => d.studentId ?? "");
  const notInBulk = bulk.settled ? pageStudentIds.filter((id) => id && !(id in bulk.balances)) : [];
  const readOneByOne = useStudentBalances(notInBulk, !bulk.settled, data);
  const ownBalances = useMemo(() => ({ ...readOneByOne, ...bulk.balances }), [readOneByOne, bulk.balances]);
  const debtOf = (d: DebtorRow) => {
    const own = d.studentId ? ownBalances[d.studentId] : undefined;
    return own !== undefined ? Math.max(0, -own) : listedDebtOf(d);
  };
  const rows = useMemo(
    () =>
      pageRows.filter((d) => {
        const own = d.studentId ? ownBalances[d.studentId] : undefined;
        if (own !== undefined && own >= 0) return false;
        const debt = own !== undefined ? -own : listedDebtOf(d);
        return withinDebtRange(debt, applied.debtFrom, applied.debtTo);
      }),
    [pageRows, ownBalances, applied.debtFrom, applied.debtTo]
  );
  // The total of what the filters let through: the list's own figures, or - when every
  // debtor fits on this page and all their balances have arrived - the real sum.
  const allOwnLoaded = pageRows.length > 0 && pageRows.every((d) => !d.studentId || ownBalances[d.studentId] !== undefined);
  const filteredTotalDebt =
    allOwnLoaded && pageRows.length === total
      ? rows.reduce((sum, d) => sum + debtOf(d), 0)
      : filteredRows.reduce((sum, d) => sum + listedDebtOf(d), 0);

  // Excel is generated by the backend from the filters it knows (search, dates, branch);
  // when the group, debt amount or search-by filters applied on this side leave rows out,
  // the file would contain rows that are not on screen, so the export is refused instead.
  // (Status is not counted: the file lists whoever the backend lists, archived or not.)
  const exportBlocked = useMemo(
    () => filterDebtors(allRows, { ...applied, status: "all" }).length !== allRows.length,
    [allRows, applied]
  );

  const handleExportExcel = async () => {
    try {
      // The export always covers every matching row, not just the page on screen.
      const blob = await fetchDebtorsExcel({ ...serverArgs, page: 1, limit: 3000 }).unwrap();
      downloadExcelBlob(blob, "debtors", branchLabel);
    } catch {
      toast.error(t("finance.debtors.exportError"));
    }
  };

  const applyFilters = () => {
    // "From" above "to" is the same range the wrong way round: put it right in the form too.
    const next = orderedDebtRange(draft);
    setDraft(next);
    setApplied(next);
    setPage(1);
  };

  const resetFilters = () => {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  };

  const changePageSize = (size: number) => {
    setLimit(size);
    setPage(1);
  };
  const goToPage = (next: number) => setPage(next);

  const allChecked = rows.length > 0 && rows.every((d) => selected.includes(d.id));
  const toggleAll = () => {
    if (allChecked) {
      setSelected((s) => s.filter((id) => !rows.find((d) => d.id === id)));
      setSelectedStudentIds((m) => {
        const next = { ...m };
        rows.forEach((d) => { delete next[d.id]; });
        return next;
      });
    } else {
      setSelected((s) => [...new Set([...s, ...rows.map((d) => d.id)])]);
      setSelectedStudentIds((m) => {
        const next = { ...m };
        rows.forEach((d) => { if (d.studentId) next[d.id] = d.studentId; });
        return next;
      });
    }
  };
  const toggleOne = (id: string) => {
    setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
    setSelectedStudentIds((m) => {
      if (selected.includes(id)) {
        const next = { ...m };
        delete next[id];
        return next;
      }
      const row = rows.find((d) => d.id === id);
      return row?.studentId ? { ...m, [id]: row.studentId } : m;
    });
  };

  const goToStudent = (studentId: string | null) => {
    if (studentId) navigate(`/students/${studentId}`);
  };

  const labelCls = "text-xs text-gray-500 dark:text-gray-400 mb-1 block";
  const inputCls =
    "border border-gray-300 dark:border-gray-700 rounded px-3 py-1.5 text-sm bg-white dark:bg-[var(--color-surface)] text-gray-800 dark:text-gray-200 focus:outline-none focus:border-blue-400 w-full";

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-[var(--color-bg-page)] p-6 font-sans">
      {/* Title */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-gray-100">{t("finance.debtors.title")}</h1>
          <span className="text-sm text-gray-500 dark:text-gray-400">{isLoading ? "…" : t("finance.debtors.quantity", { count: total })}</span>
        </div>
        <Tooltip title={exportBlocked ? t("finance.debtors.exportFilteredHint") : t("finance.debtors.exportExcel")} placement="top" arrow>
          <span>
            <IconButton size="small" onClick={handleExportExcel} disabled={isExporting || exportBlocked}>
              {isExporting ? <CircularProgress size={16} /> : <FiDownload />}
            </IconButton>
          </span>
        </Tooltip>
      </div>

      {/* Summary card — real full-dataset total for the current filters
          (GET /finance/debtors/total), not just the current page's sum */}
      <div className="bg-white dark:bg-[var(--color-surface)] border border-gray-200 dark:border-gray-700 rounded-lg px-6 py-4 flex items-center justify-between mb-5 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-1 h-7 bg-blue-500 rounded-full mr-1" />
          <span className="text-gray-700 dark:text-gray-200 font-medium">
            {t("finance.debtors.summary.total")} {isLoading ? "…" : formatUZS(filteredTotalDebt)}
          </span>
        </div>
        <BsCashStack className="text-blue-400 text-2xl" />
      </div>

      {/* Filter panel: the search text, dates and branch go to GET /finance/debtors; which
          field the text is looked for in, status, group and debt amount narrow the complete
          list on this side (see clientFilters.ts). Submitted with the button or Enter. */}
      {showFilters && (
        <form
          onSubmit={(e) => { e.preventDefault(); applyFilters(); }}
          className="bg-white dark:bg-[var(--color-surface)] border border-gray-200 dark:border-gray-700 rounded-lg px-5 py-4 mb-4 shadow-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 items-end gap-x-4 gap-y-3">
            <div className="min-w-0 lg:col-span-4">
              <label className={labelCls}>{t("finance.debtors.filters.search")}</label>
              <div className="flex">
                <select
                  aria-label={t("finance.debtors.filters.searchBy")}
                  className={`${inputCls} !w-[150px] shrink-0 !rounded-r-none cursor-pointer`}
                  value={draft.searchBy}
                  onChange={(e) => setField("searchBy", e.target.value as DebtorSearchBy)}
                >
                  <option value="both">{t("finance.debtors.filters.searchByBoth")}</option>
                  <option value="name">{t("finance.debtors.filters.searchByName")}</option>
                  <option value="phone">{t("finance.debtors.filters.searchByPhone")}</option>
                </select>
                <input
                  type="text"
                  className={`${inputCls} min-w-0 !rounded-l-none border-l-0`}
                  value={draft.search}
                  onChange={(e) => setField("search", e.target.value)}
                  placeholder={t("finance.debtors.filters.searchPlaceholder")}
                />
              </div>
            </div>
            <div className="min-w-0 lg:col-span-2">
              <label className={labelCls}>{t("finance.debtors.filters.status")}</label>
              <select
                className={`${inputCls} cursor-pointer`}
                value={draft.status}
                onChange={(e) => setField("status", e.target.value as DebtorStatusFilter)}
              >
                <option value="active">{t("finance.debtors.filters.statusActive")}</option>
                <option value="archived">{t("finance.debtors.filters.statusArchived")}</option>
                <option value="all">{t("finance.debtors.filters.statusAll")}</option>
              </select>
            </div>
            <div className="min-w-0 lg:col-span-2">
              <label className={labelCls}>{t("finance.debtors.filters.group")}</label>
              <select
                className={`${inputCls} cursor-pointer`}
                value={draft.groupId}
                onChange={(e) => setField("groupId", e.target.value)}
              >
                <option value="">{t("finance.debtors.filters.allGroups")}</option>
                {groupOptions.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div className="min-w-0 lg:col-span-2">
              <label className={labelCls}>{t("finance.debtors.filters.debtAmountFrom")}</label>
              <MoneyInput
                className={inputCls}
                value={draft.debtFrom}
                onChange={(v) => setField("debtFrom", v)}
                placeholder={t("finance.debtors.filters.amountPlaceholder")}
              />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <label className={labelCls}>{t("finance.debtors.filters.debtAmountTo")}</label>
              <MoneyInput
                className={inputCls}
                value={draft.debtTo}
                onChange={(v) => setField("debtTo", v)}
                placeholder={t("finance.debtors.filters.amountPlaceholder")}
              />
            </div>

            <div className="min-w-0 lg:col-span-2">
              <label className={labelCls}>{t("finance.debtors.filters.dateFrom")}</label>
              <DatePickerField value={draft.startDate} onChange={(v) => setField("startDate", v)} placeholder={t("finance.debtors.filters.noDateSelected")} />
            </div>
            <div className="min-w-0 lg:col-span-2">
              <label className={labelCls}>{t("finance.debtors.filters.dateTo")}</label>
              <DatePickerField value={draft.endDate} onChange={(v) => setField("endDate", v)} placeholder={t("finance.debtors.filters.noDateSelected")} />
            </div>
            <div className="flex items-center gap-3 lg:col-span-4">
              <button
                type="submit"
                className="bg-blue-700 hover:bg-blue-800 text-white rounded-full px-6 py-1.5 text-sm font-medium transition-colors"
              >
                {t("finance.debtors.filters.filter")}
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded px-2 py-1.5 text-sm text-gray-500 dark:text-gray-400 transition-colors hover:text-gray-800 dark:hover:text-gray-100"
              >
                {t("finance.debtors.filters.reset")}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Table toolbar */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 dark:text-gray-400">{t("finance.debtors.table.rowsPerPage")}</span>
          <select
            className="border border-gray-300 dark:border-gray-700 rounded px-2 py-1 text-sm bg-white dark:bg-[var(--color-surface)] text-gray-800 dark:text-gray-200 focus:outline-none"
            value={limit}
            onChange={(e) => changePageSize(Number(e.target.value))}
          >
            {PAGE_SIZE_OPTIONS.map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
        {/* Shows / hides the filters above (shown by default). */}
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[var(--color-surface)] px-4 text-[13px] text-gray-700 dark:text-gray-200 shadow-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-800"
        >
          <FiSliders size={14} /> {t("finance.debtors.table.filtersButton")}
        </button>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[var(--color-surface)] border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm overflow-x-auto">
        <table className="min-w-[760px] w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[var(--color-surface-alt)]">
              <th className="px-4 py-3 w-8">
                <input type="checkbox" checked={allChecked} onChange={toggleAll} className="rounded accent-blue-600" />
              </th>
              <th className="px-3 py-3 text-left text-gray-500 dark:text-gray-400 font-medium w-8">#</th>
              <th className="px-3 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">{t("finance.debtors.table.name")}</th>
              <th className="px-3 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">{t("finance.debtors.table.phone")}</th>
              <th className="px-3 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">{t("finance.debtors.table.balance")}</th>
              <th className="px-3 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">{t("finance.debtors.table.group")}</th>
              <th className="px-3 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">{t("finance.debtors.table.status")}</th>
              <th className="px-3 py-3 w-8" />
              <th className="px-3 py-3 w-8" />
              <th className="px-3 py-3 w-8">
                <button
                  type="button"
                  title={selected.length > 0 ? t("finance.debtors.table.sendSmsSelected") : t("finance.debtors.table.selectToSendSms")}
                  onClick={() => { if (selected.length > 0) setSendSmsOpen(true); }}
                  className="inline-flex items-center justify-center disabled:opacity-40"
                  disabled={selected.length === 0}
                >
                  <FiMail size={15} className={selected.length > 0 ? "text-yellow-500" : "text-gray-300 dark:text-gray-600"} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={10} className="text-center py-10">
                  <CircularProgress size={22} />
                </td>
              </tr>
            ) : isError ? (
              <tr>
                <td colSpan={10} className="text-center py-10">
                  <div className="flex flex-col items-center gap-2 text-gray-500 dark:text-gray-400">
                    <FiAlertCircle size={20} className="text-red-400" />
                    <span className="text-sm">{t("finance.debtors.table.loadError")}</span>
                    <button onClick={() => refetch()} className="px-4 py-1.5 text-xs font-medium border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-800">
                      {t("finance.debtors.table.retry")}
                    </button>
                  </div>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="text-center py-10 text-gray-400 dark:text-gray-500">{t("finance.debtors.table.noData")}</td>
              </tr>
            ) : (
              rows.map((d, i) => (
                <tr
                  key={d.id}
                  onClick={() => goToStudent(d.studentId)}
                  className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                  style={{ opacity: isFetching ? 0.6 : 1 }}
                >
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selected.includes(d.id)}
                      onChange={() => toggleOne(d.id)}
                      className="rounded accent-blue-600"
                    />
                  </td>
                  <td className="px-3 py-3 text-gray-500 dark:text-gray-400 text-xs">{(currentPage - 1) * limit + i + 1}.</td>
                  <td className="px-3 py-3 font-medium text-gray-800 dark:text-gray-100 whitespace-nowrap">{d.name || "—"}</td>
                  <td className="px-3 py-3 text-gray-600 dark:text-gray-300 whitespace-nowrap">{d.phone || "—"}</td>
                  <td className="px-3 py-3 text-gray-700 dark:text-gray-200 whitespace-nowrap">{formatUZS(debtOf(d))}</td>
                  <td className="px-3 py-3 text-gray-600 dark:text-gray-300 whitespace-nowrap">{d.groupName || "—"}</td>
                  <td className="px-3 py-3 text-gray-600 dark:text-gray-300 whitespace-nowrap">{d.status || "—"}</td>
                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    {d.studentId && (
                      <Tooltip title={t("finance.debtors.table.receipt")} placement="top" arrow>
                        <IconButton size="small" onClick={() => setReceiptStudentId(d.studentId)}>
                          <FiFileText size={14} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </td>
                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    {d.studentId && d.groupId && (
                      <Tooltip title={t("finance.debtors.table.editDebt")} placement="top" arrow>
                        <IconButton size="small" onClick={() => openDebtEdit(d)}>
                          <FiEdit2 size={13} />
                        </IconButton>
                      </Tooltip>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {!isLoading && !isError && total > 0 && (
        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-gray-500 dark:text-gray-400">
            {(currentPage - 1) * limit + 1}–{Math.min(currentPage * limit, total)} {t("finance.debtors.pagination.of")} {total}
          </span>
          <div className="flex items-center gap-1">
            <button onClick={() => goToPage(1)} disabled={currentPage === 1}
              className="px-2 py-1 rounded text-sm border border-gray-300 dark:border-gray-700 bg-white dark:bg-[var(--color-surface)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">«</button>
            <button onClick={() => goToPage(Math.max(1, currentPage - 1))} disabled={currentPage === 1}
              className="px-3 py-1 rounded text-sm border border-gray-300 dark:border-gray-700 bg-white dark:bg-[var(--color-surface)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">‹</button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
              let p: number;
              if (totalPages <= 5) p = idx + 1;
              else if (currentPage <= 3) p = idx + 1;
              else if (currentPage >= totalPages - 2) p = totalPages - 4 + idx;
              else p = currentPage - 2 + idx;
              return (
                <button key={p} onClick={() => goToPage(p)}
                  className={`px-3 py-1 rounded text-sm border transition-colors ${
                    currentPage === p
                      ? "bg-blue-700 border-blue-700 text-white"
                      : "border-gray-300 dark:border-gray-700 bg-white dark:bg-[var(--color-surface)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
                  }`}>
                  {p}
                </button>
              );
            })}
            <button onClick={() => goToPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage === totalPages}
              className="px-3 py-1 rounded text-sm border border-gray-300 dark:border-gray-700 bg-white dark:bg-[var(--color-surface)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">›</button>
            <button onClick={() => goToPage(totalPages)} disabled={currentPage === totalPages}
              className="px-2 py-1 rounded text-sm border border-gray-300 dark:border-gray-700 bg-white dark:bg-[var(--color-surface)] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">»</button>
          </div>
        </div>
      )}

      {/* SMS drawer/modal — reused from the Students page */}
      <SendSmsModal
        open={sendSmsOpen}
        onClose={() => setSendSmsOpen(false)}
        studentIds={selected.map((id) => selectedStudentIds[id]).filter((v): v is string => Boolean(v))}
      />

      <DebtorReceiptModal
        open={!!receiptStudentId}
        onClose={() => setReceiptStudentId(null)}
        studentId={receiptStudentId}
      />

      {/* Edit debt (real: PATCH /finance/debt/{studentId}/{groupId}) */}
      <Dialog open={!!debtEditTarget} onClose={closeDebtEdit} onKeyDown={submitOnEnter(confirmDebtEdit, isSavingDebt)} PaperProps={{ sx: { borderRadius: "14px", width: 380 } }}>
        <DialogTitle sx={{ fontWeight: 600 }}>{t("finance.debtors.editDebt.title")}</DialogTitle>
        <DialogContent>
          <div className="text-sm text-gray-600 dark:text-gray-300 mb-4">
            {debtEditTarget?.name} — {debtEditTarget?.groupName}
          </div>
          <TextField
            fullWidth
            size="small"
            type="number"
            label={t("finance.debtors.editDebt.amount")}
            value={debtAmount}
            onChange={(e) => setDebtAmount(e.target.value)}
            sx={{ mb: 2 }}
          />
          <TextField
            fullWidth
            size="small"
            multiline
            minRows={2}
            label={t("finance.debtors.editDebt.reason")}
            value={debtReason}
            onChange={(e) => setDebtReason(e.target.value)}
          />
          {debtEditError && <div className="mt-3 text-sm text-red-500">{debtEditError}</div>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button onClick={closeDebtEdit} disabled={isSavingDebt} sx={{ textTransform: "none" }}>
            {t("finance.debtors.editDebt.cancel")}
          </Button>
          <Button onClick={confirmDebtEdit} disabled={isSavingDebt} variant="contained" sx={{ textTransform: "none" }}>
            {isSavingDebt ? "…" : t("finance.debtors.editDebt.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};
