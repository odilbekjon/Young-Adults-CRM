import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./ToastContext";

const Buttons = () => {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.success("Saved")}>success</button>
      <button onClick={() => toast.error("Could not save")}>error</button>
      <button onClick={() => toast.showToast("Heads up", "warning")}>warning</button>
    </>
  );
};

const show = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const toastText = () => screen.queryByRole("alert")?.textContent ?? null;
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  render(<ToastProvider><Buttons /></ToastProvider>);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Toast: it shows for a moment and goes away by itself", () => {
  it("a success toast is gone after 2 seconds", () => {
    show("success");
    expect(toastText()).toBe("Saved");

    wait(1900);
    expect(toastText()).toBe("Saved");

    wait(200);
    expect(toastText()).toBeNull();
  });

  it("a warning toast is gone after 2.5 seconds", () => {
    show("warning");
    wait(2400);
    expect(toastText()).toBe("Heads up");

    wait(200);
    expect(toastText()).toBeNull();
  });

  it("an error toast stays longer, to be read, and then goes too", () => {
    show("error");
    wait(3900);
    expect(toastText()).toBe("Could not save");

    wait(200);
    expect(toastText()).toBeNull();
  });

  it("goes away although the pointer rests on it (the library's own clock stops there)", () => {
    show("success");
    const alert = screen.getByRole("alert");
    fireEvent.mouseEnter(alert.parentElement as HTMLElement);

    wait(2100);
    expect(toastText()).toBeNull();
  });

  it("goes away although the window lost focus meanwhile", () => {
    show("success");
    act(() => { window.dispatchEvent(new Event("blur")); });

    wait(2100);
    expect(toastText()).toBeNull();
  });

  it("a newer toast replaces the older one and gets its whole time", () => {
    show("success");
    wait(1500);
    show("warning");
    expect(toastText()).toBe("Heads up");

    // the success toast's 2 s would have run out here; the warning's has not
    wait(1000);
    expect(toastText()).toBe("Heads up");

    wait(1600);
    expect(toastText()).toBeNull();
  });

  it("a click elsewhere on the page does not cut it short", () => {
    show("success");
    fireEvent.click(document.body);
    expect(toastText()).toBe("Saved");

    wait(2100);
    expect(toastText()).toBeNull();
  });

  it("closes at once on its close button", () => {
    show("success");
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(toastText()).toBeNull();
  });
});
