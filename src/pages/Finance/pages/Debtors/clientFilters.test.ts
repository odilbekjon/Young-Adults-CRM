import { describe, expect, it } from "vitest";
import type { DebtorRow } from "../../../../app/api/financeApi/types";
import {
  EMPTY_FILTERS, filterDebtors, groupOptionsOf, isArchivedDebtor, orderedDebtRange, serverArgsOf, withinDebtRange,
  type DebtorFilters,
} from "./clientFilters";

const row = (id: string, over: Partial<DebtorRow> = {}): DebtorRow => ({
  id, studentId: `s-${id}`, name: `Student ${id}`, phone: "+998901112233", groupId: null, groupName: "", groups: [],
  balance: -100_000, status: "ACTIVE", ...over,
});
const group = (id: string, name: string) => ({ id, name, status: "ACTIVE" });
const filters = (over: Partial<DebtorFilters> = {}): DebtorFilters => ({ ...EMPTY_FILTERS, status: "all", ...over });
const ids = (rows: DebtorRow[]) => rows.map((r) => r.id);

describe("status", () => {
  const rows = [row("a"), row("b", { status: "INACTIVE" }), row("c", { status: null }), row("d", { status: "frozen" }), row("e", { status: " archived " })];

  it("opens on Active (Not archived): everything but the archived", () => {
    expect(EMPTY_FILTERS.status).toBe("active");
    expect(ids(filterDebtors(rows, { ...EMPTY_FILTERS }))).toEqual(["a", "c", "d"]);
  });

  it("Archived lists only the archived (INACTIVE / ARCHIVED, however written)", () => {
    expect(ids(filterDebtors(rows, filters({ status: "archived" })))).toEqual(["b", "e"]);
  });

  it("All leaves nobody out", () => {
    expect(ids(filterDebtors(rows, filters({ status: "all" })))).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("takes a debtor whose status the backend does not send as not archived", () => {
    expect(isArchivedDebtor({ status: null })).toBe(false);
    expect(isArchivedDebtor({ status: "" })).toBe(false);
  });
});

describe("group", () => {
  const rows = [
    row("a", { groups: [group("g1", "IELTS 1"), group("g2", "Kids")], groupId: "g1" }),
    row("b", { groups: [group("g2", "Kids")], groupId: "g2" }),
    row("c", { groups: [], groupId: "g3", groupName: "Math" }),
    row("d"),
  ];

  it("finds a debtor by ANY of their groups, not only the first", () => {
    expect(ids(filterDebtors(rows, filters({ groupId: "g2" })))).toEqual(["a", "b"]);
  });

  it("finds a row that only names one group", () => {
    expect(ids(filterDebtors(rows, filters({ groupId: "g3" })))).toEqual(["c"]);
  });

  it("lets everybody through with no group picked", () => {
    expect(ids(filterDebtors(rows, filters()))).toEqual(["a", "b", "c", "d"]);
  });

  it("offers every group once, A to Z, numbers as numbers", () => {
    const options = groupOptionsOf([
      row("a", { groups: [group("g10", "Group 10"), group("g2", "Group 2")] }),
      row("b", { groups: [group("g2", "Group 2"), group("g1", "alpha")] }),
      row("c", { groups: [], groupId: "g3", groupName: "Beta" }),
      row("d"),
    ]);
    expect(options).toEqual([
      { id: "g1", name: "alpha" }, { id: "g3", name: "Beta" }, { id: "g2", name: "Group 2" }, { id: "g10", name: "Group 10" },
    ]);
  });
});

describe("debt amount", () => {
  const rows = [row("a", { balance: -50_000 }), row("b", { balance: -300_000 }), row("c", { balance: -1_000_000 }), row("d", { balance: 0 })];

  it("from keeps the debts of at least that much, to the debts of at most that much, both ends included", () => {
    expect(ids(filterDebtors(rows, filters({ debtFrom: "300000" })))).toEqual(["b", "c"]);
    expect(ids(filterDebtors(rows, filters({ debtTo: "300000" })))).toEqual(["a", "b", "d"]);
    expect(ids(filterDebtors(rows, filters({ debtFrom: "50000", debtTo: "300000" })))).toEqual(["a", "b"]);
  });

  it("reads the debt as a positive figure whichever sign the list carries", () => {
    expect(ids(filterDebtors([row("p", { balance: 400_000 }), row("n", { balance: -400_000 })], filters({ debtFrom: "400000", debtTo: "400000" })))).toEqual(["p", "n"]);
  });

  it("is open at an end that is empty", () => {
    expect(withinDebtRange(5, "", "")).toBe(true);
    expect(withinDebtRange(5, "6", "")).toBe(false);
    expect(withinDebtRange(5, "", "4")).toBe(false);
    expect(withinDebtRange(5, "0", "5")).toBe(true);
  });

  it("puts a range written the wrong way round right", () => {
    expect(orderedDebtRange(filters({ debtFrom: "900", debtTo: "100" }))).toMatchObject({ debtFrom: "100", debtTo: "900" });
    expect(orderedDebtRange(filters({ debtFrom: "100", debtTo: "900" }))).toMatchObject({ debtFrom: "100", debtTo: "900" });
    expect(orderedDebtRange(filters({ debtFrom: "100" }))).toMatchObject({ debtFrom: "100", debtTo: "" });
  });
});

describe("search", () => {
  const rows = [
    row("a", { name: "Jasur Aliyev", phone: "+998 90 111 22 33" }),
    row("b", { name: "Malika Karimova", phone: "+998 93 555 66 77" }),
    // the name of c contains digits that are also in a phone number
    row("c", { name: "Room 9015", phone: "+998 71 200 00 00" }),
  ];

  it("leaves the backend's answer as it is when the name or the phone may match", () => {
    expect(ids(filterDebtors(rows, filters({ search: "anything", searchBy: "both" })))).toEqual(["a", "b", "c"]);
  });

  it("by name keeps only the rows whose NAME has the text, whatever the case", () => {
    expect(ids(filterDebtors(rows, filters({ search: " MALIKA ", searchBy: "name" })))).toEqual(["b"]);
    expect(ids(filterDebtors(rows, filters({ search: "9015", searchBy: "name" })))).toEqual(["c"]);
  });

  it("by phone keeps only the rows whose PHONE has the digits, however either is written", () => {
    expect(ids(filterDebtors(rows, filters({ search: "90 111", searchBy: "phone" })))).toEqual(["a"]);
    expect(ids(filterDebtors(rows, filters({ search: "+998-93-555", searchBy: "phone" })))).toEqual(["b"]);
    // 9015 is in a name, not in any phone
    expect(ids(filterDebtors(rows, filters({ search: "9015", searchBy: "phone" })))).toEqual([]);
  });

  it("does not narrow anything when there is no text", () => {
    expect(ids(filterDebtors(rows, filters({ search: "  ", searchBy: "name" })))).toEqual(["a", "b", "c"]);
  });
});

describe("what goes to the backend", () => {
  it("is the search text, the dates and the branch - nothing else", () => {
    expect(serverArgsOf(filters({ search: " Jasur ", startDate: "2026-11-01", endDate: "2026-11-30", groupId: "g1", debtFrom: "5" }), "b1")).toEqual({
      search: "Jasur", startDate: "2026-11-01", endDate: "2026-11-30", branchId: "b1",
    });
  });

  it("leaves out what is empty, and a branch that is 'all'", () => {
    expect(serverArgsOf(EMPTY_FILTERS, null)).toEqual({ search: undefined, startDate: undefined, endDate: undefined, branchId: undefined });
  });

  it("sends a phone as its digits, so a formatted number still finds the stored one", () => {
    expect(serverArgsOf(filters({ search: "+998 (90) 111-22-33", searchBy: "phone" }), null).search).toBe("998901112233");
    expect(serverArgsOf(filters({ search: "abc", searchBy: "phone" }), null).search).toBeUndefined();
  });
});

describe("filters together", () => {
  it("must all hold", () => {
    const rows = [
      row("a", { groups: [group("g1", "IELTS")], balance: -500_000, name: "Jasur" }),
      row("b", { groups: [group("g1", "IELTS")], balance: -100_000, name: "Jasur Jr" }),
      row("c", { groups: [group("g2", "Kids")], balance: -500_000, name: "Jasur Kids" }),
      row("d", { groups: [group("g1", "IELTS")], balance: -500_000, name: "Jasur Old", status: "INACTIVE" }),
    ];
    expect(ids(filterDebtors(rows, { ...EMPTY_FILTERS, groupId: "g1", debtFrom: "200000", search: "jasur", searchBy: "name" }))).toEqual(["a"]);
  });
});
