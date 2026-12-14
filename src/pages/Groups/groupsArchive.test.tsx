import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi } from "../../app/api/baseApi";
import { store } from "../../app/store";
import { setSelectedBranchId } from "../../app/store/branchSlice";
import { jsonResponse, stubFetch, type SentRequest } from "../../test/fetchStub";
import { answerWith, IELTS_GROUP, renderGroups } from "./groupsTestKit";

// Archived groups on the Groups page: a group past the first page of GET /groups
// still lists, and a group that went to the archive keeps its students.
vi.setConfig({ testTimeout: 20_000 });

const group = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ ...IELTS_GROUP, id, name, ...extra });

const pathname = (request: SentRequest) => new URL(request.url).pathname.replace("/api/v1", "");
const query = (request: SentRequest, key: string) => new URL(request.url).searchParams.get(key);

type Membership = { id: string; studentId: string; groupId: string; status: "INACTIVE" | "DELETED" };
const ended = (studentId: string, groupId: string, status: Membership["status"] = "INACTIVE"): Membership =>
  ({ id: `sg-${studentId}-${groupId}`, studentId, groupId, status });

// GET /groups paged by `pages`, and the ended (INACTIVE / DELETED) memberships of
// GET /student-groups; everything else as the kit's backend answers it.
const backend = (pages: unknown[][], endedMemberships: Membership[] = []) => (request: SentRequest) => {
  const p = pathname(request);
  if (request.method === "GET" && p === "/groups") {
    const page = Number(query(request, "page") ?? 1);
    return jsonResponse({
      success: true, data: pages[page - 1] ?? [],
      meta: { total: pages.flat().length, page, limit: 100, totalPages: pages.length },
    });
  }
  if (request.method === "GET" && p === "/student-groups") {
    const status = query(request, "status");
    const rows = endedMemberships.filter((m) => m.status === status);
    return jsonResponse({ success: true, data: rows, meta: { total: rows.length, page: 1, limit: 1000, totalPages: 1 } });
  }
  return answerWith([])(request);
};

const showStatus = (status: string) =>
  sessionStorage.setItem(
    "ya-crm:state:groups:filters",
    JSON.stringify({ status, teacher: [], course: "", days: "", tags: [], startDate: "", endDate: "" }),
  );

// The cell of the Students column in the row of the named group.
const studentsOf = (name: string): string => {
  const headers = Array.from(document.querySelectorAll("thead th")).map((th) => th.textContent?.trim());
  const column = headers.indexOf("Students");
  const row = Array.from(document.querySelectorAll("tbody tr")).find((tr) => tr.textContent?.includes(name));
  return row?.querySelectorAll("td")[column]?.textContent ?? "";
};

beforeEach(() => {
  sessionStorage.clear();
  store.dispatch(baseApi.util.resetApiState());
  store.dispatch(setSelectedBranchId(null));
});

describe("Groups: an archived group past the first page of GET /groups", () => {
  it("is listed in the Archive filter (the page used to read the first 100 groups only)", async () => {
    showStatus("ARCHIVE");
    const { requests } = stubFetch(backend([
      [group("g-new", "Young Programmers 2"), group("g-other", "IELTS Old", { status: "ARCHIVE" })],
      [group("g-old", "Young Programmers", { status: "ARCHIVE" })],
    ]));
    renderGroups();

    expect(await screen.findByText("Young Programmers")).toBeTruthy();
    expect(screen.getByText("IELTS Old")).toBeTruthy();
    // the running group is not in the archive
    expect(screen.queryByText("Young Programmers 2")).toBeNull();
    expect(requests.filter((r) => pathname(r) === "/groups").map((r) => query(r, "page"))).toEqual(["1", "2"]);
  });

  it("is listed with the others when no status is picked", async () => {
    showStatus("");
    stubFetch(backend([
      [group("g-new", "Young Programmers 2")],
      [group("g-old", "Young Programmers", { status: "ARCHIVE" })],
    ]));
    renderGroups();

    expect(await screen.findByText("Young Programmers")).toBeTruthy();
    expect(screen.getByText("Young Programmers 2")).toBeTruthy();
  });
});

// GET /groups as a backend that narrows by `status` answers it, `pageSize` groups
// to a page. `refuse` / `ignore` stand for a backend that rejects the status value
// or does not look at it.
const serverSide = (
  groups: Array<ReturnType<typeof group>>,
  { pageSize = 100, refuse = false, ignore = false, quietlyEmpty = false } = {},
) => (request: SentRequest) => {
  const p = pathname(request);
  if (request.method === "GET" && p === "/groups") {
    const status = query(request, "status");
    if (status && refuse) return jsonResponse({ success: false, error: ["status must be a valid enum value"], statusCode: 400 }, { status: 400 });
    const matching = status && !ignore ? groups.filter((g) => g.status === status && !quietlyEmpty) : groups;
    const page = Number(query(request, "page") ?? 1);
    return jsonResponse({
      success: true, data: matching.slice((page - 1) * pageSize, page * pageSize),
      meta: { total: matching.length, page, limit: pageSize, totalPages: Math.max(1, Math.ceil(matching.length / pageSize)) },
    });
  }
  if (request.method === "GET" && p === "/student-groups") return jsonResponse({ success: true, data: [], meta: { total: 0, page: 1, limit: 1000, totalPages: 1 } });
  return answerWith([])(request);
};

const groupRequests = (requests: SentRequest[]) => requests.filter((r) => pathname(r) === "/groups");

describe("Groups: the Archive filter is answered by the server", () => {
  const running = group("g-run", "Running Group");
  const oldA = group("g-a", "Young Programmers", { status: "ARCHIVE" });
  const oldB = group("g-b", "IELTS Old", { status: "ARCHIVE" });

  it("asks GET /groups for status=ARCHIVE, page after page, and never downloads the running groups", async () => {
    showStatus("ARCHIVE");
    const { requests } = stubFetch(serverSide([running, oldA, oldB], { pageSize: 1 }));
    renderGroups();

    expect(await screen.findByText("Young Programmers")).toBeTruthy();
    expect(await screen.findByText("IELTS Old")).toBeTruthy();
    expect(screen.queryByText("Running Group")).toBeNull();
    expect(groupRequests(requests).map((r) => [query(r, "status"), query(r, "page")])).toEqual([
      ["ARCHIVE", "1"],
      ["ARCHIVE", "2"],
    ]);
  });

  it("sends no status for the running groups: that view is unchanged", async () => {
    showStatus("ACTIVE");
    const { requests } = stubFetch(serverSide([running, oldA]));
    renderGroups();

    expect(await screen.findByText("Running Group")).toBeTruthy();
    expect(screen.queryByText("Young Programmers")).toBeNull();
    expect(groupRequests(requests).every((r) => query(r, "status") === null)).toBe(true);
  });

  it("still lists the archived groups when the server does not look at the status (it answers with every group)", async () => {
    showStatus("ARCHIVE");
    stubFetch(serverSide([running, oldA], { ignore: true }));
    renderGroups();

    expect(await screen.findByText("Young Programmers")).toBeTruthy();
    expect(screen.queryByText("Running Group")).toBeNull();
  });

  it("falls back to reading every group when the server refuses the status value", async () => {
    showStatus("ARCHIVE");
    const { requests } = stubFetch(serverSide([running, oldA, oldB], { refuse: true }));
    renderGroups();

    expect(await screen.findByText("Young Programmers")).toBeTruthy();
    expect(screen.getByText("IELTS Old")).toBeTruthy();
    expect(screen.queryByText("Running Group")).toBeNull();
    // the refused attempt, then the unfiltered read
    expect(groupRequests(requests).map((r) => query(r, "status"))).toEqual(["ARCHIVE", null]);
  });

  it("falls back to reading every group when the server finds no archived group (a value it does not match says the same)", async () => {
    showStatus("ARCHIVE");
    stubFetch(serverSide([running, oldA], { quietlyEmpty: true }));
    renderGroups();

    expect(await screen.findByText("Young Programmers")).toBeTruthy();
    expect(screen.queryByText("Running Group")).toBeNull();
  });
});

describe("Groups: the students of an archived group", () => {
  const students = (...ids: string[]) => ids.map((id) => ({ id, name: id }));

  it("still count - the group ended with them, they did not leave it", async () => {
    showStatus("");
    stubFetch(backend(
      [[group("g-old", "Old Group", { status: "ARCHIVE", students: [] })]],
      // the backend ended every membership when the group went to the archive
      [ended("s1", "g-old"), ended("s2", "g-old"), ended("s3", "g-old", "DELETED")],
    ));
    renderGroups();

    await screen.findByText("Old Group");
    await waitFor(() => expect(studentsOf("Old Group")).toBe("3"));
  });

  it("are not counted twice when the group's own list still names them", async () => {
    showStatus("");
    stubFetch(backend(
      [[group("g-old", "Old Group", { status: "ARCHIVE", students: students("s1", "s2") })]],
      [ended("s1", "g-old"), ended("s2", "g-old"), ended("s3", "g-old")],
    ));
    renderGroups();

    await screen.findByText("Old Group");
    await waitFor(() => expect(studentsOf("Old Group")).toBe("3"));
  });

  it("a running group still leaves out the students removed from it", async () => {
    showStatus("");
    stubFetch(backend(
      [[group("g-run", "Running Group", { students: students("s1", "s2", "s3") })]],
      [ended("s1", "g-run")],
    ));
    renderGroups();

    await screen.findByText("Running Group");
    await waitFor(() => expect(studentsOf("Running Group")).toBe("2"));
  });
});
