import { afterEach, describe, expect, it, vi } from "vitest";
import { archivesApi } from "./archivesApi";
import { createTestStore } from "../../../test/testStore";
import { jsonResponse, stubFetch } from "../../../test/fetchStub";

const load = async (rows: unknown[]) => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  const store = createTestStore();
  stubFetch(() => jsonResponse({ success: true, data: rows, meta: { total: rows.length, page: 1, limit: 10, totalPages: 1 } }));
  const { data } = await store.dispatch(archivesApi.endpoints.allArchives.initiate({ page: 1, limit: 10 }));
  return data?.data ?? [];
};

afterEach(() => vi.restoreAllMocks());

describe("archivesApi.allArchives: a STUDENT row as the backend sends it", () => {
  // The shape seen in Swagger "Try it out" (2026-12-15): leaveReason is the
  // Reason record's name, leaveNote and reason carry the same free text,
  // archivedBy and deletedByName are null and only deletedById is set.
  const studentRow = {
    id: "stu-1",
    name: "Ali Valiyev",
    phone: "+998900000001",
    role: "STUDENT",
    branch: "New Uzbekistan",
    balance: 0,
    leaveReason: null,
    leaveReasonId: null,
    leaveNote: "Oqishni tugatgan !",
    reason: "Oqishni tugatgan !",
    reasonId: null,
    archivedBy: null,
    archivedAt: "2026-10-07T11:36:46+05:00",
    deletedBy: null,
    deletedByName: null,
    deletedById: "user-1",
    deletedAt: "2026-10-07T11:36:46+05:00",
  };

  it("takes the free text as the comment, not as a reason, and keeps the staff id", async () => {
    const [row] = await load([studentRow]);

    expect(row).toMatchObject({
      id: "stu-1",
      name: "Ali Valiyev",
      role: "STUDENT",
      branch: { id: "", name: "New Uzbekistan" },
      reason: null,
      reasonId: null,
      comment: "Oqishni tugatgan !",
      archivedBy: null,
      archivedById: "user-1",
      archivedAt: "2026-10-07T11:36:46+05:00",
    });
  });

  it("uses the Reason record's name and its id when a reason is attached", async () => {
    const [row] = await load([{ ...studentRow, leaveReason: "Moved away", leaveReasonId: "reason-3", leaveNote: "Went abroad" }]);

    expect(row.reason).toEqual({ id: "reason-3", name: "Moved away" });
    expect(row.reasonId).toBe("reason-3");
    expect(row.comment).toBe("Went abroad");
  });

  it("drops the reason name the app prepends to the note", async () => {
    const [row] = await load([
      { ...studentRow, leaveReason: "Moved away", leaveReasonId: "reason-3", leaveNote: "Moved away — went abroad" },
    ]);

    expect(row.reason?.name).toBe("Moved away");
    expect(row.comment).toBe("went abroad");
  });

  it("splits a note that carries both halves when no reason record is attached", async () => {
    const [row] = await load([{ ...studentRow, leaveNote: "Too far — bus is late" }]);

    expect(row.reason).toEqual({ id: "", name: "Too far" });
    expect(row.comment).toBe("bus is late");
  });

  it("prefers a staff name when the backend does send one", async () => {
    const [row] = await load([{ ...studentRow, deletedByName: "Aziza Karimova" }]);

    expect(row.archivedBy).toEqual({ id: "", name: "Aziza Karimova" });
    expect(row.archivedById).toBe("user-1");
  });

  it("reads the id from `id` when the row has no role-specific id", async () => {
    const [row] = await load([studentRow]);

    expect(row.id).toBe("stu-1");
  });
});

describe("archivesApi.allArchives: rows without the leave fields keep the older reading", () => {
  it("splits '<reason> — <comment>' out of `reason` and reads archivedBy as an object", async () => {
    const [row] = await load([
      {
        id: "t-1",
        name: "Teacher One",
        role: "TEACHER",
        teacherId: "teacher-9",
        reason: "Resigned — personal",
        archivedBy: { id: "u-2", name: "Admin Two" },
        archivedAt: "2026-11-01T09:00:00+05:00",
      },
    ]);

    expect(row.id).toBe("teacher-9");
    expect(row.reason?.name).toBe("Resigned");
    expect(row.comment).toBe("personal");
    expect(row.archivedBy).toEqual({ id: "u-2", name: "Admin Two" });
    expect(row.archivedById).toBe("u-2");
  });
});
