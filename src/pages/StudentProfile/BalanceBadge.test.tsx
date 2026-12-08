import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BalanceBadge } from "./StudentProfile";

const RED = "rgb(239, 68, 68)"; // #ef4444
const GREY = "rgb(107, 114, 128)"; // #6b7280
const GREEN = "rgb(22, 163, 74)"; // #16a34a

const colourOf = (amount: number) => {
  const { container } = render(<BalanceBadge amount={amount} />);
  return (container.firstElementChild as HTMLElement).style.backgroundColor;
};

describe("StudentProfile balance badge", () => {
  it("is red for a debt, grey for zero and green for credit", () => {
    expect(colourOf(-300000)).toBe(RED);
    expect(colourOf(0)).toBe(GREY);
    expect(colourOf(150000)).toBe(GREEN);
  });

  // The student paid every sum on the screen but a prorated charge left -0.3: the
  // badge said "0 UZS" in red.
  it("is grey 0 UZS, not a red debt, for a fraction of a sum", () => {
    expect(colourOf(-0.3)).toBe(GREY);
    expect(screen.getByText("0 UZS")).toBeTruthy();
  });

  it("is grey, not green, for a fraction of credit", () => {
    expect(colourOf(0.4)).toBe(GREY);
  });
});
