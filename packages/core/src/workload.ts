import { isWorkingDay } from "./calendar.js";
import { addCalendarDays } from "./date-utils.js";
import type {
  GanttProject,
  IsoDate,
  ScheduleResult,
  WorkloadCell,
  WorkloadConflict,
  WorkloadReport,
} from "./types.js";

export function computeWorkload(
  project: GanttProject,
  schedule: ScheduleResult,
  rangeStart?: IsoDate,
  rangeEnd?: IsoDate
): WorkloadReport {
  const start = rangeStart ?? schedule.projectStart;
  const end = rangeEnd ?? schedule.projectEnd;

  const byResource: Record<string, Record<IsoDate, WorkloadCell>> = {};
  const conflicts: WorkloadConflict[] = [];

  for (const res of project.resources) {
    byResource[res.id] = {};
    let cur = start;
    while (cur <= end) {
      const working = isWorkingDay(cur, project.calendar);
      const leaveLabels = res.personalLeaves
        .filter((l) => cur >= l.start && cur <= l.end)
        .map((l) => l.label);

      let allocationPct = 0;
      const taskIds: string[] = [];

      if (working) {
        for (const task of project.tasks) {
          if (task.type === "summary" || task.type === "milestone") continue;
          const comp = schedule.computedTasks[task.id];
          if (!comp) continue;
          if (cur >= comp.start && cur <= comp.end) {
            const assign = task.assignments.find((a) => a.resourceId === res.id);
            if (assign && assign.allocationPct > 0) {
              allocationPct += assign.allocationPct;
              taskIds.push(task.id);
            }
          }
        }
      }

      const capacityPct = res.defaultCapacityPct;
      const isOverallocated = allocationPct > capacityPct;
      const isLeaveConflict = leaveLabels.length > 0 && allocationPct > 0;

      byResource[res.id][cur] = {
        date: cur,
        allocationPct,
        capacityPct,
        isWorkingDay: working,
        isOverallocated,
        leaveLabels,
        isLeaveConflict,
        taskIds,
      };

      if (isLeaveConflict) {
        conflicts.push({
          resourceId: res.id,
          resourceName: res.name,
          date: cur,
          kind: "leave_conflict",
          allocationPct,
          capacityPct,
          leaveLabels,
          taskIds,
        });
      }
      if (isOverallocated) {
        conflicts.push({
          resourceId: res.id,
          resourceName: res.name,
          date: cur,
          kind: "overallocation",
          allocationPct,
          capacityPct,
          leaveLabels,
          taskIds,
        });
      }

      cur = addCalendarDays(cur, 1);
    }
  }

  return {
    rangeStart: start,
    rangeEnd: end,
    byResource,
    conflicts,
  };
}
