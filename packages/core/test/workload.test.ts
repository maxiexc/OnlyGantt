import { describe, expect, it } from "vitest";
import { computeSchedule } from "../src/scheduler.js";
import { computeWorkload } from "../src/workload.js";
import type { GanttProject } from "../src/types.js";

describe("resource workload & personal leave conflicts", () => {
  it("flags >100% daily overallocation and personal leave overlap", () => {
    const proj: GanttProject = {
      schemaVersion: "1.0",
      project: { id: "p1", name: "WL Test", startDate: "2026-12-22" },
      calendar: {
        workWeek: [1, 2, 3, 4, 5],
        holidays: [{ date: "2026-12-25", name: "行憲紀念日", source: "ics" }],
        workingWeekends: [],
        icsSources: [],
      },
      resources: [
        {
          id: "res-alice",
          name: "Alice",
          defaultCapacityPct: 100,
          personalLeaves: [
            { id: "lv1", start: "2026-12-24", end: "2026-12-24", label: "特休", source: "manual" },
          ],
        },
      ],
      tasks: [
        {
          id: "t1",
          title: "Task 1",
          type: "task",
          scheduleMode: "manual",
          start: "2026-12-22",
          end: "2026-12-24",
          durationWorkdays: 3,
          progress: 0,
          status: "in_progress",
          priority: "high",
          dependencies: [],
          assignments: [{ resourceId: "res-alice", allocationPct: 100 }],
          avoidMemberLeaves: false,
        },
        {
          id: "t2",
          title: "Task 2",
          type: "task",
          scheduleMode: "manual",
          start: "2026-12-23",
          end: "2026-12-23",
          durationWorkdays: 1,
          progress: 0,
          status: "in_progress",
          priority: "medium",
          dependencies: [],
          assignments: [{ resourceId: "res-alice", allocationPct: 50 }],
          avoidMemberLeaves: false,
        },
      ],
      baselines: [],
      viewConfig: {},
    };

    const schedule = computeSchedule(proj);
    const report = computeWorkload(proj, schedule);

    expect(report.byResource["res-alice"]["2026-12-23"]).toMatchObject({
      allocationPct: 150,
      isOverallocated: true,
      isLeaveConflict: false,
    });
    expect(report.byResource["res-alice"]["2026-12-24"]).toMatchObject({
      allocationPct: 100,
      isOverallocated: false,
      isLeaveConflict: true,
      leaveLabels: ["特休"],
    });
    expect(report.conflicts.some((c) => c.kind === "overallocation" && c.date === "2026-12-23")).toBe(true);
    expect(report.conflicts.some((c) => c.kind === "leave_conflict" && c.date === "2026-12-24")).toBe(true);
  });
});
