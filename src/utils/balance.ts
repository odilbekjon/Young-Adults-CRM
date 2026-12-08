export type BalanceStatus = "debtor" | "creditor" | "paid";

// Money is shown in whole sums, but the backend keeps fractions (a prorated monthly
// charge, say). A student who paid exactly what the screen said can be left with
// -0.3: "0 UZS" on screen, yet below zero - so he was drawn red as a debtor. Every
// amount that rounds to 0 sums is settled; this is also the number to show.
export const wholeSums = (amount: number | null | undefined): number => {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return 0;
  const sums = Math.round(amount);
  return sums === 0 ? 0 : sums; // never -0
};

export const classifyBalance = (balance: number | null | undefined): BalanceStatus => {
  const value = wholeSums(balance);
  if (value < 0) return "debtor";
  if (value > 0) return "creditor";
  return "paid";
};

export const BALANCE_STATUS_COLOR: Record<BalanceStatus, string> = {
  debtor: "var(--color-danger)",
  creditor: "var(--color-success)",
  paid: "var(--color-text-muted)",
};

export const getBalanceColor = (balance: number | null | undefined): string =>
  BALANCE_STATUS_COLOR[classifyBalance(balance)];

export const formatUZS = (amount: number | null | undefined): string =>
  `${(amount ?? 0).toLocaleString("uz-UZ")} UZS`;
