import { addCalendarDays, isValidIsoDate } from "./date-utils.js";
import type {
  CalendarException,
  GanttProject,
  IsoDate,
  ParsedIcsEvent,
  ProjectCalendar,
} from "./types.js";

const MAKEUP_WORKDAY_RE = /補班|補行上班|調整上班|補上班|working\s*weekend|make-?up\s*work/i;
const LEAVE_OR_HOLIDAY_RE = /休假|放假|國定假日|例假|公休|特休|年假|請假|holiday|pto|leave|vacation|off/i;

export interface ParseIcsOptions {
  mode?: "holiday_calendar" | "personal_calendar";
  rruleYearStart?: number;
  rruleYearEnd?: number;
}

/**
 * Unfolds RFC 5545 lines (CRLF/LF followed by single space or tab).
 */
export function unfoldIcsLines(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const unfolded = normalized.replace(/\n[ \t]/g, "");
  return unfolded.split("\n").map((l) => l.trim()).filter(Boolean);
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDateValue(rawVal: string, paramsPart: string): {
  date: IsoDate;
  isAllDay: boolean;
} | null {
  const val = rawVal.trim();
  const dateOnlyMatch = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  const isAllDayParam = /VALUE=DATE\b/i.test(paramsPart);
  if (dateOnlyMatch) {
    const iso = `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
    if (!isValidIsoDate(iso)) return null;
    return { date: iso, isAllDay: true };
  }
  const dateTimeMatch = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (dateTimeMatch) {
    const iso = `${dateTimeMatch[1]}-${dateTimeMatch[2]}-${dateTimeMatch[3]}`;
    if (!isValidIsoDate(iso)) return null;
    return { date: iso, isAllDay: isAllDayParam };
  }
  return null;
}

function classifyEvent(
  summary: string,
  isAllDay: boolean,
  mode: "holiday_calendar" | "personal_calendar"
): ParsedIcsEvent["classification"] {
  if (MAKEUP_WORKDAY_RE.test(summary)) {
    return "working_weekend";
  }
  if (mode === "holiday_calendar") {
    return isAllDay || LEAVE_OR_HOLIDAY_RE.test(summary) ? "holiday" : "other";
  }
  return LEAVE_OR_HOLIDAY_RE.test(summary) ? "leave" : "other";
}

function parseRruleYearly(rrule: string): boolean {
  return /(?:^|;)FREQ=YEARLY(?:;|$)/i.test(rrule);
}

export function parseIcs(
  icsText: string,
  options: ParseIcsOptions = {}
): ParsedIcsEvent[] {
  const mode = options.mode ?? "holiday_calendar";
  const yearStart = options.rruleYearStart ?? 2025;
  const yearEnd = options.rruleYearEnd ?? 2028;

  const lines = unfoldIcsLines(icsText);
  const events: ParsedIcsEvent[] = [];

  let inEvent = false;
  let uid = "";
  let summary = "";
  let dtStart: { date: IsoDate; isAllDay: boolean } | null = null;
  let dtEnd: { date: IsoDate; isAllDay: boolean } | null = null;
  let rrule = "";

  const flushEvent = () => {
    if (!dtStart) return;
    const startIso = dtStart.date;
    let endIso = startIso;
    if (dtEnd) {
      if (dtEnd.isAllDay && dtEnd.date > startIso) {
        // RFC 5545 all-day DTEND is exclusive
        endIso = addCalendarDays(dtEnd.date, -1);
      } else if (dtEnd.date >= startIso) {
        endIso = dtEnd.date;
      }
    }

    const cleanSummary = unescapeIcsText(summary || "Untitled Event");
    const classification = classifyEvent(cleanSummary, dtStart.isAllDay, mode);

    if (rrule && parseRruleYearly(rrule)) {
      const startYear = Number(startIso.slice(0, 4));
      const spanDays =
        endIso >= startIso
          ? Math.round(
              (Date.parse(`${endIso}T00:00:00Z`) -
                Date.parse(`${startIso}T00:00:00Z`)) /
                86_400_000
            )
          : 0;
      const mmdd = startIso.slice(4); // -MM-DD
      for (let yr = Math.max(startYear, yearStart); yr <= yearEnd; yr++) {
        const occStart = `${yr}${mmdd}`;
        if (!isValidIsoDate(occStart)) continue;
        const occEnd = addCalendarDays(occStart, spanDays);
        events.push({
          uid: `${uid || cleanSummary}-${yr}`,
          summary: cleanSummary,
          start: occStart,
          end: occEnd,
          isAllDay: dtStart.isAllDay,
          classification,
        });
      }
    } else {
      events.push({
        uid: uid || `${cleanSummary}-${startIso}`,
        summary: cleanSummary,
        start: startIso,
        end: endIso,
        isAllDay: dtStart.isAllDay,
        classification,
      });
    }
  };

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      uid = "";
      summary = "";
      dtStart = null;
      dtEnd = null;
      rrule = "";
      continue;
    }
    if (line === "END:VEVENT") {
      if (inEvent) flushEvent();
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx);
    const valPart = line.slice(colonIdx + 1);
    const [propName, ...paramTokens] = keyPart.split(";");
    const paramsStr = paramTokens.join(";");
    const upperProp = propName.toUpperCase();

    if (upperProp === "UID") uid = valPart.trim();
    else if (upperProp === "SUMMARY") summary = valPart;
    else if (upperProp === "DTSTART") dtStart = parseIcsDateValue(valPart, paramsStr);
    else if (upperProp === "DTEND") dtEnd = parseIcsDateValue(valPart, paramsStr);
    else if (upperProp === "RRULE") rrule = valPart.trim();
  }

  return events;
}

export function mergeIcsIntoCalendar(
  calendar: ProjectCalendar,
  events: ParsedIcsEvent[],
  sourceId?: string
): ProjectCalendar {
  const holidayMap = new Map<IsoDate, CalendarException>();
  for (const h of calendar.holidays) holidayMap.set(h.date, h);

  const makeupMap = new Map<IsoDate, CalendarException>();
  for (const w of calendar.workingWeekends) makeupMap.set(w.date, w);

  for (const ev of events) {
    if (ev.classification !== "holiday" && ev.classification !== "working_weekend") {
      continue;
    }
    let cur = ev.start;
    while (cur <= ev.end) {
      const exc: CalendarException = {
        date: cur,
        name: ev.summary,
        source: "ics",
        ...(sourceId ? { sourceId } : {}),
      };
      if (ev.classification === "working_weekend") {
        makeupMap.set(cur, exc);
        holidayMap.delete(cur);
      } else {
        if (!makeupMap.has(cur)) {
          holidayMap.set(cur, exc);
        }
      }
      cur = addCalendarDays(cur, 1);
    }
  }

  return {
    ...calendar,
    holidays: Array.from(holidayMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    workingWeekends: Array.from(makeupMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
  };
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function toIcsCompactDate(iso: IsoDate): string {
  return iso.replace(/-/g, "");
}

export function exportProjectToIcs(
  project: GanttProject,
  options: { milestonesOnly?: boolean } = {}
): string {
  const milestonesOnly = options.milestonesOnly ?? false;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//only_gantt//Gantt Schedule//ZH",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(project.project.name)}`,
  ];

  for (const task of project.tasks) {
    if (task.type === "summary") continue;
    if (milestonesOnly && task.type !== "milestone") continue;
    if (!task.start || !task.end) continue;

    const dtStart = toIcsCompactDate(task.start);
    const dtEndExclusive = toIcsCompactDate(addCalendarDays(task.end, 1));
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${project.project.id}-${task.id}@onlygantt.local`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEndExclusive}`);
    lines.push(`SUMMARY:${escapeIcsText(task.title)}`);
    if (task.notesMarkdown) {
      lines.push(`DESCRIPTION:${escapeIcsText(task.notesMarkdown)}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
