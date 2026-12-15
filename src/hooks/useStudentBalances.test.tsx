import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { baseApi } from "../app/api/baseApi";
import { createTestStore } from "../test/testStore";
import { jsonResponse, stubFetch, type SentRequest } from "../test/fetchStub";
import { useStudentBalances } from "./useStudentBalances";

const studentIdOf = (request: SentRequest) => new URL(request.url).pathname.split("/").pop() ?? "";
const student = (id: string, balance: number) => ({ success: true, data: { id, balance } });

const setup = (handler: (request: SentRequest) => Response | Promise<Response>) => {
  const store = createTestStore();
  const stub = stubFetch(handler);
  const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
  return { ...stub, store, wrapper };
};

describe("useStudentBalances", () => {
  it("reads each student once, three at a time, and returns the balances", async () => {
    const { requests, wrapper } = setup((request) => jsonResponse(student(studentIdOf(request), -1000)));
    const { result } = renderHook(() => useStudentBalances(["s1", "s2", "s3", "s4"]), { wrapper });

    await waitFor(() => expect(Object.keys(result.current)).toHaveLength(4));
    expect(requests).toHaveLength(4);
    expect(result.current).toEqual({ s1: -1000, s2: -1000, s3: -1000, s4: -1000 });
  });

  it("stops reading the students of a page that is no longer shown", async () => {
    const { requests, wrapper } = setup(async (request) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return jsonResponse(student(studentIdOf(request), -5));
    });
    const { result, rerender } = renderHook(({ ids }: { ids: string[] }) => useStudentBalances(ids), {
      wrapper,
      initialProps: { ids: ["a1", "a2", "a3", "a4", "a5", "a6"] },
    });

    // the first batch (a1-a3) is in flight when the page changes
    await waitFor(() => expect(requests).toHaveLength(3));
    rerender({ ids: ["b1", "b2", "b3"] });

    await waitFor(() => expect(Object.keys(result.current)).toEqual(expect.arrayContaining(["b1", "b2", "b3"])));
    // a4-a6 were never asked for
    expect(requests.map(studentIdOf).sort()).toEqual(["a1", "a2", "a3", "b1", "b2", "b3"]);
  });

  it("asks for a student the page came back to, once its first walk was cut short", async () => {
    const { requests, wrapper } = setup(async (request) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return jsonResponse(student(studentIdOf(request), -5));
    });
    const { result, rerender } = renderHook(({ ids }: { ids: string[] }) => useStudentBalances(ids), {
      wrapper,
      initialProps: { ids: ["a1", "a2", "a3", "a4"] },
    });
    await waitFor(() => expect(requests).toHaveLength(3));
    rerender({ ids: ["b1"] });
    await waitFor(() => expect(result.current.b1).toBe(-5));
    rerender({ ids: ["a1", "a2", "a3", "a4"] });

    await waitFor(() => expect(result.current.a4).toBe(-5));
    expect(requests.map(studentIdOf).filter((id) => id === "a4")).toHaveLength(1);
  });

  it("reads the balances again when the list they belong to was reloaded (refreshKey changes)", async () => {
    let balance = -100;
    const { requests, store, wrapper } = setup((request) => jsonResponse(student(studentIdOf(request), balance)));
    const { result, rerender } = renderHook(({ refresh }: { refresh: number }) => useStudentBalances(["s1"], false, refresh), {
      wrapper,
      initialProps: { refresh: 1 },
    });
    await waitFor(() => expect(result.current.s1).toBe(-100));

    // a payment: the backend's balance changed and the list was reloaded
    balance = 0;
    // (the payment's tag invalidation drops the balance nobody is subscribed to)
    act(() => { store.dispatch(baseApi.util.invalidateTags(["student"])); });
    act(() => rerender({ refresh: 2 }));
    await waitFor(() => expect(result.current.s1).toBe(0));
    expect(requests).toHaveLength(2);
  });

  it("sends nothing while skipped", async () => {
    const { requests, wrapper } = setup((request) => jsonResponse(student(studentIdOf(request), 0)));
    renderHook(() => useStudentBalances(["s1"], true), { wrapper });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests).toHaveLength(0);
  });
});
