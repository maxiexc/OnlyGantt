import type { IsoDate } from "./types.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseIsoDate(value: IsoDate): Date {
  if (!isValidIsoDate(value)) {
    throw new Error(`Invalid ISO date: ${value}`);
  }
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function addCalendarDays(date: IsoDate, deltaDays: number): IsoDate {
  const dt = parseIsoDate(date);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDate(dt);
}

export function diffCalendarDays(start: IsoDate, end: IsoDate): number {
  const a = parseIsoDate(start).getTime();
  const b = parseIsoDate(end).getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

export function getDayOfWeek(date: IsoDate): number {
  return parseIsoDate(date).getUTCDay();
}

export function compareIsoDate(a: IsoDate, b: IsoDate): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function minIsoDate(a: IsoDate, b: IsoDate): IsoDate {
  return a <= b ? a : b;
}

export function maxIsoDate(a: IsoDate, b: IsoDate): IsoDate {
  return a >= b ? a : b;
}
