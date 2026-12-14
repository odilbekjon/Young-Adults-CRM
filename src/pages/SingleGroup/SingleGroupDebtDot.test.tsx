import { configure, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi } from "../../app/api/baseApi";
import { store } from "../../app/store";
import { setToken } from "../../app/store/authSlice";
import { ToastProvider } from "../../Context/ToastContext";
import { jsonResponse, stubFetch, type SentRequest } from "../../test/fetchStub";
import { renderWithStore } from "../../test/renderWithStore";
import { SingleGroup } from "./SingleGroup";

// The roster's debt dot on the admin group page, over a stubbed backend: GET
// /groups/{id} says per member whether they owe for THIS group (buQarzmi), but a
// student whose balance is positive (or 0) must not be drawn as a debtor.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

const GREEN = "rgb(67, 160, 71)"; // #43a047
const RED = "rgb(229, 57, 53)"; // #e53935

const pathOf = (request: SentRequest) => new URL(request.url).pathname.replace("/api/v1", "");

const member = (id: string, name: string, buQarzmi?: boolean) => ({
  id, name, phone: "+998901112233", role: "STUDENT", photo: null,
  studentGroupStatus: "ACTIVE", studentGroupId: `sg-${id}`, joinedAt: "2026-10-01T00:00:00.000Z", paymentStartDate: "2026-10-01",
  ...(buQarzmi !== undefined && { buQarzmi }),
});

// name -> [backend's per-group verdict, the student's own balance]
const roster: Array<[string, string, boolean, number]> = [
  ["1", "Lazizbek Credit", true, 801154], // owes in this group, but the account is in credit
  ["2", "Real Debtor", true, -250000],
  ["3", "Fraction Residue", true, -0.3], // -0.3 UZS is "0 UZS" on screen
  ["4", "Exactly Zero", true, 0],
  ["5", "Clean Student", false, 120000],
];

const members = roster.map(([id, name, owes]) => member(id, name, owes));
const balanceOf = new Map(roster.map(([id, , , balance]) => [id, balance]));

const backend = (request: SentRequest) => {
  const path = pathOf(request);
  if (path === "/groups/g1") {
    return jsonResponse({
      success: true,
      data: {
        id: "g1", name: "Old group", status: "ACTIVE", courseId: "c1", courseName: "IELTS", coursePrice: "500000",
        daysType: "ODD", time: "16:00", roomId: null, roomName: null, roomCapacity: null, trainingStart: null, trainingEnd: null,
        teachers: [], students: members,
      },
    });
  }
  if (path === "/student-groups") {
    const rows = members.map((m) => ({
      id: m.studentGroupId, studentId: m.id, studentName: m.name, groupId: "g1", groupName: "Old group", status: "ACTIVE",
      joinedAt: "2026-10-01", paymentStartDate: "2026-10-01",
    }));
    return jsonResponse({ success: true, data: rows, meta: { total: rows.length, page: 1, limit: 500, totalPages: 1 } });
  }
  const one = /^\/students\/(\w+)$/.exec(path);
  if (one && balanceOf.has(one[1])) {
    return jsonResponse({ success: true, data: { id: one[1], name: "x", balance: balanceOf.get(one[1]) } });
  }
  if (path === "/students") return jsonResponse({ success: true, data: [], meta: { total: 0, page: 1, limit: 100, totalPages: 1 } });
  return jsonResponse({ success: true, data: [] });
};

// `groupDelayMs`: GET /groups/{id} answers that much later than GET /student-groups.
const renderPage = async (groupDelayMs = 0) => {
  const stub = stubFetch(async (request) => {
    if (groupDelayMs && pathOf(request) === "/groups/g1") await new Promise((resolve) => setTimeout(resolve, groupDelayMs));
    return backend(request);
  });
  renderWithStore(
    <MemoryRouter initialEntries={["/groups/g1"]}>
      <ToastProvider>
        <Routes><Route path="/groups/:id" element={<SingleGroup />} /></Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findAllByText("Lazizbek Credit");
  return stub;
};

// The roster first appears with every dot green (the members' rows are known, the
// group's verdicts are not applied yet), then the verdicts turn the flagged
// members red, then each member's own balance arrives and turns the ones in credit
// green again. "Green" alone therefore proves nothing - it is also the first
// frame - so every test starts by waiting for the real debtor to be red: that only
// happens once the verdicts are in, and from then on a green dot means a balance
// was read. (On a slow machine the first frame is all a bare "wait for green"
// sees, which is what made the old version of these tests fail in CI.)
const verdictsApplied = () => waitFor(() => expect(dotColorOf("Real Debtor")).toBe(RED));

// The colour of the 8px dot in a student's roster row (list items only).
const dotColorOf = (name: string): string => {
  const li = Array.from(document.querySelectorAll("li")).find((el) => (el.textContent ?? "").includes(name));
  if (!li) throw new Error(`no roster row for ${name}`);
  const dot = Array.from(li.querySelectorAll("div")).find((el) => {
    const style = getComputedStyle(el);
    return style.width === "8px" && style.height === "8px";
  });
  if (!dot) throw new Error(`no dot in the row of ${name}`);
  return getComputedStyle(dot).backgroundColor;
};

beforeEach(() => {
  store.dispatch(baseApi.util.resetApiState());
  store.dispatch(setToken("test-token"));
});

describe("SingleGroup: the roster's debt dot", () => {
  it("is not red for a student whose balance is in credit, even if the group flag says they owe", async () => {
    await renderPage();
    await verdictsApplied();

    await waitFor(() => expect(dotColorOf("Lazizbek Credit")).toBe(GREEN));
  });

  it("is not red for a student whose balance is 0 or only a fraction of a sum away from it", async () => {
    await renderPage();
    await verdictsApplied();

    await waitFor(() => expect(dotColorOf("Fraction Residue")).toBe(GREEN));
    await waitFor(() => expect(dotColorOf("Exactly Zero")).toBe(GREEN));
  });

  it("stays red for a student who really owes", async () => {
    await renderPage();
    await verdictsApplied();

    await waitFor(() => expect(dotColorOf("Lazizbek Credit")).toBe(GREEN));
    expect(dotColorOf("Real Debtor")).toBe(RED);
  });

  it("reads the balance only of the members the group flags as debtors", async () => {
    const { requests } = await renderPage();
    await verdictsApplied();

    // The balances are read three at a time, so the fourth request goes out a beat
    // after the first three: wait for all of them rather than for the first dot.
    const balancesRead = () =>
      [...new Set(requests.filter((r) => /\/students\/\w+$/.test(pathOf(r))).map((r) => pathOf(r).split("/").pop()))].sort();
    await waitFor(() => expect(balancesRead()).toEqual(["1", "2", "3", "4"])); // not student 5, who owes nothing
    await waitFor(() => expect(dotColorOf("Lazizbek Credit")).toBe(GREEN));
    expect(balancesRead()).toEqual(["1", "2", "3", "4"]);
  });

  it("asks for no student list and no balance of an unflagged member even when the memberships arrive before the group", async () => {
    const { requests } = await renderPage(400);
    await verdictsApplied();

    await waitFor(() => expect(dotColorOf("Lazizbek Credit")).toBe(GREEN));
    // give anything the first frame might have started time to show up
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(requests.some((r) => pathOf(r) === "/students")).toBe(false);
    const read = requests.filter((r) => /\/students\/\w+$/.test(pathOf(r))).map((r) => pathOf(r).split("/").pop());
    expect([...new Set(read)].sort()).toEqual(["1", "2", "3", "4"]);
  });
});
