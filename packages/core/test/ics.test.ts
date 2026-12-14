import { describe, expect, it } from "vitest";
import {
  exportProjectToIcs,
  mergeIcsIntoCalendar,
  parseIcs,
} from "../src/ics.js";
import type { GanttProject, ProjectCalendar } from "../src/types.js";

const SAMPLE_TW_ICS = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:tw-makeup-1219",
  "DTSTART;VALUE=DATE:20261219",
  "DTEND;VALUE=DATE:20261220",
  "SUMMARY:調整補行上班",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:tw-const-1225",
  "DTSTART;VALUE=DATE:20261225",
  "DTEND;VALUE=DATE:20261226",
  "SUMMARY:行憲紀",
  " 念日",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:tw-newyear",
  "DTSTART;VALUE=DATE:20260101",
  "DTEND;VALUE=DATE:20260102",
  "RRULE:FREQ=YEARLY",
  "SUMMARY:中華民國開國紀念日",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("iCalendar (.ics) parsing and export", () => {
  it("parses folded lines, exclusive all-day DTEND, makeup workdays, and yearly RRULE", () => {
    const events = parseIcs(SAMPLE_TW_ICS, {
      mode: "holiday_calendar",
      rruleYearStart: 2026,
      rruleYearEnd: 2027,
    });

    const makeup = events.find((e) => e.uid === "tw-makeup-1219");
    expect(makeup).toMatchObject({
      start: "2026-12-19",
      end: "2026-12-19",
      classification: "working_weekend",
    });

    const constDay = events.find((e) => e.uid === "tw-const-1225");
    expect(constDay).toMatchObject({
      summary: "行憲紀念日",
      start: "2026-12-25",
      end: "2026-12-25",
      classification: "holiday",
    });

    const ny2027 = events.find((e) => e.start === "2027-01-01");
    expect(ny2027?.classification).toBe("holiday");

    const cal: ProjectCalendar = {
      workWeek: [1, 2, 3, 4, 5],
      holidays: [],
      workingWeekends: [],
      icsSources: [],
    };
    const merged = mergeIcsIntoCalendar(cal, events, "ics-tw");
    expect(merged.workingWeekends.map((w) => w.date)).toContain("2026-12-19");
    expect(merged.holidays.map((h) => h.date)).toContain("2026-12-25");
    expect(merged.holidays.map((h) => h.date)).toContain("2027-01-01");
  });

  it("matches personal leave keywords in personal_calendar mode", () => {
    const personalIcs = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:pto-1",
      "DTSTART;VALUE=DATE:20261224",
      "DTEND;VALUE=DATE:20261227",
      "SUMMARY:Alice 特休 (PTO)",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:sync-1",
      "DTSTART:20261215T100000Z",
      "DTEND:20261215T110000Z",
      "SUMMARY:Weekly Sync",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const events = parseIcs(personalIcs, { mode: "personal_calendar" });
    expect(events[0]).toMatchObject({
      start: "2026-12-24",
      end: "2026-12-26",
      classification: "leave",
    });
    expect(events[1].classification).toBe("other");
  });

  it("exports project milestones cleanly to RFC 5545 .ics", () => {
    const proj: GanttProject = {
      schemaVersion: "1.0",
      project: { id: "p1", name: "測試專案", startDate: "2026-12-07" },
      calendar: { workWeek: [1, 2, 3, 4, 5], holidays: [], workingWeekends: [], icsSources: [] },
      resources: [],
      tasks: [
        {
          id: "t1",
          title: "開發",
          type: "task",
          scheduleMode: "auto",
          start: "2026-12-07",
          end: "2026-12-09",
          durationWorkdays: 3,
          progress: 0,
          status: "not_started",
          priority: "medium",
          dependencies: [],
          assignments: [],
        },
        {
          id: "m1",
          title: "正式上線",
          type: "milestone",
          scheduleMode: "auto",
          start: "2026-12-10",
          end: "2026-12-10",
          durationWorkdays: 0,
          progress: 0,
          status: "not_started",
          priority: "critical",
          dependencies: [],
          assignments: [],
        },
      ],
      baselines: [],
      viewConfig: {},
    };

    const ics = exportProjectToIcs(proj, { milestonesOnly: true });
    expect(ics).toContain("SUMMARY:正式上線");
    expect(ics).not.toContain("SUMMARY:開發");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261210");
    expect(ics).toContain("DTEND;VALUE=DATE:20261211");
  });
});
