import { useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import type { AppDispatch } from "../app/store";
import { studentsApi } from "../app/api/studentsApi";

// The server rejects more than 3 parallel requests to one endpoint (429), so
// balances are requested this many students at a time.
const BALANCE_BATCH_SIZE = 3;

// Student balance as the student profile shows it: GET /students/{id}.balance
// — the single figure the profile badge, the Outstanding-balance card, the
// Students list and the group roster are all keyed off. Other places that
// derive a debt another way (Finance > Debtors) use this to show the very same
// number. Fetches each id once through the shared RTK cache (the profile's own
// query), a few at a time, and returns { [studentId]: balance } as they arrive.
//
// When `ids` change while the reads of the old ones are still going (the Debtors page
// clicked from page 2 to page 5 at once), the old walk stops after the batch in flight:
// its remaining ids are not on screen any more and are asked for only if they come back.
// When `refreshKey` changes (the list the ids come from was reloaded after a payment or
// a debt edit), the balances already read are stale and are read again.
export const useStudentBalances = (ids: string[], skip = false, refreshKey?: unknown): Record<string, number> => {
  const dispatch = useDispatch<AppDispatch>();
  const [balances, setBalances] = useState<Record<string, number>>({});
  const requested = useRef(new Set<string>());
  const refreshed = useRef(refreshKey);
  const mounted = useRef(true);
  const key = [...new Set(ids.filter(Boolean))].sort().join(",");

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (skip || !key) return;
    if (refreshed.current !== refreshKey) {
      refreshed.current = refreshKey;
      requested.current.clear();
    }
    const pending = key.split(",").filter((id) => !requested.current.has(id));
    pending.forEach((id) => requested.current.add(id));
    let superseded = false;

    const run = async () => {
      // Small batches so a 100-row page doesn't fire 100 requests at once.
      for (let i = 0; i < pending.length; i += BALANCE_BATCH_SIZE) {
        if (superseded) {
          // not asked for: let a later visit to these ids ask
          pending.slice(i).forEach((id) => requested.current.delete(id));
          return;
        }
        const batch = pending.slice(i, i + BALANCE_BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (id) => {
            const sub = dispatch(studentsApi.endpoints.studentById.initiate(id));
            try {
              const res = await sub.unwrap();
              return [id, res.data.balance] as const;
            } catch {
              requested.current.delete(id);
              return null;
            } finally {
              sub.unsubscribe();
            }
          })
        );
        if (!mounted.current) return;
        const ok = results.filter((r): r is readonly [string, number] => r !== null && Number.isFinite(r[1]));
        if (ok.length > 0) setBalances((prev) => ({ ...prev, ...Object.fromEntries(ok) }));
      }
    };
    void run();
    return () => { superseded = true; };
    // refreshKey is read when the ids change or when it changes itself
  }, [key, skip, dispatch, refreshKey]);

  return balances;
};
