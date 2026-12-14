import type {
  DependencyType,
  GanttTask,
  ScheduleMode,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "./types.js";

const HEADERS = [
  "id",
  "wbs",
  "parentId",
  "title",
  "type",
  "scheduleMode",
  "start",
  "end",
  "durationWorkdays",
  "progress",
  "status",
  "priority",
  "dependencies",
  "tags",
  "notesMarkdown",
] as const;

function csvEscape(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell);
        cell = "";
      } else if (ch === "\r" && text[i + 1] === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export function exportTasksToCsv(tasks: GanttTask[]): string {
  const lines = [HEADERS.join(",")];
  for (const t of tasks) {
    const depsStr = t.dependencies
      .map((d) =>
        d.lagWorkdays === 0
          ? `${d.predecessorId}:${d.type}`
          : `${d.predecessorId}:${d.type}:${d.lagWorkdays}`
      )
      .join(";");

    const vals = [
      t.id,
      t.wbs ?? "",
      t.parentId ?? "",
      t.title,
      t.type,
      t.scheduleMode,
      t.start ?? "",
      t.end ?? "",
      String(t.durationWorkdays),
      String(t.progress),
      t.status,
      t.priority,
      depsStr,
      (t.tags ?? []).join(";"),
      t.notesMarkdown ?? "",
    ];
    lines.push(vals.map(csvEscape).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

export function importTasksFromCsv(csvText: string): GanttTask[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const headerRow = rows[0].map((h) => h.trim());
  const idxOf = (name: string) => headerRow.indexOf(name);

  const tasks: GanttTask[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (name: string) => {
      const idx = idxOf(name);
      return idx >= 0 ? (r[idx] ?? "").trim() : "";
    };

    const id = get("id") || `task-${i}`;
    const title = get("title") || `Task ${i}`;
    const depsRaw = get("dependencies");
    const dependencies = depsRaw
      ? depsRaw
          .split(";")
          .map((item) => item.trim())
          .filter(Boolean)
          .map((item) => {
            const [predId, typeRaw, lagRaw] = item.split(":");
            const type = (["FS", "SS", "FF", "SF"].includes(typeRaw)
              ? typeRaw
              : "FS") as DependencyType;
            const lagWorkdays = lagRaw ? Number.parseInt(lagRaw, 10) || 0 : 0;
            return { predecessorId: predId, type, lagWorkdays };
          })
      : [];

    const tagsRaw = get("tags");
    const tags = tagsRaw
      ? tagsRaw
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const start = get("start");
    const end = get("end");
    const notes = get("notesMarkdown");
    const parentId = get("parentId");

    tasks.push({
      id,
      ...(get("wbs") ? { wbs: get("wbs") } : {}),
      parentId: parentId || null,
      title,
      type: (["summary", "task", "milestone"].includes(get("type"))
        ? get("type")
        : "task") as TaskType,
      scheduleMode: (get("scheduleMode") === "manual"
        ? "manual"
        : "auto") as ScheduleMode,
      ...(start ? { start } : {}),
      ...(end ? { end } : {}),
      durationWorkdays: Math.max(0, Number.parseInt(get("durationWorkdays") || "1", 10) || 0),
      progress: Math.min(100, Math.max(0, Number(get("progress") || "0") || 0)),
      status: (["not_started", "in_progress", "done", "blocked"].includes(get("status"))
        ? get("status")
        : "not_started") as TaskStatus,
      priority: (["low", "medium", "high", "critical"].includes(get("priority"))
        ? get("priority")
        : "medium") as TaskPriority,
      dependencies,
      assignments: [],
      ...(tags.length ? { tags } : {}),
      ...(notes ? { notesMarkdown: notes } : {}),
    });
  }
  return tasks;
}
