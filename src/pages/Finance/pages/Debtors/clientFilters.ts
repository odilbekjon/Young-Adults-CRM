import type { DebtorRow, DebtorsRangeQueryArgs } from "../../../../app/api/financeApi/types";
import { compareNames } from "../../../../utils/compareNames";

// What the Debtors filter panel holds. GET /finance/debtors narrows by the search
// text, the dates and the branch only; everything else here (which field the text is
// looked for in, status, group, debt amount) is applied on this side to the complete
// list the page loads (see useDebtorsRangeQuery).

export type DebtorSearchBy = "both" | "name" | "phone";
// "active" = not archived (the page's default), "archived" = archived only.
export type DebtorStatusFilter = "active" | "archived" | "all";

export interface DebtorFilters {
  search: string;
  searchBy: DebtorSearchBy;
  status: DebtorStatusFilter;
  groupId: string;
  // Bare digits ("1500000"), "" = no limit.
  debtFrom: string;
  debtTo: string;
  // YYYY-MM-DD, "" = no limit.
  startDate: string;
  endDate: string;
}

export const EMPTY_FILTERS: DebtorFilters = {
  search: "", searchBy: "both", status: "active", groupId: "", debtFrom: "", debtTo: "", startDate: "", endDate: "",
};

const digitsOf = (value: string): string => value.replace(/\D/g, "");

// What is sent to the backend: the text (a phone number as its digits, so "90 123 45 67"
// finds "+998901234567"), the dates and the branch.
export const serverArgsOf = (filters: DebtorFilters, branchId: string | null): DebtorsRangeQueryArgs => {
  const text = filters.search.trim();
  const search = filters.searchBy === "phone" ? digitsOf(text) : text;
  return {
    search: search || undefined,
    startDate: filters.startDate || undefined,
    endDate: filters.endDate || undefined,
    branchId: branchId ?? undefined,
  };
};

const ARCHIVED_STATUSES = new Set(["INACTIVE", "ARCHIVED", "DELETED"]);

export const isArchivedDebtor = (row: Pick<DebtorRow, "status">): boolean =>
  ARCHIVED_STATUSES.has((row.status ?? "").trim().toUpperCase());

// The debt of a row as the list itself states it (always positive).
export const listedDebtOf = (row: Pick<DebtorRow, "balance">): number => Math.abs(row.balance);

const amountOf = (digits: string): number | null => (digits === "" ? null : Number(digits));

export const withinDebtRange = (debt: number, debtFrom: string, debtTo: string): boolean => {
  const from = amountOf(debtFrom);
  const to = amountOf(debtTo);
  return (from === null || debt >= from) && (to === null || debt <= to);
};

// "From" above "to" is the same range written the wrong way round.
export const orderedDebtRange = (filters: DebtorFilters): DebtorFilters => {
  const from = amountOf(filters.debtFrom);
  const to = amountOf(filters.debtTo);
  return from !== null && to !== null && from > to ? { ...filters, debtFrom: filters.debtTo, debtTo: filters.debtFrom } : filters;
};

// The backend's search already looks in the name and the phone; picking one field
// narrows its answer to the rows that match in that field.
const matchesSearchField = (row: DebtorRow, filters: DebtorFilters): boolean => {
  const text = filters.search.trim().toLowerCase();
  if (!text || filters.searchBy === "both") return true;
  if (filters.searchBy === "name") return row.name.toLowerCase().includes(text);
  const digits = digitsOf(text);
  return digits === "" || digitsOf(row.phone).includes(digits);
};

const inGroup = (row: DebtorRow, groupId: string): boolean =>
  row.groups.some((g) => g.id === groupId) || row.groupId === groupId;

// The rows the filters let through, in the order they came (largest debt first).
export const filterDebtors = (rows: DebtorRow[], filters: DebtorFilters): DebtorRow[] =>
  rows.filter((row) => {
    if (filters.status === "active" && isArchivedDebtor(row)) return false;
    if (filters.status === "archived" && !isArchivedDebtor(row)) return false;
    if (filters.groupId && !inGroup(row, filters.groupId)) return false;
    if (!withinDebtRange(listedDebtOf(row), filters.debtFrom, filters.debtTo)) return false;
    return matchesSearchField(row, filters);
  });

export interface GroupOption {
  id: string;
  name: string;
}

// Every group any of the rows is in, once, A to Z.
export const groupOptionsOf = (rows: DebtorRow[]): GroupOption[] => {
  const byId = new Map<string, GroupOption>();
  rows.forEach((row) => {
    const groups = row.groups.length > 0 ? row.groups : row.groupId ? [{ id: row.groupId, name: row.groupName }] : [];
    groups.forEach((g) => {
      if (g.id && !byId.has(g.id)) byId.set(g.id, { id: g.id, name: g.name.trim() || g.id });
    });
  });
  return [...byId.values()].sort((a, b) => compareNames(a.name, b.name));
};
