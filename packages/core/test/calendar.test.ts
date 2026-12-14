import { describe, expect, it } from "vitest";
import {
  countWorkingDaysInclusive,
  finishFromStart,
  isWorkingDay,
  startFromFinish,
  stepWorkingDays,
  workdayDiff,
} from "../src/calendar.js";
import type { ProjectCalendar } from "../src/types.js";

const twCalendar: ProjectCalendar = {
  timezone: "Asia/Taipei",
  workWeek: [1, 2, 3, 4, 5],
  holidays: [
    { date: "2026-12-25", name: "行憲紀念日", source: "ics" },
    { date: "2027-01-01", name: "元旦", source: "ics" },
  ],
  workingWeekends: [
    { date: "2026-12-19", name: "補班日", source: "ics" },
  ],
  icsSources: [],
};

describe("calendar workday calculations", () => {
  it("recognizes weekends, holidays, and Taiwan makeup workdays (補班日)", () => {
    expect(isWorkingDay("2026-12-12", twCalendar)).toBe(false); // Saturday
    expect(isWorkingDay("2026-12-19", twCalendar)).toBe(true); // Makeup Saturday
    expect(isWorkingDay("2026-12-25", twCalendar)).toBe(false); // Holiday Friday
    expect(isWorkingDay("2027-01-01", twCalendar)).toBe(false); // New Year Friday
  });

  it("respects member personal leave ranges when passed as extraBlockedRanges", () => {
    const aliceLeaves = [{ start: "2026-12-24", end: "2026-12-26" }];
    expect(isWorkingDay("2026-12-24", twCalendar)).toBe(true);
    expect(isWorkingDay("2026-12-24", twCalendar, aliceLeaves)).toBe(false);
    expect(
      finishFromStart("2026-12-24", 1, twCalendar, aliceLeaves)
    ).toBe("2026-12-28");
  });

  it("computes finishFromStart and startFromFinish across makeup days and holidays", () => {
    // 12/14 Mon + 6 workdays = 12/19 Sat (補班日)
    expect(finishFromStart("2026-12-14", 6, twCalendar)).toBe("2026-12-19");
    expect(startFromFinish("2026-12-19", 6, twCalendar)).toBe("2026-12-14");

    // 12/24 Thu + 2 workdays skips 12/25 holiday + 12/26-27 weekend -> 12/28 Mon
    expect(finishFromStart("2026-12-24", 2, twCalendar)).toBe("2026-12-28");
    expect(countWorkingDaysInclusive("2026-12-24", "2026-12-28", twCalendar)).toBe(2);
  });

  it("steps working days forward/backward and calculates signed workdayDiff", () => {
    expect(stepWorkingDays("2026-12-18", 1, twCalendar)).toBe("2026-12-19");
    expect(stepWorkingDays("2026-12-19", 1, twCalendar)).toBe("2026-12-21");
    expect(stepWorkingDays("2026-12-28", -1, twCalendar)).toBe("2026-12-24");
    expect(workdayDiff("2026-12-24", "2026-12-28", twCalendar)).toBe(1);
    expect(workdayDiff("2026-12-28", "2026-12-24", twCalendar)).toBe(-1);
  });
});
