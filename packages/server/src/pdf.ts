import fs from "node:fs";
import { chromium } from "playwright-core";
import {
  addCalendarDays,
  diffCalendarDays,
  getDayOfWeek,
  maxIsoDate,
  minIsoDate,
  type ComputedTask,
  type GanttProject,
  type GanttTask,
  type IsoDate,
  type ScheduleResult,
} from "@onlygantt/core";

export interface PdfExportOptions {
  zoom?: "day" | "week" | "month";
  showHeader?: boolean;
  highlightCriticalPath?: boolean;
  onlyCriticalPath?: boolean;
  showBaseline?: boolean;
  embedBarLabels?: boolean;
  assigneeFilter?: string;
  statusFilter?: string;
  search?: string;
}

function resolveChromiumPath(): string | undefined {
  const candidates = [
    process.env.CHROMIUM_EXECUTABLE_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter((p): p is string => Boolean(p));

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function escapeHtml(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function charPxWidth(ch: string): number {
  return /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 12 : 7;
}

function wrapTextForBar(text: string, maxPx: number): string[] {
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

export function renderGanttPrintHtml(
  project: GanttProject,
  schedule: ScheduleResult,
  options: PdfExportOptions = {}
): string {
  const zoom = options.zoom ?? project.viewConfig.zoom ?? "day";
  const showHeader = options.showHeader ?? true;
  const highlightCp =
    options.highlightCriticalPath ??
    project.viewConfig.highlightCriticalPath ??
    true;
  const onlyCp =
    options.onlyCriticalPath ?? project.viewConfig.onlyCriticalPath ?? false;
  const showBaseline =
    options.showBaseline ?? Boolean(project.viewConfig.activeBaselineId);
  const embedLabels =
    options.embedBarLabels ?? project.viewConfig.embedBarLabels ?? true;
  const assigneeFilter = options.assigneeFilter ?? "all";
  const statusFilter = options.statusFilter ?? "all";
  const search = (options.search ?? "").trim().toLowerCase();

  const collapsed = new Set(project.viewConfig.collapsedTaskIds ?? []);
  const resMap = new Map(project.resources.map((r) => [r.id, r.name]));

  const visibleTasks = project.tasks.filter((t) => {
    if (t.parentId && collapsed.has(t.parentId)) return false;
    const comp = schedule.computedTasks[t.id];
    if (!comp) return false;
    if (onlyCp && !comp.isCritical) return false;
    if (assigneeFilter !== "all" && t.type !== "summary") {
      if (!t.assignments.some((a) => a.resourceId === assigneeFilter)) {
        return false;
      }
    }
    if (statusFilter !== "all" && t.type !== "summary" && t.status !== statusFilter) {
      return false;
    }
    if (search) {
      const hit =
        t.title.toLowerCase().includes(search) ||
        (t.tags ?? []).some((tg) => tg.toLowerCase().includes(search)) ||
        t.assignments.some((a) =>
          (resMap.get(a.resourceId) || "").toLowerCase().includes(search)
        );
      if (!hit && t.type !== "summary") return false;
    }
    return true;
  });

  const dayW = zoom === "day" ? 34 : zoom === "week" ? 18 : 11;
  const baseStart = minIsoDate(project.project.startDate, schedule.projectStart);
  const baseEnd = maxIsoDate(schedule.projectEnd, addCalendarDays(baseStart, 21));
  const timelineStart = addCalendarDays(baseStart, -2);
  const timelineEnd = addCalendarDays(baseEnd, 5);

  const days: IsoDate[] = [];
  let cur = timelineStart;
  while (cur <= timelineEnd) {
    days.push(cur);
    cur = addCalendarDays(cur, 1);
  }

  const activeBaseline = project.viewConfig.activeBaselineId
    ? project.baselines.find((b) => b.id === project.viewConfig.activeBaselineId)
    : undefined;
  const baselineMap = new Map(
    (activeBaseline?.snapshots ?? []).map((s) => [s.taskId, s])
  );

  interface RowMeta {
    task: GanttTask;
    comp: ComputedTask;
    x1: number;
    x2: number;
    barW: number;
    lines: string[];
    rowH: number;
    yTop: number;
    yMid: number;
  }

  const headerH = 52;
  let curY = headerH;
  const rows: RowMeta[] = visibleTasks.map((task) => {
    const comp = schedule.computedTasks[task.id];
    const x1 = diffCalendarDays(timelineStart, comp.start) * dayW;
    const x2 = (diffCalendarDays(timelineStart, comp.end) + 1) * dayW;
    const barW = Math.max(x2 - x1, 16);
    let lines: string[] = [];
    let rowH = 38;
    if (embedLabels && task.type === "task") {
      lines = wrapTextForBar(task.title, barW - 12);
      rowH = Math.max(38, lines.length * 16 + (showBaseline ? 22 : 14));
    }
    const yTop = curY;
    const yMid = yTop + rowH / 2;
    curY += rowH;
    return { task, comp, x1, x2, barW, lines, rowH, yTop, yMid };
  });

  const rowMap = new Map(rows.map((r) => [r.task.id, r]));
  const totalW = Math.max(days.length * dayW, 640);
  const totalH = Math.max(curY, 180);

  const holidayMap = new Map(
    project.calendar.holidays.map((h) => [h.date, h.name])
  );
  const makeupMap = new Map(
    project.calendar.workingWeekends.map((w) => [w.date, w.name])
  );

  // Build SVG content
  let lastMonth = "";
  const dayColsSvg = days
    .map((d, idx) => {
      const x = idx * dayW;
      const ym = d.slice(0, 7);
      const dayNum = d.slice(8, 10);
      const dow = getDayOfWeek(d);
      const isHol = holidayMap.has(d);
      const isMakeup = makeupMap.has(d);
      const isWeekend = !project.calendar.workWeek.includes(dow) && !isMakeup;
      const showMonth = ym !== lastMonth;
      if (showMonth) lastMonth = ym;
      const showLabel =
        zoom === "day" ||
        (zoom === "week" && dow === 1) ||
        (zoom === "month" && dayNum === "01");

      let out = "";
      if (isHol || isWeekend) {
        out += `<rect x="${x}" y="${headerH}" width="${dayW}" height="${totalH - headerH}" fill="${isHol ? "rgba(217,119,6,0.14)" : "rgba(148,163,184,0.16)"}" />`;
      }
      out += `<line x1="${x}" y1="${isHol || dow === 1 ? 26 : headerH}" x2="${x}" y2="${totalH}" stroke="#e2e8f0" />`;
      if (showMonth) {
        out += `<text x="${x + 6}" y="18" font-size="12" font-weight="600" fill="#0f172a">${escapeHtml(ym)}</text>`;
      }
      if (showLabel) {
        const fill = isHol ? "#b45309" : isMakeup ? "#15803d" : "#64748b";
        out += `<text x="${x + (zoom === "day" ? dayW / 2 : 4)}" y="42" text-anchor="${zoom === "day" ? "middle" : "start"}" font-size="12" fill="${fill}">${zoom === "day" ? Number(dayNum) : d.slice(5)}</text>`;
      }
      if (isMakeup && zoom === "day") {
        out += `<text x="${x + dayW / 2}" y="18" text-anchor="middle" font-size="12" fill="#15803d">班</text>`;
      }
      return out;
    })
    .join("");

  const rowLinesSvg = rows
    .map(
      (r) =>
        `<line x1="0" y1="${r.yTop + r.rowH}" x2="${totalW}" y2="${r.yTop + r.rowH}" stroke="#e2e8f0" />`
    )
    .join("");

  const arrowsSvg = rows
    .flatMap((target) =>
      target.task.dependencies.map((dep) => {
        const pred = rowMap.get(dep.predecessorId);
        if (!pred) return "";
        const isCrit =
          highlightCp && target.comp.isCritical && pred.comp.isCritical;
        const startX =
          pred.task.type === "milestone"
            ? pred.x1 + dayW / 2 + 8
            : pred.x2;
        const endX =
          target.task.type === "milestone"
            ? target.x1 + dayW / 2 - 8
            : target.x1;
        const midX = startX + 10;
        const dAttr =
          endX >= startX + 12
            ? `M ${startX} ${pred.yMid} L ${midX} ${pred.yMid} L ${midX} ${target.yMid} L ${endX} ${target.yMid}`
            : `M ${startX} ${pred.yMid} L ${startX + 8} ${pred.yMid} L ${startX + 8} ${pred.yMid + 14} L ${endX - 10} ${pred.yMid + 14} L ${endX - 10} ${target.yMid} L ${endX} ${target.yMid}`;
        return `<path d="${dAttr}" fill="none" stroke="${isCrit ? "#dc2626" : "#64748b"}" stroke-width="${isCrit ? 1.8 : 1.2}" marker-end="${isCrit ? "url(#arrowCritical)" : "url(#arrowNormal)"}" />`;
      })
    )
    .join("");

  const barsSvg = rows
    .map((r) => {
      const { task, comp, x1, x2, barW, lines, rowH, yTop, yMid } = r;
      const isCrit = highlightCp && comp.isCritical;
      const base = baselineMap.get(task.id);
      let out = "";

      if (showBaseline && base && task.type !== "summary") {
        const bx1 = diffCalendarDays(timelineStart, base.start) * dayW;
        const bw = Math.max(
          (diffCalendarDays(base.start, base.end) + 1) * dayW,
          10
        );
        out += `<rect x="${bx1}" y="${yTop + rowH - 10}" width="${bw}" height="5" rx="2" fill="#94a3b8" fill-opacity="0.7" />`;
      }

      if (task.type === "summary") {
        out += `<path d="M ${x1} ${yTop + 13} L ${x2} ${yTop + 13} L ${x2} ${yTop + 25} L ${x2 - 5} ${yTop + 21} L ${x1 + 5} ${yTop + 21} L ${x1} ${yTop + 25} Z" fill="${isCrit ? "#dc2626" : "#0f172a"}" />`;
      } else if (task.type === "milestone") {
        const cx = x1 + dayW / 2;
        out += `<polygon points="${cx},${yMid - 8} ${cx + 8},${yMid} ${cx},${yMid + 8} ${cx - 8},${yMid}" fill="${isCrit ? "#dc2626" : "#2563eb"}" stroke="#ffffff" stroke-width="1.5" />`;
      } else {
        const barH = embedLabels ? Math.max(22, lines.length * 16 + 6) : 20;
        const barY = yTop + (showBaseline ? 5 : Math.max(4, (rowH - barH) / 2));
        const fill = isCrit ? "#dc2626" : "#3b82f6";
        const stroke = isCrit ? "#dc2626" : "#1d4ed8";
        out += `<rect x="${x1}" y="${barY}" width="${barW}" height="${barH}" rx="4" fill="${fill}" fill-opacity="0.22" stroke="${stroke}" stroke-width="${isCrit ? 2 : 1.3}" />`;
        if (comp.progress > 0) {
          out += `<rect x="${x1}" y="${barY}" width="${Math.max(4, (barW * comp.progress) / 100)}" height="${barH}" rx="4" fill="${fill}" fill-opacity="0.72" />`;
        }
        if (embedLabels) {
          const tspans = lines
            .map(
              (ln, i) =>
                `<tspan x="${x1 + 6}" dy="${i > 0 ? 16 : 0}">${escapeHtml(ln)}</tspan>`
            )
            .join("");
          out += `<text x="${x1 + 6}" y="${barY + 15}" font-size="12" font-weight="500" fill="#0f172a">${tspans}</text>`;
        } else {
          const owners = task.assignments
            .map((a) => resMap.get(a.resourceId) || "")
            .filter(Boolean)
            .join(", ");
          if (owners) {
            out += `<text x="${x2 + 6}" y="${barY + 14}" font-size="12" fill="#475569">${escapeHtml(owners)}</text>`;
          }
        }
      }
      return out;
    })
    .join("");

  const tableRowsHtml = rows
    .map(({ task, comp, rowH }) => {
      const owners =
        task.assignments
          .map((a) => resMap.get(a.resourceId)?.slice(0, 2) || "")
          .filter(Boolean)
          .join(", ") || "—";
      const indent = task.type === "summary" ? 4 : task.parentId ? 18 : 8;
      const weight = task.type === "summary" ? 600 : 400;
      const prefix = task.type === "milestone" ? "◆ " : "";
      return `
        <div class="wbs-row" style="height:${rowH}px">
          <div style="padding-left:${indent}px;font-weight:${weight};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${prefix}${escapeHtml(task.title)}</div>
          <div style="text-align:center;color:#475569;">${escapeHtml(owners)}</div>
          <div style="text-align:right;color:#475569;">${task.type === "milestone" ? "0d" : `${comp.durationWorkdays}d`}</div>
          <div style="text-align:right;">${comp.progress}%</div>
          <div style="text-align:right;font-weight:${comp.isCritical ? 600 : 400};color:${comp.isCritical ? "#dc2626" : "#64748b"};">${comp.totalFloat}d</div>
        </div>
      `;
    })
    .join("");

  const critCount = visibleTasks.filter(
    (t) => t.type !== "summary" && schedule.computedTasks[t.id]?.isCritical
  ).length;

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      background: #ffffff;
      color: #0f172a;
      font-family: "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", "PingFang TC", -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 12px;
      display: inline-block;
      min-width: 100%;
    }
    .print-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 2px solid #cbd5e1;
      gap: 24px;
    }
    .print-title { font-size: 18px; font-weight: 700; margin: 0 0 4px 0; }
    .print-meta { color: #475569; font-size: 12px; }
    .legend { display: flex; gap: 12px; align-items: center; font-size: 12px; color: #334155; }
    .legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .dot { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
    .gantt-frame {
      display: flex;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
    }
    .wbs-col {
      width: 410px;
      flex-shrink: 0;
      border-right: 1px solid #cbd5e1;
    }
    .wbs-hdr, .wbs-row {
      display: grid;
      grid-template-columns: 1fr 64px 44px 40px 44px;
      align-items: center;
      padding: 0 8px;
      border-bottom: 1px solid #e2e8f0;
    }
    .wbs-hdr {
      height: 52px;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      font-weight: 600;
      color: #475569;
    }
  </style>
</head>
<body>
  ${
    showHeader
      ? `<div class="print-header">
          <div>
            <h1 class="print-title">${escapeHtml(project.project.name)}</h1>
            <div class="print-meta">
              專案期間：${schedule.projectStart} ~ ${schedule.projectEnd}（${schedule.projectDurationWorkdays} 工作天） • 顯示任務：${visibleTasks.length} 項 • 關鍵任務：${critCount} 項 • 縮放：${zoom.toUpperCase()}
            </div>
          </div>
          <div class="legend">
            <span class="legend-item"><span class="dot" style="background:#3b82f6;"></span>一般任務</span>
            <span class="legend-item"><span class="dot" style="background:#dc2626;"></span>關鍵路徑</span>
            <span class="legend-item"><span class="dot" style="background:#94a3b8;"></span>基準線</span>
            <span class="legend-item"><span class="dot" style="background:rgba(217,119,6,0.35);"></span>國定假日</span>
          </div>
        </div>`
      : ""
  }
  <div class="gantt-frame">
    <div class="wbs-col">
      <div class="wbs-hdr">
        <div>WBS / 工作項目</div>
        <div style="text-align:center;">負責人</div>
        <div style="text-align:right;">工期</div>
        <div style="text-align:right;">%</div>
        <div style="text-align:right;">浮時</div>
      </div>
      ${tableRowsHtml}
    </div>
    <div>
      <svg width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" style="display:block;">
        <defs>
          <marker id="arrowNormal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"></path>
          </marker>
          <marker id="arrowCritical" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626"></path>
          </marker>
        </defs>
        <rect x="0" y="0" width="${totalW}" height="${headerH}" fill="#f1f5f9" />
        ${dayColsSvg}
        <line x1="0" y1="26" x2="${totalW}" y2="26" stroke="#e2e8f0" />
        <line x1="0" y1="${headerH}" x2="${totalW}" y2="${headerH}" stroke="#cbd5e1" />
        ${rowLinesSvg}
        ${arrowsSvg}
        ${barsSvg}
      </svg>
    </div>
  </div>
</body>
</html>`;
}

export async function exportProjectToPdfBuffer(
  project: GanttProject,
  schedule: ScheduleResult,
  options: PdfExportOptions = {}
): Promise<Buffer> {
  const html = renderGanttPrintHtml(project, schedule, options);
  const executablePath = resolveChromiumPath();

  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const dims = await page.evaluate(() => ({
      width: Math.ceil(document.documentElement.scrollWidth) + 24,
      height: Math.ceil(document.documentElement.scrollHeight) + 24,
    }));

    const pdfBytes = await page.pdf({
      width: `${Math.max(dims.width, 800)}px`,
      height: `${Math.max(dims.height, 400)}px`,
      printBackground: true,
      margin: { top: "12px", right: "12px", bottom: "12px", left: "12px" },
    });

    return Buffer.from(pdfBytes);
  } finally {
    await browser.close();
  }
}
