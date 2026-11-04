export const DAY_MS = 86_400_000;
export const MINSK_OFFSET_MS = 3 * 3_600_000;

export function todayUtc(now: Date = new Date()): Date {
  return new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS);
}

export function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseDateOnly(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

export function maxDate(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

/** Start of the day in Europe/Minsk (as UTC) for a calendar date. */
export function minskDayStart(dateOnly: Date): Date {
  return new Date(dateOnly.getTime() - MINSK_OFFSET_MS);
}

/** Calendar date in Europe/Minsk for a point in time (as UTC midnight). */
export function minskDateOf(instant: Date): Date {
  const shifted = instant.getTime() + MINSK_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS);
}

/** Monday of the week (UTC midnight of the calendar date) containing the date. */
export function weekMonday(dateOnly: Date): Date {
  const dow = (dateOnly.getUTCDay() + 6) % 7;
  return addDays(dateOnly, -dow);
}

/** ISO week in yyyy-ww format for a Monday. */
export function isoWeekLabel(monday: Date): string {
  const thursday = addDays(monday, 3);
  const year = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const week = Math.floor((thursday.getTime() - jan1.getTime()) / DAY_MS / 7) + 1;
  return `${year}-${String(week).padStart(2, '0')}`;
}

export function weekRange(anyDate: Date): { monday: Date; fromInstant: Date; toInstant: Date; label: string } {
  const monday = weekMonday(anyDate);
  return {
    monday,
    fromInstant: minskDayStart(monday),
    toInstant: minskDayStart(addDays(monday, 7)),
    label: isoWeekLabel(monday),
  };
}

export function money(value: { toString(): string } | number | string | null | undefined): string {
  return Number(value ?? 0).toFixed(2);
}
