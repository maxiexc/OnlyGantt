import { describe, expect, it } from "vitest";
import { computeSchedule } from "../src/scheduler.js";
import type { GanttProject } from "../src/types.js";

function makeBaseProject(): GanttProject {
  return {
    schemaVersion: "1.0",
    project: { id: "p1", name: "Test", startDate: "2026-12-14" },
    calendar: {
      timezone: "Asia/Taipei",
      workWeek: [1, 2, 3, 4, 5],
      holidays: [{ date: "2026-12-25", name: "行憲紀念日", source: "ics" }],
      workingWeekends: [{ date: "2026-12-19", name: "補班日", source: "ics" }],
      icsSources: [],
    },
    resources: [
      {
        id: "res-alice",
        name: "Alice",
        defaultCapacityPct: 100,
        personalLeaves: [
          { id: "l1", start: "2026-12-24", end: "2026-12-26", label: "特休", source: "manual" },
        ],
      },
    ],
    tasks: [],
    baselines: [],
    viewConfig: {},
  };
}

describe("CPM scheduler", () => {
  it("calculates FS/SS/FF/SF dependencies, critical path, float, and WBS summary rollups", () => {
    const proj = makeBaseProject();
    proj.tasks = [
      {
        id: "sum",
        title: "總階段",
        type: "summary",
        scheduleMode: "auto",
        durationWorkdays: 0,
        progress: 0,
        status: "in_progress",
        priority: "high",
        dependencies: [],
        assignments: [],
      },
      {
        id: "a",
        parentId: "sum",
        title: "任務 A",
        type: "task",
        scheduleMode: "auto",
        durationWorkdays: 3, // 12/14..12/16
        progress: 100,
        status: "done",
        priority: "high",
        dependencies: [],
        assignments: [],
      },
      {
        id: "b",
        parentId: "sum",
        title: "任務 B (關鍵)",
        type: "task",
        scheduleMode: "auto",
        durationWorkdays: 4, // FS from A -> 12/17..12/21 (with 12/19 補班日)
        progress: 50,
        status: "in_progress",
        priority: "critical",
        dependencies: [{ predecessorId: "a", type: "FS", lagWorkdays: 0 }],
        assignments: [],
      },
      {
        id: "c",
        parentId: "sum",
        title: "任務 C (非關鍵)",
        type: "task",
        scheduleMode: "auto",
        durationWorkdays: 2, // SS+1d from A -> 12/15..12/16
        progress: 0,
        status: "not_started",
        priority: "low",
        dependencies: [{ predecessorId: "a", type: "SS", lagWorkdays: 1 }],
        assignments: [],
      },
      {
        id: "m",
        title: "交付里程碑",
        type: "milestone",
        scheduleMode: "auto",
        durationWorkdays: 0,
        progress: 0,
        status: "not_started",
        priority: "critical",
        dependencies: [
          { predecessorId: "b", type: "FS", lagWorkdays: 0 },
          { predecessorId: "c", type: "FS", lagWorkdays: 0 },
        ],
        assignments: [],
      },
    ];

    const res = computeSchedule(proj);
    expect(res.ok).toBe(true);
    expect(res.computedTasks["a"]).toMatchObject({
      start: "2026-12-14",
      end: "2026-12-16",
      isCritical: true,
      totalFloat: 0,
    });
    expect(res.computedTasks["b"]).toMatchObject({
      start: "2026-12-17",
      end: "2026-12-21",
      isCritical: true,
      totalFloat: 0,
    });
    expect(res.computedTasks["c"].isCritical).toBe(false);
    expect(res.computedTasks["c"].totalFloat).toBeGreaterThan(0);

    expect(res.computedTasks["sum"]).toMatchObject({
      start: "2026-12-14",
      end: "2026-12-21",
      isCritical: true,
    });
  });

  it("detects dependency cycles and returns CYCLE_DETECTED", () => {
    const proj = makeBaseProject();
    proj.tasks = [
      {
        id: "t1",
        title: "T1",
        type: "task",
        scheduleMode: "auto",
        durationWorkdays: 2,
        progress: 0,
        status: "not_started",
        priority: "medium",
        dependencies: [{ predecessorId: "t2", type: "FS", lagWorkdays: 0 }],
        assignments: [],
      },
      {
        id: "t2",
        title: "T2",
        type: "task",
        scheduleMode: "auto",
        durationWorkdays: 2,
        progress: 0,
        status: "not_started",
        priority: "medium",
        dependencies: [{ predecessorId: "t1", type: "FS", lagWorkdays: 0 }],
        assignments: [],
      },
    ];

    const res = computeSchedule(proj);
    expect(res.ok).toBe(false);
    expect(res.errors[0].code).toBe("CYCLE_DETECTED");
    expect(res.errors[0].taskIds).toEqual(expect.arrayContaining(["t1", "t2"]));
  });

  it("supports avoidMemberLeaves to skip Alice's personal leave and warns on FNLT violation", () => {
    const proj = makeBaseProject();
    proj.project.startDate = "2026-12-24";
    proj.tasks = [
      {
        id: "t1",
        title: "整合測試",
        type: "task",
        scheduleMode: "auto",
        durationWorkdays: 2,
        constraint: { type: "FNLT", date: "2026-12-28" },
        progress: 0,
        status: "not_started",
        priority: "critical",
        dependencies: [],
        assignments: [{ resourceId: "res-alice", allocationPct: 100 }],
        avoidMemberLeaves: true,
      },
    ];

    const res = computeSchedule(proj);
    // Skips 12/24-12/26 leave + 12/27 Sun -> starts 12/28, ends 12/29
    expect(res.computedTasks["t1"]).toMatchObject({
      start: "2026-12-28",
      end: "2026-12-29",
    });
    expect(res.warnings.length).toBe(1);
    expect(res.warnings[0].code).toBe("CONSTRAINT_CONFLICT");
  });

  it("preserves manual pinned dates", () => {
    const proj = makeBaseProject();
    proj.tasks = [
      {
        id: "m1",
        title: "Pinned Task",
        type: "task",
        scheduleMode: "manual",
        start: "2026-12-18",
        end: "2026-12-21",
        durationWorkdays: 3,
        progress: 20,
        status: "in_progress",
        priority: "medium",
        dependencies: [],
        assignments: [],
      },
    ];
    const res = computeSchedule(proj);
    expect(res.computedTasks["m1"]).toMatchObject({
      start: "2026-12-18",
      end: "2026-12-21",
    });
  });
});
