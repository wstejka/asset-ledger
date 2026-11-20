const DAY_MS = 86_400_000;
const warsawDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** UTC is only an integer calendar-day coordinate, never a local elapsed-hour count. */
function calendarUtc(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(0);
  value.setUTCFullYear(year, month - 1, day);
  return value;
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  return calendarUtc(value).toISOString().slice(0, 10) === value;
}

export function assertCalendarDate(value: string): void {
  if (!isCalendarDate(value)) throw new RangeError("Invalid calendar date; expected YYYY-MM-DD");
}

export function calendarDaysBetween(start: string, end: string): number {
  assertCalendarDate(start);
  assertCalendarDate(end);
  return (calendarUtc(end).getTime() - calendarUtc(start).getTime()) / DAY_MS;
}

export function addCalendarYears(date: string, years: number): string {
  assertCalendarDate(date);
  if (!Number.isInteger(years)) throw new RangeError("Years must be an integer");
  const year = Number(date.slice(0, 4)) + years;
  const result = `${String(year).padStart(4, "0")}${date.slice(4)}`;
  // Verified sale windows exclude February 29 purchases; do not invent a rollover rule.
  assertCalendarDate(result);
  return result;
}

export function shiftCalendarMonth(month: string, offset: number): string {
  assertCalendarDate(`${month}-01`);
  if (!Number.isInteger(offset)) throw new RangeError("Month offset must be an integer");
  const value = calendarUtc(`${month}-01`);
  value.setUTCMonth(value.getUTCMonth() + offset);
  const result = value.toISOString().slice(0, 7);
  assertCalendarDate(`${result}-01`);
  return result;
}

export function selectValuationDate(instant: Date | string = new Date()): string {
  if (typeof instant === "string" && !instant.endsWith("Z")) {
    throw new RangeError("Expected an explicit UTC instant");
  }
  const value = typeof instant === "string" ? new Date(instant) : instant;
  if (!Number.isFinite(value.getTime())) throw new RangeError("Invalid UTC instant");
  const parts = warsawDateFormatter.formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes): string => {
    const found = parts.find((entry) => entry.type === type);
    if (!found) throw new RangeError("Unable to select Warsaw date");
    return found.value;
  };
  const result = `${part("year")}-${part("month")}-${part("day")}`;
  assertCalendarDate(result);
  return result;
}
