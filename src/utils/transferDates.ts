import { toLocalISODate } from "./localDate";

// The calendar day before an ISO date (YYYY-MM-DD), by plain y/m/d arithmetic so
// the viewer's time zone can never shift it.
export const dayBefore = (iso: string): string => {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return toLocalISODate(new Date(year, month - 1, day - 1));
};

// The last day payment is calculated in the OLD group when the student leaves it on `moveFrom`
// (YYYY-MM-DD): the day before. Sent as the transfer's paymentEndDate it closes billing here on the
// day they leave.
//
// The NEW group is told no start date: the student joins on a trial lesson (PROBATION), and billing
// starts only when staff activate them there (see handleMoveStudent).
//
// `oldStart` is the day payment began in the old group (its paymentStartDate, else the join day). A
// move on or before it leaves no day to bill, and the backend refuses an end date before the start,
// so undefined is returned and the backend closes the group itself.
export const transferEndDate = (moveFrom: string, oldStart?: string | null): string | undefined => {
  const end = dayBefore(moveFrom);
  const start = oldStart ? oldStart.slice(0, 10) : "";
  return start && end < start ? undefined : end;
};
