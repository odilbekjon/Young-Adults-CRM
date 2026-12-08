import { configure, fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { baseApi } from "../../app/api/baseApi";
import { store } from "../../app/store";
import { setToken } from "../../app/store/authSlice";
import { ToastProvider } from "../../Context/ToastContext";
import { jsonResponse, stubFetch, type SentRequest } from "../../test/fetchStub";
import { renderWithStore } from "../../test/renderWithStore";
import { SingleGroup } from "./SingleGroup";

// The roster's A -> Z / Z -> A order on the admin group page, over a stubbed backend.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

const pathOf = (request: SentRequest) => new URL(request.url).pathname.replace("/api/v1", "");

const member = (id: string, name: string) => ({
  id, name, phone: "+998901112233", role: "STUDENT", photo: null,
  studentGroupStatus: "ACTIVE", studentGroupId: `sg-${id}`, joinedAt: "2026-10-01T00:00:00.000Z", paymentStartDate: "2026-10-01",
});

// Joined in this order - not A -> Z; one name has a space in front, one is in lower case.
const members = [
  member("1", "Zafar Olimov"),
  member("2", " Anvar Karimov"),
  member("3", "malika Yusupova"),
  member("4", "Bobur Aliyev"),
];
const AZ = ["Anvar Karimov", "Bobur Aliyev", "malika Yusupova", "Zafar Olimov"];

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
  if (path === "/students") return jsonResponse({ success: true, data: [], meta: { total: 0, page: 1, limit: 100, totalPages: 1 } });
  return jsonResponse({ success: true, data: [] });
};

const renderPage = async () => {
  stubFetch(backend);
  renderWithStore(
    <MemoryRouter initialEntries={["/groups/g1"]}>
      <ToastProvider>
        <Routes><Route path="/groups/:id" element={<SingleGroup />} /></Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
  await screen.findAllByText("Zafar Olimov");
};

// The student names of the left roster panel, top to bottom (list items only).
const rosterNames = () =>
  Array.from(document.querySelectorAll("li"))
    .map((li) => AZ.find((name) => (li.textContent ?? "").includes(name)))
    .filter((name): name is string => Boolean(name));

beforeEach(() => {
  store.dispatch(baseApi.util.resetApiState());
  store.dispatch(setToken("test-token"));
});

describe("SingleGroup: roster order", () => {
  it("opens A to Z, a name with a space in front or in lower case in its alphabetical place", async () => {
    await renderPage();

    expect(rosterNames()).toEqual(AZ);
  });

  it("Z to A reverses it", async () => {
    await renderPage();

    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByRole("option", { name: /z.*a/i }));

    await waitFor(() => expect(rosterNames()).toEqual([...AZ].reverse()));
  });
});
