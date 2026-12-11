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

// The roster of a group that went to the archive: the backend ended every
// membership (INACTIVE) with it, yet its students are still the group's students.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

const pathOf = (request: SentRequest) => new URL(request.url).pathname.replace("/api/v1", "");
const query = (request: SentRequest, key: string) => new URL(request.url).searchParams.get(key);

const NAMES = ["Anvar Karimov", "Bobur Aliyev", "Zafar Olimov"];
const member = (id: string, name: string) => ({
  id, name, phone: "+998901112233", role: "STUDENT", photo: null,
  studentGroupStatus: "INACTIVE", studentGroupId: `sg-${id}`, joinedAt: "2026-10-01T00:00:00.000Z", paymentStartDate: "2026-10-01",
});
const members = NAMES.map((name, i) => member(String(i + 1), name));

// `status` is the GROUP's own status; every membership of it is INACTIVE.
const backend = (groupStatus: string) => (request: SentRequest) => {
  const path = pathOf(request);
  if (path === "/groups/g1") {
    return jsonResponse({
      success: true,
      data: {
        id: "g1", name: "Young Programmers", status: groupStatus, courseId: "c1", courseName: "Python", coursePrice: "500000",
        daysType: "ODD", time: "16:00", roomId: null, roomName: null, roomCapacity: null, trainingStart: null, trainingEnd: null,
        teachers: [], students: members,
      },
    });
  }
  if (path === "/student-groups") {
    // Like the real backend: no status -> only live rows; INACTIVE asked for -> the ended ones.
    const status = query(request, "status");
    const rows = status === "INACTIVE"
      ? members.map((m) => ({
        id: m.studentGroupId, studentId: m.id, studentName: m.name, groupId: "g1", groupName: "Young Programmers",
        status: "INACTIVE", joinedAt: "2026-10-01", paymentStartDate: "2026-10-01",
      }))
      : [];
    return jsonResponse({ success: true, data: rows, meta: { total: rows.length, page: 1, limit: 500, totalPages: 1 } });
  }
  if (path === "/students") return jsonResponse({ success: true, data: [], meta: { total: 0, page: 1, limit: 100, totalPages: 1 } });
  return jsonResponse({ success: true, data: [] });
};

const renderPage = async (groupStatus: string) => {
  stubFetch(backend(groupStatus));
  renderWithStore(
    <MemoryRouter initialEntries={["/groups/g1"]}>
      <ToastProvider>
        <Routes><Route path="/groups/:id" element={<SingleGroup />} /></Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findAllByText("Python");
};

// The student names of the left roster panel, top to bottom.
const rosterNames = () =>
  Array.from(document.querySelectorAll("li"))
    .map((li) => NAMES.find((name) => (li.textContent ?? "").includes(name)))
    .filter((name): name is string => Boolean(name));

beforeEach(() => {
  store.dispatch(baseApi.util.resetApiState());
  store.dispatch(setToken("test-token"));
});

describe("SingleGroup: an archived group", () => {
  it.each(["ARCHIVE", "ARCHIVED", "INACTIVE"])("lists all its students at once when the group is %s", async (status) => {
    await renderPage(status);

    await waitFor(() => expect(rosterNames()).toEqual(NAMES));
    // there is nothing to toggle: everyone is already shown
    expect(screen.queryByRole("button", { name: /archived students/i })).toBeNull();
  });

  it("a running group still keeps its removed students behind 'Show archived students'", async () => {
    await renderPage("ACTIVE");

    const toggle = await screen.findByRole("button", { name: "Show archived students" });
    expect(rosterNames()).toEqual([]);

    toggle.click();
    await waitFor(() => expect(rosterNames()).toEqual(NAMES));
  });
});
