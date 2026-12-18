import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubFetch, type SentRequest } from "../../../test/fetchStub";
import { renderWithStore } from "../../../test/renderWithStore";
import { baseApi } from "../../../app/api/baseApi";
import { store } from "../../../app/store";
import { ToastProvider } from "../../../Context/ToastContext";
import { StudentBalanceActionDrawer } from "./StudentBalanceActionDrawer";

const payment = {
  id: "p1",
  amount: 170000,
  date: "2026-04-15T00:00:00.000Z",
  status: "COMPLETED",
  group: { id: "g1", name: "Deep Science" },
};

const renderDrawer = (onClose = vi.fn()) =>
  renderWithStore(
    <ToastProvider>
      <StudentBalanceActionDrawer
        action="return"
        onClose={onClose}
        studentId="s1"
        studentName="Test Student"
        memberships={[]}
      />
    </ToastProvider>,
  );

const answerWithPayment = (request: SentRequest) => {
  if (request.url.includes("/students/s1/payments")) {
    return jsonResponse({
      success: true,
      data: [payment, { ...payment, id: "p2", status: "REFUNDED" }],
      meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
    });
  }
  if (request.url.includes("/return-money")) return jsonResponse({ success: true });
  return jsonResponse({ success: true, data: [] });
};

beforeEach(() => {
  store.dispatch(baseApi.util.resetApiState());
});

describe("StudentBalanceActionDrawer: return money", () => {
  it("returns the selected completed payment using the return-money endpoint", async () => {
    const { requests } = stubFetch(answerWithPayment);
    const onClose = vi.fn();
    renderDrawer(onClose);

    await screen.findByRole("option", { name: /Deep Science/ });
    expect(screen.getAllByRole("option")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Return money" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const returned = requests.filter((request) => request.method === "POST" && request.url.includes("/return-money"));
    expect(returned).toHaveLength(1);
    expect(returned[0].url).toMatch(/\/finance\/payments\/p1\/return-money$/);
    expect(returned[0].body).toBe("");
    expect(requests.some((request) => request.url.includes("/finance/withdrawals"))).toBe(false);
  });

  it("shows a server error and keeps the drawer open when the return is rejected", async () => {
    const { requests } = stubFetch((request) =>
      request.url.includes("/return-money")
        ? jsonResponse({ success: false, error: "Payment cannot be returned", statusCode: 409 }, { status: 409 })
        : answerWithPayment(request),
    );
    const onClose = vi.fn();
    renderDrawer(onClose);

    await screen.findByRole("option", { name: /Deep Science/ });
    fireEvent.click(screen.getByRole("button", { name: "Return money" }));

    expect(await screen.findAllByText(/Payment cannot be returned/)).not.toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    expect(requests.some((request) => request.url.includes("/return-money"))).toBe(true);
  });
});
