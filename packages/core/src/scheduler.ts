import {
  countWorkingDaysInclusive,
  finishFromStart,
  nextWorkingDay,
  prevWorkingDay,
  startFromFinish,
  stepWorkingDays,
  workdayDiff,
} from "./calendar.js";
import { maxIsoDate, minIsoDate } from "./date-utils.js";
import type {
  ComputedTask,
  DateRange,
  GanttProject,
  GanttTask,
  IsoDate,
  ProjectCalendar,
  ScheduleError,
  ScheduleResult,
  TaskDependency,
} from "./types.js";

function collectBlockedRangesForTask(
  task: GanttTask,
  project: GanttProject
): DateRange[] {
  if (!task.avoidMemberLeaves || task.assignments.length === 0) {
    return [];
  }
  const ranges: DateRange[] = [];
  for (const assignment of task.assignments) {
    const resource = project.resources.find((r) => r.id === assignment.resourceId);
    if (!resource) continue;
    for (const leave of resource.personalLeaves) {
      ranges.push({ start: leave.start, end: leave.end });
    }
  }
  return ranges;
}

function getEffectiveDuration(task: GanttTask): number {
  if (task.type === "milestone") return 0;
  return Math.max(1, task.durationWorkdays);
}

function computeForwardPredecessorConstraint(
  pred: ComputedTask,
  dep: TaskDependency,
  succDur: number,
  calendar: ProjectCalendar,
  succBlocked: DateRange[]
): IsoDate {
  const lag = dep.lagWorkdays;
  switch (dep.type) {
    case "FS": {
      const candidateStart = stepWorkingDays(
        pred.earlyFinish,
        1 + lag,
        calendar,
        succBlocked
      );
      return nextWorkingDay(candidateStart, calendar, succBlocked);
    }
    case "SS": {
      const candidateStart = stepWorkingDays(
        pred.earlyStart,
        lag,
        calendar,
        succBlocked
      );
      return nextWorkingDay(candidateStart, calendar, succBlocked);
    }
    case "FF": {
      const reqFinish = prevWorkingDay(
        stepWorkingDays(pred.earlyFinish, lag, calendar, succBlocked),
        calendar,
        succBlocked
      );
      return startFromFinish(reqFinish, succDur, calendar, succBlocked);
    }
    case "SF": {
      const reqFinish = prevWorkingDay(
        stepWorkingDays(pred.earlyStart, lag, calendar, succBlocked),
        calendar,
        succBlocked
      );
      return startFromFinish(reqFinish, succDur, calendar, succBlocked);
    }
  }
}

function computeBackwardSuccessorLatestFinish(
  succ: ComputedTask,
  dep: TaskDependency,
  predDur: number,
  calendar: ProjectCalendar,
  predBlocked: DateRange[]
): IsoDate {
  const lag = dep.lagWorkdays;
  switch (dep.type) {
    case "FS": {
      const rawFinish = stepWorkingDays(
        succ.lateStart,
        -(1 + lag),
        calendar,
        predBlocked
      );
      return prevWorkingDay(rawFinish, calendar, predBlocked);
    }
    case "SS": {
      const maxStart = nextWorkingDay(
        stepWorkingDays(succ.lateStart, -lag, calendar, predBlocked),
        calendar,
        predBlocked
      );
      return finishFromStart(maxStart, predDur, calendar, predBlocked);
    }
    case "FF": {
      const rawFinish = stepWorkingDays(
        succ.lateFinish,
        -lag,
        calendar,
        predBlocked
      );
      return prevWorkingDay(rawFinish, calendar, predBlocked);
    }
    case "SF": {
      const maxStart = nextWorkingDay(
        stepWorkingDays(succ.lateFinish, -lag, calendar, predBlocked),
        calendar,
        predBlocked
      );
      return finishFromStart(maxStart, predDur, calendar, predBlocked);
    }
  }
}

function computeEdgeFreeFloat(
  pred: ComputedTask,
  succ: ComputedTask,
  dep: TaskDependency,
  calendar: ProjectCalendar,
  succBlocked: DateRange[]
): number {
  const requiredSuccStart = computeForwardPredecessorConstraint(
    pred,
    dep,
    succ.durationWorkdays,
    calendar,
    succBlocked
  );
  return workdayDiff(requiredSuccStart, succ.earlyStart, calendar, succBlocked);
}

/**
 * Computes the complete project schedule, Critical Path (CPM), float, and WBS rollups.
 */
export function computeSchedule(project: GanttProject): ScheduleResult {
  const errors: ScheduleError[] = [];
  const warnings: ScheduleError[] = [];
  const taskMap = new Map<string, GanttTask>();
  for (const t of project.tasks) taskMap.set(t.id, t);

  // Build dependency graph among all tasks
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, Array<{ succId: string; dep: TaskDependency }>>();
  for (const t of project.tasks) {
    inDegree.set(t.id, 0);
    outgoing.set(t.id, []);
  }

  for (const t of project.tasks) {
    for (const dep of t.dependencies) {
      if (!taskMap.has(dep.predecessorId)) {
        errors.push({
          code: "MISSING_PREDECESSOR",
          message: `Task "${t.id}" references missing predecessor "${dep.predecessorId}".`,
          taskIds: [t.id, dep.predecessorId],
        });
        continue;
      }
      outgoing.get(dep.predecessorId)!.push({ succId: t.id, dep });
      inDegree.set(t.id, (inDegree.get(t.id) ?? 0) + 1);
    }
  }

  // Kahn's topological sort
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topoOrder.push(id);
    for (const edge of outgoing.get(id) ?? []) {
      const nextDeg = (inDegree.get(edge.succId) ?? 0) - 1;
      inDegree.set(edge.succId, nextDeg);
      if (nextDeg === 0) queue.push(edge.succId);
    }
  }

  if (topoOrder.length < project.tasks.length) {
    const cycleTaskIds = project.tasks
      .filter((t) => !topoOrder.includes(t.id))
      .map((t) => t.id);
    errors.push({
      code: "CYCLE_DETECTED",
      message: `Dependency cycle detected involving tasks: ${cycleTaskIds.join(", ")}`,
      taskIds: cycleTaskIds,
    });
    return {
      ok: false,
      computedTasks: {},
      criticalTaskIds: [],
      projectStart: project.project.startDate,
      projectEnd: project.project.startDate,
      projectDurationWorkdays: 0,
      errors,
      warnings,
    };
  }

  const calendar = project.calendar;
  const projectStartWorkday = nextWorkingDay(project.project.startDate, calendar);
  const computed: Record<string, ComputedTask> = {};
  const blockedByTask = new Map<string, DateRange[]>();

  // Forward pass (non-summary tasks)
  for (const id of topoOrder) {
    const task = taskMap.get(id)!;
    if (task.type === "summary") continue;

    const blocked = collectBlockedRangesForTask(task, project);
    blockedByTask.set(id, blocked);
    const dur = getEffectiveDuration(task);

    let es: IsoDate;
    let ef: IsoDate;

    if (task.scheduleMode === "manual" && task.start && task.end) {
      es = task.start;
      ef = task.end >= task.start ? task.end : task.start;
    } else {
      es = nextWorkingDay(project.project.startDate, calendar, blocked);
      for (const dep of task.dependencies) {
        const pred = computed[dep.predecessorId];
        if (!pred) continue;
        const candidate = computeForwardPredecessorConstraint(
          pred,
          dep,
          dur,
          calendar,
          blocked
        );
        es = maxIsoDate(es, candidate);
      }

      if (task.constraint?.type === "SNET" && task.constraint.date) {
        es = maxIsoDate(
          es,
          nextWorkingDay(task.constraint.date, calendar, blocked)
        );
      } else if (task.constraint?.type === "MSO" && task.constraint.date) {
        es = nextWorkingDay(task.constraint.date, calendar, blocked);
      }

      es = nextWorkingDay(es, calendar, blocked);
      ef = finishFromStart(es, dur, calendar, blocked);
    }

    computed[id] = {
      taskId: id,
      start: es,
      end: ef,
      durationWorkdays: dur,
      progress: task.progress,
      earlyStart: es,
      earlyFinish: ef,
      lateStart: es,
      lateFinish: ef,
      totalFloat: 0,
      freeFloat: 0,
      isCritical: false,
    };
  }

  // Determine overall project finish
  let projectEnd: IsoDate = projectStartWorkday;
  let projectStart: IsoDate = projectStartWorkday;
  const leafIds = topoOrder.filter((id) => taskMap.get(id)!.type !== "summary");

  if (leafIds.length > 0) {
    projectStart = computed[leafIds[0]].earlyStart;
    projectEnd = computed[leafIds[0]].earlyFinish;
    for (const id of leafIds) {
      projectStart = minIsoDate(projectStart, computed[id].earlyStart);
      projectEnd = maxIsoDate(projectEnd, computed[id].earlyFinish);
    }
  }

  // Backward pass (non-summary tasks)
  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const id = topoOrder[i];
    const task = taskMap.get(id)!;
    if (task.type === "summary") continue;

    const c = computed[id];
    const blocked = blockedByTask.get(id) ?? [];
    let lf = projectEnd;

    if (task.constraint?.type === "FNLT" && task.constraint.date) {
      const fnltFinish = prevWorkingDay(task.constraint.date, calendar, blocked);
      lf = minIsoDate(lf, fnltFinish);
      if (c.earlyFinish > fnltFinish) {
        const msg = `Task "${task.title}" finishes (${c.earlyFinish}) after FNLT deadline (${fnltFinish}).`;
        c.constraintViolation = msg;
        warnings.push({
          code: "CONSTRAINT_CONFLICT",
          message: msg,
          taskIds: [id],
        });
      }
    }

    const outEdges = outgoing.get(id) ?? [];
    for (const edge of outEdges) {
      const succ = computed[edge.succId];
      if (!succ) continue;
      const reqFinish = computeBackwardSuccessorLatestFinish(
        succ,
        edge.dep,
        c.durationWorkdays,
        calendar,
        blocked
      );
      lf = minIsoDate(lf, reqFinish);
    }

    lf = prevWorkingDay(lf, calendar, blocked);
    const ls = startFromFinish(lf, c.durationWorkdays, calendar, blocked);
    const totalFloat = workdayDiff(c.earlyFinish, lf, calendar, blocked);

    let freeFloat = totalFloat;
    const validSuccEdges = outEdges.filter((e) => Boolean(computed[e.succId]));
    if (validSuccEdges.length > 0) {
      freeFloat = Math.min(
        ...validSuccEdges.map((e) =>
          computeEdgeFreeFloat(
            c,
            computed[e.succId],
            e.dep,
            calendar,
            blockedByTask.get(e.succId) ?? []
          )
        )
      );
    }

    c.lateStart = ls;
    c.lateFinish = lf;
    c.totalFloat = totalFloat;
    c.freeFloat = freeFloat;
    c.isCritical = totalFloat <= 0;
  }

  // Bottom-up WBS Summary Rollups (iterate deepest-first via parent chain depth)
  const childrenByParent = new Map<string, string[]>();
  for (const t of project.tasks) {
    if (t.parentId) {
      if (!childrenByParent.has(t.parentId)) {
        childrenByParent.set(t.parentId, []);
      }
      childrenByParent.get(t.parentId)!.push(t.id);
    }
  }

  const getDepth = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    const t = taskMap.get(id);
    if (!t || !t.parentId || !taskMap.has(t.parentId)) return 0;
    return 1 + getDepth(t.parentId, seen);
  };

  const summariesByDepthDesc = project.tasks
    .filter((t) => t.type === "summary")
    .sort((a, b) => getDepth(b.id) - getDepth(a.id));

  for (const sumTask of summariesByDepthDesc) {
    const childIds = (childrenByParent.get(sumTask.id) ?? []).filter(
      (cid) => Boolean(computed[cid])
    );
    if (childIds.length === 0) {
      const s = sumTask.start ?? projectStartWorkday;
      const e = sumTask.end ?? s;
      computed[sumTask.id] = {
        taskId: sumTask.id,
        start: s,
        end: e,
        durationWorkdays: countWorkingDaysInclusive(s, e, calendar),
        progress: sumTask.progress,
        earlyStart: s,
        earlyFinish: e,
        lateStart: s,
        lateFinish: e,
        totalFloat: 0,
        freeFloat: 0,
        isCritical: false,
      };
      continue;
    }

    let minS = computed[childIds[0]].start;
    let maxE = computed[childIds[0]].end;
    let minLS = computed[childIds[0]].lateStart;
    let maxLF = computed[childIds[0]].lateFinish;
    let totalWeight = 0;
    let weightedProg = 0;
    let anyCritical = false;

    for (const cid of childIds) {
      const ch = computed[cid];
      minS = minIsoDate(minS, ch.start);
      maxE = maxIsoDate(maxE, ch.end);
      minLS = minIsoDate(minLS, ch.lateStart);
      maxLF = maxIsoDate(maxLF, ch.lateFinish);
      const w = Math.max(1, ch.durationWorkdays);
      totalWeight += w;
      weightedProg += ch.progress * w;
      if (ch.isCritical) anyCritical = true;
    }

    const dur = countWorkingDaysInclusive(minS, maxE, calendar);
    computed[sumTask.id] = {
      taskId: sumTask.id,
      start: minS,
      end: maxE,
      durationWorkdays: dur,
      progress: totalWeight > 0 ? Math.round(weightedProg / totalWeight) : 0,
      earlyStart: minS,
      earlyFinish: maxE,
      lateStart: minLS,
      lateFinish: maxLF,
      totalFloat: Math.min(...childIds.map((cid) => computed[cid].totalFloat)),
      freeFloat: Math.min(...childIds.map((cid) => computed[cid].freeFloat)),
      isCritical: anyCritical,
    };
  }

  const criticalTaskIds = Object.values(computed)
    .filter((c) => c.isCritical)
    .map((c) => c.taskId);

  const projectDurationWorkdays =
    leafIds.length > 0
      ? countWorkingDaysInclusive(projectStart, projectEnd, calendar)
      : 0;

  return {
    ok: errors.length === 0,
    computedTasks: computed,
    criticalTaskIds,
    projectStart,
    projectEnd,
    projectDurationWorkdays,
    errors,
    warnings,
  };
}
