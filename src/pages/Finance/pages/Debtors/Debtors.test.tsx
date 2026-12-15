import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubFetch, type SentRequest } from "../../../../test/fetchStub";
import { renderWithStore } from "../../../../test/renderWithStore";
import { baseApi } from "../../../../app/api/baseApi";
import { store } from "../../../../app/store";
import { setSelectedBranchId } from "../../../../app/store/branchSlice";
import { ToastProvider } from "../../../../Context/ToastContext";
import { formatUZS } from "../../../../utils";
import { Debtors } from "./Debtors";

vi.mock("../../../../Context/BranchContext", () => ({ useBranch: () => ({ branchLabel: "All branches" }) }));

// Each test renders the whole page; slow enough to brush the default 5 s in a busy run.
vi.setConfig({ testTimeout: 20_000 });

const money = (n: number) => formatUZS(n).replace(/\s/g, " ");

const IELTS = { id: "g1", name: "IELTS 1", courseName: "IELTS", status: "ACTIVE" };
const KIDS = { id: "g2", name: "Kids English", courseName: "Kids", status: "ACTIVE" };
const MATH = { id: "g3", name: "Math", courseName: "Math", status: "ACTIVE" };

const debtor = (id: string, name: string, phone: string, debt: number, groups: unknown[], status = "ACTIVE") => ({
  id: `row-${id}`, studentId: id, name, phone, balance: -debt, groups, status,
});

const DEBTORS = [
  debtor("s1", "Jasur Aliyev", "+998901112233", 500_000, [IELTS, KIDS]),
  debtor("s2", "Malika Karimova", "+998935556677", 300_000, [KIDS]),
  debtor("s3", "Bobur Ismoilov", "+998712000000", 150_000, [IELTS]),
  debtor("s4", "Old Student", "+998900000000", 80_000, [MATH], "INACTIVE"),
  debtor("s5", "Nilufar Qodirova", "+998977778899", 20_000, []),
];

// What the backend answers for GET /finance/debtors: it narrows by the search text (name or
// phone), the dates and the branch, pages the rest, and returns the debtors' own debt on
// GET /students/{id}.
let debtors = DEBTORS;
const answer = (request: SentRequest) => {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/finance/debtors")) {
    const text = (url.searchParams.get("search") ?? "").toLowerCase();
    const digits = text.replace(/\D/g, "");
    const matching = debtors.filter(
      (d) => !text || d.name.toLowerCase().includes(text) || (digits !== "" && d.phone.replace(/\D/g, "").includes(digits)),
    );
    const page = Number(url.searchParams.get("page") ?? 1);
    const limit = Number(url.searchParams.get("limit") ?? 20);
    return jsonResponse({
      success: true,
      data: matching.slice((page - 1) * limit, page * limit),
      meta: { total: matching.length, page, limit, totalPages: Math.max(1, Math.ceil(matching.length / limit)) },
    });
  }
  const student = url.pathname.match(/\/students\/([^/]+)$/);
  if (student) {
    const row = debtors.find((d) => d.studentId === student[1]);
    return jsonResponse({ success: true, data: { id: student[1], name: row?.name, balance: row?.balance ?? 0 } });
  }
  return jsonResponse({ success: true, data: [] });
};

const debtorRequests = (requests: SentRequest[]) =>
  requests.filter((r) => r.method === "GET" && new URL(r.url).pathname.endsWith("/finance/debtors"));

const lastDebtorRequest = (requests: SentRequest[]) => {
  const all = debtorRequests(requests);
  return all[all.length - 1];
};

const renderPage = () =>
  renderWithStore(
    <MemoryRouter>
      <ToastProvider><Debtors /></ToastProvider>
    </MemoryRouter>,
  );

const select = (optionName: string) => screen.getByRole("option", { name: optionName }).closest("select")!;
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Filter" }));
const amountFields = () => screen.getAllByPlaceholderText("0") as HTMLInputElement[];
const shown = () => screen.queryAllByRole("row").slice(1).map((tr) => within(tr).queryAllByRole("cell")[2]?.textContent ?? "");
const waitForTotal = async (amount: number) =>
  await waitFor(() => expect((screen.getByText(/^Total:/).textContent ?? "").replace(/\s/g, " ")).toContain(money(amount)));
const waitForRows = async (names: string[]) => await waitFor(() => expect(shown()).toEqual(names));

beforeEach(() => {
  sessionStorage.clear();
  debtors = DEBTORS;
  store.dispatch(baseApi.util.resetApiState());
  store.dispatch(setSelectedBranchId(null));
});

describe("Debtors filters: what the panel offers", () => {
  it("has search with a 'search by' choice, status, group, debt amount from/to, the dates and the Filter button", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    for (const label of ["Search", "Status", "Group", "Debt amount (from)", "Debt amount (to)", "Date from", "Date to"]) {
      expect(screen.getByText(label, { selector: "label" })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByLabelText("Search by")).toBeTruthy();
    // searching by: both / name / phone
    expect(within(screen.getByLabelText("Search by")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Name or phone", "Name", "Phone"]);
  });

  it("opens on Active (Not archived), with every group of the debtors to pick from", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    expect((select("Active (Not archived)") as HTMLSelectElement).value).toBe("active");
    expect(within(select("All groups")).getAllByRole("option").map((o) => o.textContent)).toEqual(["All groups", "IELTS 1", "Kids English", "Math"]);
    // quantity and total describe what is listed: the archived debtor is not
    expect(screen.getByText("Quantity — 4")).toBeTruthy();
    await waitForTotal(970_000);
  });

  it("has a Filters button that hides and shows the panel (shown by default)", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    const button = screen.getByRole("button", { name: "Filters" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button);
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
  });
});

describe("Debtors filters: status", () => {
  it("lists only the archived ones on Archived, and everybody on All", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("Active (Not archived)"), { target: { value: "archived" } });
    apply();
    await waitForRows(["Old Student"]);
    expect(screen.getByText("Quantity — 1")).toBeTruthy();
    await waitForTotal(80_000);

    fireEvent.change(select("Archived"), { target: { value: "all" } });
    apply();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Old Student", "Nilufar Qodirova"]);
    expect(screen.getByText("Quantity — 5")).toBeTruthy();
  });

  it("is applied here: no new request to the backend", async () => {
    const { requests } = stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("Active (Not archived)"), { target: { value: "archived" } });
    apply();
    await waitForRows(["Old Student"]);

    expect(debtorRequests(requests)).toHaveLength(1);
  });
});

describe("Debtors filters: group", () => {
  it("lists the debtors of the group picked - by any of their groups", async () => {
    const { requests } = stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("All groups"), { target: { value: "g2" } });
    apply();
    await waitForRows(["Jasur Aliyev", "Malika Karimova"]);
    expect(screen.getByText("Quantity — 2")).toBeTruthy();
    await waitForTotal(800_000);

    fireEvent.change(select("Kids English"), { target: { value: "g1" } });
    apply();
    await waitForRows(["Jasur Aliyev", "Bobur Ismoilov"]);
    expect(debtorRequests(requests)).toHaveLength(1);
  });

  it("can be combined with the status: an archived debtor's group, on Archived", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("Active (Not archived)"), { target: { value: "all" } });
    fireEvent.change(select("All groups"), { target: { value: "g3" } });
    apply();

    await waitForRows(["Old Student"]);
  });
});

describe("Debtors filters: debt amount", () => {
  it("From keeps the debts of at least that much", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(amountFields()[0], { target: { value: "300 000" } });
    // typed grouped, kept as a figure
    expect(amountFields()[0].value.replace(/\s/g, "")).toBe("300000");
    apply();

    await waitForRows(["Jasur Aliyev", "Malika Karimova"]);
  });

  it("To keeps the debts of at most that much, and both together a range (ends included)", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(amountFields()[1], { target: { value: "150000" } });
    apply();
    await waitForRows(["Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(amountFields()[0], { target: { value: "150000" } });
    apply();
    await waitForRows(["Bobur Ismoilov"]);
  });

  it("takes a range written the wrong way round as the same range", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(amountFields()[0], { target: { value: "400000" } });
    fireEvent.change(amountFields()[1], { target: { value: "100000" } });
    apply();

    await waitForRows(["Malika Karimova", "Bobur Ismoilov"]);
    expect(amountFields()[0].value.replace(/\s/g, "")).toBe("100000");
    expect(amountFields()[1].value.replace(/\s/g, "")).toBe("400000");
  });

  it("shows nobody - and says so - when no debt is in the range", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(amountFields()[0], { target: { value: "9000000" } });
    apply();

    expect(await screen.findByText("No Data")).toBeTruthy();
    expect(screen.getByText("Quantity — 0")).toBeTruthy();
  });
});

describe("Debtors filters: search", () => {
  it("sends the text to the backend, which looks in the name and the phone", async () => {
    const { requests } = stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(screen.getByPlaceholderText("Name or phone"), { target: { value: "malika" } });
    apply();

    await waitForRows(["Malika Karimova"]);
    expect(new URL(lastDebtorRequest(requests).url).searchParams.get("search")).toBe("malika");
  });

  it("searching by phone sends the digits and keeps only rows whose phone has them", async () => {
    const { requests } = stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(screen.getByLabelText("Search by"), { target: { value: "phone" } });
    fireEvent.change(screen.getByPlaceholderText("Name or phone"), { target: { value: "93 555" } });
    apply();

    await waitForRows(["Malika Karimova"]);
    expect(new URL(lastDebtorRequest(requests).url).searchParams.get("search")).toBe("93555");
  });

  it("searching by name leaves out a row that only matches through its phone", async () => {
    // "9000" is in Old Student's phone and in nobody's name
    debtors = [...DEBTORS, debtor("s6", "Tester 9000", "+998100000000", 10_000, [])];
    stubFetch(answer);
    renderPage();
    await waitFor(() => expect(shown()).toContain("Tester 9000"));

    fireEvent.change(select("Active (Not archived)"), { target: { value: "all" } });
    fireEvent.change(screen.getByPlaceholderText("Name or phone"), { target: { value: "9000" } });
    apply();
    await waitForRows(["Old Student", "Tester 9000"]); // both: the backend's answer as it is

    fireEvent.change(screen.getByLabelText("Search by"), { target: { value: "name" } });
    apply();
    await waitForRows(["Tester 9000"]);
  });
});

describe("Debtors filters: dates, Reset, and filters together", () => {
  it("sends the dates (and the selected branch) to the backend", async () => {
    store.dispatch(setSelectedBranchId("b2"));
    const saved = { search: "", searchBy: "both", status: "active", groupId: "", debtFrom: "", debtTo: "", startDate: "2026-11-01", endDate: "2026-11-30" };
    sessionStorage.setItem("ya-crm:state:debtors:v2:applied", JSON.stringify(saved));
    const { requests } = stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    const params = new URL(debtorRequests(requests)[0].url).searchParams;
    expect(params.get("startDate")).toBe("2026-11-01");
    expect(params.get("endDate")).toBe("2026-11-30");
    expect(params.get("branchId")).toBe("b2");
  });

  it("applies the filters one on top of the other", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("All groups"), { target: { value: "g1" } });
    fireEvent.change(amountFields()[0], { target: { value: "200000" } });
    apply();

    await waitForRows(["Jasur Aliyev"]);
  });

  it("Reset goes back to Active (Not archived) with nothing else filtered", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    fireEvent.change(select("All groups"), { target: { value: "g2" } });
    fireEvent.change(amountFields()[0], { target: { value: "400000" } });
    fireEvent.change(select("Active (Not archived)"), { target: { value: "all" } });
    apply();
    await waitForRows(["Jasur Aliyev"]);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    expect((select("Active (Not archived)") as HTMLSelectElement).value).toBe("active");
    expect((select("All groups") as HTMLSelectElement).value).toBe("");
    expect(amountFields().every((f) => f.value === "")).toBe(true);
  });

  it("submits with Enter too, not only with the button", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("All groups"), { target: { value: "g3" } });
    fireEvent.change(select("Active (Not archived)"), { target: { value: "all" } });
    fireEvent.submit(select("All groups").closest("form")!);

    await waitForRows(["Old Student"]);
  });

  it("keeps the filters applied through a refresh", async () => {
    stubFetch(answer);
    const first = renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    fireEvent.change(select("All groups"), { target: { value: "g2" } });
    apply();
    await waitForRows(["Jasur Aliyev", "Malika Karimova"]);
    first.unmount();

    store.dispatch(baseApi.util.resetApiState());
    renderPage();

    await waitForRows(["Jasur Aliyev", "Malika Karimova"]);
    expect((select("All groups") as HTMLSelectElement).value).toBe("g2");
  });
});

describe("Debtors: paging the filtered list", () => {
  const MANY = Array.from({ length: 45 }, (_, i) =>
    debtor(`m${i + 1}`, `Debtor ${String(i + 1).padStart(2, "0")}`, `+9989000000${String(i).padStart(2, "0")}`, 1_000_000 - i * 10_000, i % 2 === 0 ? [IELTS] : [KIDS]),
  );

  it("pages on this side: 20 a page, and the count follows the filter", async () => {
    debtors = MANY;
    const { requests } = stubFetch(answer);
    renderPage();
    await waitFor(() => expect(shown()).toHaveLength(20));

    expect(screen.getByText("Quantity — 45")).toBeTruthy();
    expect(screen.getByText("1–20 of 45")).toBeTruthy();
    expect(shown()[0]).toBe("Debtor 01");

    fireEvent.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => expect(shown()).toHaveLength(5));
    expect(shown()[0]).toBe("Debtor 41");
    expect(screen.getByText("41–45 of 45")).toBeTruthy();

    // every debtor came in one request, and paging asked for nothing more
    expect(debtorRequests(requests)).toHaveLength(1);

    fireEvent.change(select("All groups"), { target: { value: "g2" } });
    apply();
    await waitFor(() => expect(screen.getByText("Quantity — 22")).toBeTruthy());
    // back on the first page of the narrowed list
    expect(screen.getByText("1–20 of 22")).toBeTruthy();
  });

  it("reads a list that the backend sends in several pages, whole", async () => {
    debtors = Array.from({ length: 230 }, (_, i) => debtor(`n${i + 1}`, `Debtor ${i + 1}`, `+99890${String(1000000 + i)}`, 500_000, [IELTS]));
    // a backend that refuses the big page and caps it at 100
    const { requests } = stubFetch((request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/finance/debtors") && Number(url.searchParams.get("limit")) > 100) {
        return jsonResponse({ success: false, error: ["limit must not be greater than 100"] }, { status: 400 });
      }
      return answer(request);
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Quantity — 230")).toBeTruthy());
    expect(debtorRequests(requests).some((r) => new URL(r.url).searchParams.get("page") === "3")).toBe(true);
  });
});

describe("Debtors: Excel export", () => {
  // The tooltip names the span around the button: "Export to Excel", or why it is refused.
  const exportButton = () =>
    screen.getByLabelText(/Export to Excel|The Excel file cannot/).querySelector("button") as HTMLButtonElement;

  it("is offered while the list shown is the one the backend would export", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    expect(exportButton().disabled).toBe(false);
  });

  it("is refused while a group or debt amount filter leaves rows out (the file would not match the screen)", async () => {
    stubFetch(answer);
    renderPage();
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);

    fireEvent.change(select("All groups"), { target: { value: "g2" } });
    apply();
    await waitForRows(["Jasur Aliyev", "Malika Karimova"]);
    expect(exportButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    expect(exportButton().disabled).toBe(false);
  });
});

describe("Debtors: errors", () => {
  it("offers a retry when the list cannot be loaded", async () => {
    let broken = true;
    stubFetch((request) =>
      new URL(request.url).pathname.endsWith("/finance/debtors") && broken
        ? jsonResponse({ success: false, error: ["Boom"] }, { status: 500 })
        : answer(request),
    );
    renderPage();

    expect(await screen.findByText("Failed to load debtors.")).toBeTruthy();
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
  });
});

describe("Debtors: the balances of the page come in bulk", () => {
  const isStudentList = (r: SentRequest) => r.method === "GET" && new URL(r.url).pathname.endsWith("/students");
  const studentReads = (requests: SentRequest[]) =>
    requests.filter((r) => r.method === "GET" && /\/students\/[^/]+$/.test(new URL(r.url).pathname)).map((r) => new URL(r.url).pathname.split("/").pop());

  // GET /students?financeStatus=DEBTOR as the backend answers it: the students it calls debtors,
  // each with their own balance. `fail` stands for the request failing.
  const withStudentList = (rows: Array<{ id: string; balance: number }>, { fail = false } = {}) => (request: SentRequest) => {
    if (isStudentList(request)) {
      if (fail) return jsonResponse({ success: false, error: ["boom"] }, { status: 500 });
      return jsonResponse({ success: true, data: rows, meta: { total: rows.length, page: 1, limit: 1000, totalPages: 1 } });
    }
    return answer(request);
  };

  it("reads the balances from ONE list of the debtors, not one GET /students/{id} per row", async () => {
    const { requests } = stubFetch(withStudentList([
      { id: "s1", balance: -510_000 }, { id: "s2", balance: -300_000 }, { id: "s3", balance: -150_000 }, { id: "s5", balance: -20_000 },
    ]));
    renderPage();

    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    // the list's own figure for s1 (510 000) is the one shown, not the debtors endpoint's 500 000
    await waitForTotal(510_000 + 300_000 + 150_000 + 20_000);
    expect(studentReads(requests)).toEqual([]);
    const lists = requests.filter(isStudentList);
    expect(lists).toHaveLength(1);
    expect(new URL(lists[0].url).searchParams.get("financeStatus")).toBe("DEBTOR");
  });

  it("reads one by one only the debtors the list does not have", async () => {
    // s3's balance is not a debt on the student list: it is asked for by id, as before
    const { requests } = stubFetch(withStudentList([
      { id: "s1", balance: -500_000 }, { id: "s2", balance: -300_000 }, { id: "s5", balance: -20_000 },
    ]));
    renderPage();

    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    await waitForTotal(970_000);
    expect(studentReads(requests)).toEqual(["s3"]);
  });

  it("falls back to reading every row by id when the list cannot be loaded", async () => {
    const { requests } = stubFetch(withStudentList([], { fail: true }));
    renderPage();

    await waitForRows(["Jasur Aliyev", "Malika Karimova", "Bobur Ismoilov", "Nilufar Qodirova"]);
    await waitForTotal(970_000);
    expect(studentReads(requests).sort()).toEqual(["s1", "s2", "s3", "s5"]);
  });

  it("does not read a balance again for every page turn", async () => {
    debtors = Array.from({ length: 45 }, (_, i) => debtor(`n${i + 1}`, `Debtor ${String(i + 1).padStart(2, "0")}`, `+99890${String(2000000 + i)}`, 100_000, [IELTS]));
    const { requests } = stubFetch(withStudentList(debtors.map((d) => ({ id: d.studentId, balance: d.balance }))));
    renderPage();

    await waitFor(() => expect(screen.getByText("1–20 of 45")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(screen.getByText("21–40 of 45")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => expect(screen.getByText("41–45 of 45")).toBeTruthy());

    expect(studentReads(requests)).toEqual([]);
    expect(requests.filter(isStudentList)).toHaveLength(1);
  });
});
