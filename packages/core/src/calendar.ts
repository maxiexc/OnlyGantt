import {
  addCalendarDays,
  compareIsoDate,
  getDayOfWeek,
} from "./date-utils.js";
import type { DateRange, IsoDate, ProjectCalendar } from "./types.js";

const MAX_SEARCH_DAYS = 3650;

export function isDateInRanges(date: IsoDate, ranges?: DateRange[]): boolean {
  if (!ranges || ranges.length === 0) return false;
  for (const r of ranges) {
    if (date >= r.start && date <= r.end) {
      return true;
    }
  }
  return false;
}

/**
 * Determines whether a given YYYY-MM-DD date is a working day.
 * Priority:
 * 1. Member personal leave / extraBlockedRanges (if provided) -> non-working
 * 2. Explicit holidays -> non-working
 * 3. Taiwan-style workingWeekends (補班日) -> working (overrides weekend)
 * 4. Standard workWeek (e.g., Mon-Fri = [1,2,3,4,5])
 */
export function isWorkingDay(
  date: IsoDate,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): boolean {
  if (isDateInRanges(date, extraBlockedRanges)) {
    return false;
  }
  if (calendar.holidays.some((h) => h.date === date)) {
    return false;
  }
  if (calendar.workingWeekends.some((w) => w.date === date)) {
    return true;
  }
  const dow = getDayOfWeek(date);
  return calendar.workWeek.includes(dow);
}

export function nextWorkingDay(
  date: IsoDate,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): IsoDate {
  let cur = date;
  for (let i = 0; i < MAX_SEARCH_DAYS; i++) {
    if (isWorkingDay(cur, calendar, extraBlockedRanges)) {
      return cur;
    }
    cur = addCalendarDays(cur, 1);
  }
  throw new Error(`No working day found forward from ${date}`);
}

export function prevWorkingDay(
  date: IsoDate,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): IsoDate {
  let cur = date;
  for (let i = 0; i < MAX_SEARCH_DAYS; i++) {
    if (isWorkingDay(cur, calendar, extraBlockedRanges)) {
      return cur;
    }
    cur = addCalendarDays(cur, -1);
  }
  throw new Error(`No working day found backward from ${date}`);
}

/**
 * Moves a date by `signedWorkdays` working days (excluding start date when stepping).
 * Positive steps move forward; negative steps move backward.
 */
export function stepWorkingDays(
  date: IsoDate,
  signedWorkdays: number,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): IsoDate {
  if (signedWorkdays === 0) {
    return date;
  }
  const dir = signedWorkdays > 0 ? 1 : -1;
  let remaining = Math.abs(signedWorkdays);
  let cur = date;
  for (let i = 0; i < MAX_SEARCH_DAYS && remaining > 0; i++) {
    cur = addCalendarDays(cur, dir);
    if (isWorkingDay(cur, calendar, extraBlockedRanges)) {
      remaining--;
    }
  }
  if (remaining > 0) {
    throw new Error(`Exceeded max working-day search from ${date}`);
  }
  return cur;
}

/**
 * Given a start date and inclusive working-day duration, returns the inclusive finish date.
 * - For milestones (durationWorkdays === 0), returns the snapped working day (or start).
 * - For durationWorkdays === 1, returns the snapped start working day.
 */
export function finishFromStart(
  start: IsoDate,
  durationWorkdays: number,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): IsoDate {
  const snappedStart = nextWorkingDay(start, calendar, extraBlockedRanges);
  if (durationWorkdays <= 1) {
    return snappedStart;
  }
  return stepWorkingDays(
    snappedStart,
    durationWorkdays - 1,
    calendar,
    extraBlockedRanges
  );
}

/**
 * Given an inclusive finish date and working-day duration, returns the inclusive start date.
 */
export function startFromFinish(
  end: IsoDate,
  durationWorkdays: number,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): IsoDate {
  const snappedEnd = prevWorkingDay(end, calendar, extraBlockedRanges);
  if (durationWorkdays <= 1) {
    return snappedEnd;
  }
  return stepWorkingDays(
    snappedEnd,
    -(durationWorkdays - 1),
    calendar,
    extraBlockedRanges
  );
}

/**
 * Counts working days inclusively between start and end.
 */
export function countWorkingDaysInclusive(
  start: IsoDate,
  end: IsoDate,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): number {
  if (compareIsoDate(end, start) < 0) return 0;
  let count = 0;
  let cur = start;
  while (cur <= end) {
    if (isWorkingDay(cur, calendar, extraBlockedRanges)) {
      count++;
    }
    cur = addCalendarDays(cur, 1);
  }
  return count;
}

/**
 * Signed working-day difference from `a` to `b`.
 * Example: if `a` is Friday and `b` is next Monday (with Sat/Sun off), returns 1.
 */
export function workdayDiff(
  a: IsoDate,
  b: IsoDate,
  calendar: ProjectCalendar,
  extraBlockedRanges?: DateRange[]
): number {
  const cmp = compareIsoDate(a, b);
  if (cmp === 0) return 0;
  const dir = cmp < 0 ? 1 : -1;
  const low = cmp < 0 ? a : b;
  const high = cmp < 0 ? b : a;
  let count = 0;
  let cur = addCalendarDays(low, 1);
  while (cur <= high) {
    if (isWorkingDay(cur, calendar, extraBlockedRanges)) {
      count++;
    }
    cur = addCalendarDays(cur, 1);
  }
  return dir * count;
}
