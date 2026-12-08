import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { StudentFinanceHistoryEntry } from "../../../app/api/studentsApi/types";
import { renderWithStore } from "../../../test/renderWithStore";
import { MonthlyBalance, OutstandingBalanceCard } from "./BalanceCards";

const noop = () => undefined;

const renderBalance = (balance: number) =>
  renderWithStore(<OutstandingBalanceCard balance={balance} onPrintNotice={noop} />);

describe("OutstandingBalanceCard", () => {
  it("shows a real debt as outstanding, with the print button", () => {
    renderBalance(-300000);

    expect(screen.getByText("Outstanding balance")).toBeTruthy();
    expect(screen.getByRole("button", { name: /print payment notice/i })).toBeTruthy();
  });

  it("shows a paid student as fully paid", () => {
    renderBalance(0);

    expect(screen.getByText("Fully paid")).toBeTruthy();
    expect(screen.queryByText("Outstanding balance")).toBeNull();
  });

  // A prorated monthly charge leaves a fraction behind: the student paid every
  // sum on the screen and still sat at -0.3, so the card was drawn as a red debt
  // that said "0 UZS".
  it("does not call a student who is left with a fraction of a sum a debtor", () => {
    renderBalance(-0.3);

    expect(screen.getByText("Fully paid")).toBeTruthy();
    expect(screen.queryByText("Outstanding balance")).toBeNull();
    expect(screen.queryByRole("button", { name: /print payment notice/i })).toBeNull();
    expect(screen.getByText("0 UZS")).toBeTruthy();
  });

  it("does not call a student with a fraction of credit a creditor", () => {
    renderBalance(0.2);

    expect(screen.getByText("Fully paid")).toBeTruthy();
  });

  it("still shows the credit of a student who paid ahead", () => {
    renderBalance(150000);

    expect(screen.getByText("Credit balance")).toBeTruthy();
  });
});

const entry = (month: string, monthBalance: number): StudentFinanceHistoryEntry => ({
  month, debts: [], payments: [], totalDebt: 0, totalPaid: 0, monthBalance, runningBalance: monthBalance,
});

// The card whose label is "2026 M10" etc.; its border carries the tone.
const cardOf = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe("MonthlyBalance", () => {
  it("colours a month by its balance: red for a debt, yellow for zero, green for credit", () => {
    renderWithStore(
      <MonthlyBalance rows={[entry("2026-10", -300000), entry("2026-09", 0), entry("2026-08", 50000)]} />,
    );

    expect(cardOf("2026 M10").style.border).toContain("--color-danger");
    expect(cardOf("2026 M09").style.border).toContain("--color-warning");
    expect(cardOf("2026 M08").style.border).toContain("--color-success");
  });

  it("keeps a month that is short by a fraction of a sum out of the red", () => {
    renderWithStore(<MonthlyBalance rows={[entry("2026-10", -0.4), entry("2026-09", 0.3)]} />);

    expect(cardOf("2026 M10").style.border).toContain("--color-warning");
    expect(cardOf("2026 M09").style.border).toContain("--color-warning");
    // ... and shows it as 0, not as "-0.4"
    expect(screen.getAllByText("0")).toHaveLength(2);
  });
});
