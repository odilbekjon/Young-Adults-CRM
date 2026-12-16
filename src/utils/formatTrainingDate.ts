// The backend returns training dates as full ISO datetimes, often with an offset
// ("2026-08-14T05:00:00+05:00"). Parsing with `new Date(...)` can roll the day depending on the
// viewer's timezone, so the leading YYYY-MM-DD is read straight from the string and formatted
// without ever constructing a local Date.
const DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})/;

export interface ParsedTrainingDate {
  year: number;
  month: number; // 1-12
  day: number;
}

export const parseTrainingDate = (value?: string | null): ParsedTrainingDate | null => {
  if (!value) return null;
  const match = DATE_PREFIX.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  return { year: Number(y), month: Number(m), day: Number(d) };
};

// DD.MM.YYYY, the order used everywhere else in the app (e.g. FlatStudents' formatDate).
export const formatTrainingDate = (value?: string | null): string => {
  const parsed = parseTrainingDate(value);
  if (!parsed) return "—";
  const dd = String(parsed.day).padStart(2, "0");
  const mm = String(parsed.month).padStart(2, "0");
  return `${dd}.${mm}.${parsed.year}`;
};

const daysInMonth = (year: number, month: number): number =>
  // month is 1-12; day 0 of the *next* month is the last day of this one.
  new Date(year, month, 0).getDate();

// Adds `months` (Course.months) to a YYYY-MM-DD-prefixed date and returns YYYY-MM-DD, to auto-fill
// a group's trainingEnd. Plain integer arithmetic (no `new Date` + setMonth), so no timezone drift;
// a start day missing from the target month (Jan 31 + 1 month) clamps to that month's last day.
export const addMonthsToIsoDate = (value: string, months: number): string | null => {
  const parsed = parseTrainingDate(value);
  if (!parsed || !Number.isFinite(months)) return null;
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + months;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  const day = Math.min(parsed.day, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};
