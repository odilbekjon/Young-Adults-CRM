import { useEffect, useMemo, useState } from "react";
import { useAllStudentsQuery, useLazyAllStudentsQuery } from "../app/api/studentsApi";

const PAGE_LIMIT = 1000;
// A safety valve, not a real limit (10 000 debtors).
const MAX_PAGES = 10;

// The balance of every student GET /students calls a debtor (`financeStatus=DEBTOR`),
// in ONE request instead of one GET /students/{id} per row on screen. The list row
// carries the same `balance` the student profile shows (the Students page's balance
// column is keyed off it too).
//
// The list is paged, so the later pages are read as well, one at a time. `settled` is
// true once the answer is in - or has failed: a caller then asks for the balance of
// whoever is not in `balances` the old way (a debtor of the finance list that this
// endpoint does not call one - a positive balance, an archived student - or the whole
// list when the request failed), so nothing is ever shown wrong because of this list.
export const useDebtorBalances = (
  { branchId, skip = false }: { branchId?: string; skip?: boolean } = {},
): { balances: Record<string, number>; settled: boolean } => {
  const first = useAllStudentsQuery(
    { page: 1, limit: PAGE_LIMIT, financeStatus: "DEBTOR", branchId },
    { skip },
  );
  const [fetchPage] = useLazyAllStudentsQuery();
  const [more, setMore] = useState<{ key: string; balances: Record<string, number> } | null>(null);

  const totalPages = first.data?.meta?.totalPages ?? 1;
  const key = `${branchId ?? ""}|${totalPages}`;

  useEffect(() => {
    if (!first.data || totalPages <= 1) return;
    let cancelled = false;
    (async () => {
      const balances: Record<string, number> = {};
      for (let page = 2; page <= Math.min(totalPages, MAX_PAGES); page += 1) {
        try {
          // A cached page is used as it is instead of being downloaded again.
          const res = await fetchPage({ page, limit: PAGE_LIMIT, financeStatus: "DEBTOR", branchId }, true).unwrap();
          Object.assign(balances, balancesOf(res.data));
        } catch {
          break; // the pages read so far still count; the rest is asked for one by one
        }
      }
      if (!cancelled) setMore({ key, balances });
    })();
    return () => { cancelled = true; };
  }, [first.data, totalPages, branchId, key, fetchPage]);

  const balances = useMemo(
    () => ({ ...balancesOf(first.data?.data), ...(more?.key === key ? more.balances : {}) }),
    [first.data, more, key],
  );
  const walking = Boolean(first.data) && totalPages > 1 && more?.key !== key;
  const settled = !skip && !first.isLoading && !walking;
  return { balances, settled };
};

const balancesOf = (rows: Array<{ id: string; balance: number }> | undefined): Record<string, number> => {
  const out: Record<string, number> = {};
  (rows ?? []).forEach((row) => {
    if (row.id && typeof row.balance === "number" && Number.isFinite(row.balance)) out[row.id] = row.balance;
  });
  return out;
};
