import {
  diffCalendarDays,
  type ComputedTask,
  type GanttTask,
  type IsoDate,
} from "@onlygantt/core";

function charPxWidth(ch: string): number {
  return /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 12 : 7;
}

export function wrapTextForBar(text: string, maxPx: number): string[] {
  const usable = Math.max(maxPx, 28);
  const lines: string[] = [];
  let cur = "";
  let curW = 0;

  for (const ch of text) {
    const w = charPxWidth(ch);
    if (cur && curW + w > usable) {
      lines.push(cur);
      cur = ch;
      curW = w;
    } else {
      cur += ch;
      curW += w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [text];
}

export interface RowLayout {
  task: GanttTask;
  computed: ComputedTask;
  x1: number;
  x2: number;
  barW: number;
  lines: string[];
  rowH: number;
}

export function computeRowLayouts(params: {
  tasks: GanttTask[];
  computedTasks: Record<string, ComputedTask>;
  timelineStart: IsoDate;
  dayWidth: number;
  embedBarLabels: boolean;
  showBaseline: boolean;
}): RowLayout[] {
  const {
    tasks,
    computedTasks,
    timelineStart,
    dayWidth,
    embedBarLabels,
    showBaseline,
  } = params;

  return tasks
    .filter((t) => Boolean(computedTasks[t.id]))
    .map((task) => {
      const computed = computedTasks[task.id];
      const x1 = diffCalendarDays(timelineStart, computed.start) * dayWidth;
      const x2 = (diffCalendarDays(timelineStart, computed.end) + 1) * dayWidth;
      const barW = Math.max(x2 - x1, 16);

      let lines: string[] = [];
      let rowH = 40;
      if (embedBarLabels && task.type === "task") {
        lines = wrapTextForBar(task.title, barW - 12);
        rowH = Math.max(40, lines.length * 16 + (showBaseline ? 22 : 14));
      }
      return { task, computed, x1, x2, barW, lines, rowH };
    });
}
