import { configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi } from "../../app/api/baseApi";
import { store } from "../../app/store";
import { setToken } from "../../app/store/authSlice";
import { ToastProvider } from "../../Context/ToastContext";
import { jsonResponse, readFormData, stubFetch, type SentRequest } from "../../test/fetchStub";
import { renderWithStore } from "../../test/renderWithStore";
import { SingleGroup } from "./SingleGroup";

// Taking a frozen student out of the freeze from the group page, end to end: the
// page's real queries and mutations over a stubbed backend. The unfreeze is ONE
// request - POST /student-groups/{id}/unfreeze with `endDate` - and carries no
// paymentStartDate.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

const pathOf = (request: SentRequest) => new URL(request.url).pathname.replace("/api/v1", "");

const frozenMember = {
  id: "s1", name: "Ali Valiyev", phone: "+998901112233", role: "STUDENT", photo: null,
  studentGroupStatus: "FROZEN", studentGroupId: "sg1", joinedAt: "2026-10-01T00:00:00.000Z", paymentStartDate: "2026-10-01",
};
const frozenRow = {
  id: "sg1", studentId: "s1", studentName: "Ali Valiyev", groupId: "g1", groupName: "Old group", status: "FROZEN",
  joinedAt: "2026-10-01", paymentStartDate: "2026-10-01",
};

const backend = (unfreeze: () => Response = () => jsonResponse({ success: true })) => (request: SentRequest) => {
  const path = pathOf(request);
  if (path === "/groups/g1") {
    return jsonResponse({
      success: true,
      data: {
        id: "g1", name: "Old group", status: "ACTIVE", courseId: "c1", courseName: "IELTS", coursePrice: "500000",
        daysType: "ODD", time: "16:00", roomId: null, roomName: null, roomCapacity: null, trainingStart: null, trainingEnd: null,
        teachers: [], students: [frozenMember],
      },
    });
  }
  if (path === "/student-groups") {
    const live = new URL(request.url).searchParams.get("groupId") === "g1";
    const rows = live ? [frozenRow] : [];
    return jsonResponse({ success: true, data: rows, meta: { total: rows.length, page: 1, limit: 500, totalPages: 1 } });
  }
  // the freeze that has been running since 10 October
  if (path === "/student-freezes") {
    return jsonResponse({
      success: true, meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
      data: [{ id: "f1", studentId: "s1", groupId: "g1", studentGroupId: "sg1", startDate: "2026-10-10", status: "ACTIVE" }],
    });
  }
  if (path === "/student-groups/sg1/unfreeze") return unfreeze();
  if (path === "/students") return jsonResponse({ success: true, data: [], meta: { total: 0, page: 1, limit: 100, totalPages: 1 } });
  if (/^\/students\/[^/]+$/.test(path)) return jsonResponse({ success: true, data: { id: "s1", name: "Ali Valiyev", balance: 0, status: "ACTIVE" } });
  return jsonResponse({ success: true, data: [] });
};

const renderPage = () =>
  renderWithStore(
    <MemoryRouter initialEntries={["/groups/g1"]}>
      <ToastProvider>
        <Routes>
          <Route path="/groups/:id" element={<SingleGroup />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

// The roster row's "..." menu, then "Activate" (what a frozen member is offered).
const openUnfreezeDialog = async () => {
  // The name is in the roster (a list item) and in the attendance grid (a table row).
  const row = (await screen.findAllByText("Ali Valiyev")).map((el) => el.closest("li")).find(Boolean) as HTMLElement;
  fireEvent.click(within(row).getByRole("button"));
  fireEvent.click(await screen.findByText("Activate"));
  const title = await screen.findByText("Activate student");
  return title.closest("[role=dialog]") as HTMLElement;
};

const pickToday = (dialog: HTMLElement) => {
  fireEvent.click(within(dialog).getByText("No date selected"));
  fireEvent.click(screen.getByText("Today"));
};

const unfreezes = (requests: SentRequest[]) => requests.filter((r) => r.method === "POST" && pathOf(r) === "/student-groups/sg1/unfreeze");
const writes = (requests: SentRequest[]) => requests.filter((r) => r.method !== "GET").map((r) => `${r.method} ${pathOf(r)}`);

// "Today" is 6 November 2026; only the clock is faked.
beforeEach(() => {
  store.dispatch(baseApi.util.resetApiState());
  store.dispatch(setToken("test-token"));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 6, 12, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("SingleGroup: taking a frozen student out of the freeze", () => {
  it("sends ONE unfreeze request with the picked day as endDate - no paymentStartDate, no PATCH", async () => {
    const { requests } = stubFetch(backend());
    renderPage();
    const dialog = await openUnfreezeDialog();

    // nothing pre-picked, and the text says what the date is: the end of the freeze
    expect(within(dialog).getByText("No date selected")).toBeTruthy();
    expect(within(dialog).getByText(/Pick the date the freeze ends/)).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Submit" }) as HTMLButtonElement).disabled).toBe(true);

    pickToday(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(unfreezes(requests)).toHaveLength(1));
    expect(await readFormData(unfreezes(requests)[0])).toEqual([["endDate", "2026-11-06"]]);
    // let anything that would follow the unfreeze go out before looking
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(writes(requests)).toEqual(["POST /student-groups/sg1/unfreeze"]);
    expect(requests.some((r) => r.body.includes("paymentStartDate"))).toBe(false);
    expect(await screen.findByText("Student unfrozen")).toBeTruthy();
  });

  it("shows the backend's reason when the unfreeze is refused, and sends nothing else", async () => {
    const { requests } = stubFetch(backend(() => jsonResponse({ success: false, error: ["End date must be after the start"], statusCode: 400 }, { status: 400 })));
    renderPage();
    const dialog = await openUnfreezeDialog();

    pickToday(dialog);
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit" }));

    expect(await screen.findByText(/Failed to activate the student/)).toBeTruthy();
    expect(writes(requests)).toEqual(["POST /student-groups/sg1/unfreeze"]);
  });
});
