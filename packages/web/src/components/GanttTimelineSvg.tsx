import { useRef, useState } from "react";
import {
  addCalendarDays,
  diffCalendarDays,
  getDayOfWeek,
  type Baseline,
  type IsoDate,
  type ProjectCalendar,
  type ResourceMember,
} from "@onlygantt/core";
import { MESSAGES, type AppLanguage } from "../i18n/messages.js";
import type { RowLayout } from "../utils/textWrap.js";

interface GanttTimelineSvgProps {
  layouts: RowLayout[];
  calendar: ProjectCalendar;
  resources: ResourceMember[];
  timelineStart: IsoDate;
  timelineEnd: IsoDate;
  todayIso: IsoDate;
  dayWidth: number;
  zoom: "day" | "week" | "month";
  highlightCp: boolean;
  showBaseline: boolean;
  activeBaseline: Baseline | null;
  embedLabels: boolean;
  selectedTaskId: string | null;
  language: AppLanguage;
  scrollContainerRef: React.RefObject<HTMLDivElement>;
  externalSvgRef?: React.MutableRefObject<SVGSVGElement | null>;
  diffGhostMap?: Record<string, { start: IsoDate; end: IsoDate; badge: string }>;
  onSelectTask: (taskId: string) => void;
  onShiftTaskDays: (taskId: string, deltaDays: number) => void;
  onResizeTaskEdge: (
    taskId: string,
    edge: "left" | "right",
    deltaDays: number
  ) => void;
  onCreateDependency: (predId: string, succId: string) => void;
}

export function GanttTimelineSvg(props: GanttTimelineSvgProps) {
  const {
    layouts,
    calendar,
    resources,
    timelineStart,
    timelineEnd,
    todayIso,
    dayWidth,
    zoom,
    highlightCp,
    showBaseline,
    activeBaseline,
    embedLabels,
    selectedTaskId,
    language,
    scrollContainerRef,
    externalSvgRef,
    diffGhostMap,
  } = props;

  const t = MESSAGES[language];
  const svgRef = useRef<SVGSVGElement | null>(null);
  const setSvgRefs = (el: SVGSVGElement | null) => {
    svgRef.current = el;
    if (externalSvgRef) externalSvgRef.current = el;
  };
  const [dragPreview, setDragPreview] = useState<{
    taskId: string;
    dx: number;
  } | null>(null);
  const [linkPreview, setLinkPreview] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const days: IsoDate[] = [];
  let cur = timelineStart;
  while (cur <= timelineEnd) {
    days.push(cur);
    cur = addCalendarDays(cur, 1);
  }

  const headerH = 52;
  const bodyH = layouts.reduce((acc, l) => acc + l.rowH, 0);
  const totalW = Math.max(days.length * dayWidth, 620);
  const totalH = headerH + Math.max(bodyH, 120);

  const holidayMap = new Map(calendar.holidays.map((h) => [h.date, h.name]));
  const makeupMap = new Map(
    calendar.workingWeekends.map((w) => [w.date, w.name])
  );
  const resNameMap = new Map(resources.map((r) => [r.id, r.name]));
  const baselineMap = new Map(
    (activeBaseline?.snapshots ?? []).map((s) => [s.taskId, s])
  );

  // Precompute cumulative Y positions
  const rowPosMap = new Map<
    string,
    RowLayout & { yTop: number; yMid: number }
  >();
  let curY = headerH;
  const positionedRows = layouts.map((l) => {
    const yTop = curY;
    const yMid = yTop + l.rowH / 2;
    curY += l.rowH;
    const entry = { ...l, yTop, yMid };
    rowPosMap.set(l.task.id, entry);
    return entry;
  });

  const todayX =
    diffCalendarDays(timelineStart, todayIso) * dayWidth + dayWidth / 2;

  let lastMonth = "";

  return (
    <div ref={scrollContainerRef} className="timeline-scroll scroll-thin">
      <svg
        ref={setSvgRefs}
        width={totalW}
        height={totalH}
        viewBox={`0 0 ${totalW} ${totalH}`}
        style={{ display: "block", userSelect: "none" }}
      >
        <defs>
          <marker
            id="arrowNormal"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--muted)" />
          </marker>
          <marker
            id="arrowCritical"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--error)" />
          </marker>
        </defs>

        {/* Sticky-looking SVG Header BG */}
        <rect
          x={0}
          y={0}
          width={totalW}
          height={headerH}
          fill="var(--surface-2)"
        />

        {/* Day columns, weekend/holiday shading, labels */}
        {days.map((d, idx) => {
          const x = idx * dayWidth;
          const ym = d.slice(0, 7);
          const dayNum = d.slice(8, 10);
          const dow = getDayOfWeek(d);
          const isHol = holidayMap.has(d);
          const isMakeup = makeupMap.has(d);
          const isWeekend = !calendar.workWeek.includes(dow) && !isMakeup;

          const showMonth = ym !== lastMonth;
          if (showMonth) lastMonth = ym;

          const showDayLabel =
            zoom === "day" ||
            (zoom === "week" && dow === 1) ||
            (zoom === "month" && dayNum === "01");

          return (
            <g key={d}>
              {(isHol || isWeekend) && (
                <rect
                  x={x}
                  y={headerH}
                  width={dayWidth}
                  height={totalH - headerH}
                  fill={isHol ? "var(--holiday-bg)" : "var(--weekend-bg)"}
                />
              )}
              <line
                x1={x}
                y1={isHol || dow === 1 ? 26 : headerH}
                x2={x}
                y2={totalH}
                stroke="var(--border-subtle)"
              />
              {showMonth && (
                <text
                  x={x + 6}
                  y={18}
                  fontSize={12}
                  fontWeight={600}
                  fill="var(--fg)"
                >
                  {ym}
                </text>
              )}
              {showDayLabel && (
                <text
                  x={x + (zoom === "day" ? dayWidth / 2 : 4)}
                  y={42}
                  textAnchor={zoom === "day" ? "middle" : "start"}
                  fontSize={12}
                  fill={
                    isHol
                      ? "var(--warning)"
                      : isMakeup
                        ? "var(--success)"
                        : "var(--muted)"
                  }
                >
                  {zoom === "day" ? String(Number(dayNum)) : d.slice(5)}
                </text>
              )}
              {isMakeup && zoom === "day" && (
                <text
                  x={x + dayWidth / 2}
                  y={18}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--success)"
                >
                  班
                </text>
              )}
            </g>
          );
        })}

        <line
          x1={0}
          y1={26}
          x2={totalW}
          y2={26}
          stroke="var(--border-subtle)"
        />
        <line x1={0} y1={headerH} x2={totalW} y2={headerH} stroke="var(--border)" />

        {/* Horizontal row lines & selection highlights */}
        {positionedRows.map((row) => (
          <g key={`row-${row.task.id}`}>
            {selectedTaskId === row.task.id && (
              <rect
                x={0}
                y={row.yTop}
                width={totalW}
                height={row.rowH}
                fill="var(--accent)"
                fillOpacity={0.45}
              />
            )}
            <line
              x1={0}
              y1={row.yTop + row.rowH}
              x2={totalW}
              y2={row.yTop + row.rowH}
              stroke="var(--border-subtle)"
            />
          </g>
        ))}

        {/* Orthogonal Dependency Arrows */}
        {positionedRows.map((target) =>
          target.task.dependencies.map((dep) => {
            const pred = rowPosMap.get(dep.predecessorId);
            if (!pred) return null;
            const isCrit =
              highlightCp &&
              target.computed.isCritical &&
              pred.computed.isCritical;
            const startX =
              pred.task.type === "milestone"
                ? pred.x1 + dayWidth / 2 + 8
                : pred.x2;
            const endX =
              target.task.type === "milestone"
                ? target.x1 + dayWidth / 2 - 8
                : target.x1;
            const midX = startX + 10;
            const dAttr =
              endX >= startX + 12
                ? `M ${startX} ${pred.yMid} L ${midX} ${pred.yMid} L ${midX} ${target.yMid} L ${endX} ${target.yMid}`
                : `M ${startX} ${pred.yMid} L ${startX + 8} ${pred.yMid} L ${startX + 8} ${pred.yMid + 14} L ${endX - 10} ${pred.yMid + 14} L ${endX - 10} ${target.yMid} L ${endX} ${target.yMid}`;
            return (
              <path
                key={`${pred.task.id}->${target.task.id}`}
                d={dAttr}
                fill="none"
                stroke={isCrit ? "var(--error)" : "var(--muted)"}
                strokeWidth={isCrit ? 1.8 : 1.2}
                markerEnd={
                  isCrit ? "url(#arrowCritical)" : "url(#arrowNormal)"
                }
              />
            );
          })
        )}

        {/* Task Bars, Baselines & Interactions */}
        {positionedRows.map((row) => {
          const { task, computed, x1, x2, barW, lines, rowH, yTop, yMid } = row;
          const isCrit = highlightCp && computed.isCritical;
          const isSelected = selectedTaskId === task.id;
          const base = baselineMap.get(task.id);
          const dx =
            dragPreview && dragPreview.taskId === task.id ? dragPreview.dx : 0;

          return (
            <g key={`bar-${task.id}`}>
              {/* Baseline thin gray bar */}
              {showBaseline && base && task.type !== "summary" && (
                <rect
                  x={diffCalendarDays(timelineStart, base.start) * dayWidth}
                  y={yTop + rowH - 10}
                  width={Math.max(
                    (diffCalendarDays(base.start, base.end) + 1) * dayWidth,
                    10
                  )}
                  height={5}
                  rx={2}
                  fill="var(--muted)"
                  fillOpacity={0.45}
                />
              )}

              {/* AI Diff Preview Dashed Ghost Overlay */}
              {diffGhostMap && diffGhostMap[task.id] && (
                (() => {
                  const ghost = diffGhostMap[task.id];
                  const gx1 = diffCalendarDays(timelineStart, ghost.start) * dayWidth;
                  const gx2 = (diffCalendarDays(timelineStart, ghost.end) + 1) * dayWidth;
                  const gw = Math.max(gx2 - gx1, 16);
                  return (
                    <g>
                      <rect
                        x={gx1}
                        y={yTop + 6}
                        width={gw}
                        height={Math.max(20, rowH - 18)}
                        rx={4}
                        fill="var(--primary)"
                        fillOpacity={0.14}
                        stroke="var(--primary)"
                        strokeWidth={1.6}
                        strokeDasharray="5 3"
                      />
                      <text
                        x={gx1 + gw + 6}
                        y={yMid + 4}
                        fontSize={12}
                        fontWeight={600}
                        fill="var(--primary)"
                      >
                        AI: {ghost.badge}
                      </text>
                    </g>
                  );
                })()
              )}

              {task.type === "summary" ? (
                <path
                  d={`M ${x1} ${yTop + 14} L ${x2} ${yTop + 14} L ${x2} ${yTop + 26} L ${x2 - 5} ${yTop + 22} L ${x1 + 5} ${yTop + 22} L ${x1} ${yTop + 26} Z`}
                  fill={isCrit ? "var(--error)" : "var(--fg)"}
                  fillOpacity={0.82}
                  style={{ cursor: "pointer" }}
                  onClick={() => props.onSelectTask(task.id)}
                />
              ) : task.type === "milestone" ? (
                <polygon
                  points={`${x1 + dayWidth / 2},${yMid - 8} ${x1 + dayWidth / 2 + 8},${yMid} ${x1 + dayWidth / 2},${yMid + 8} ${x1 + dayWidth / 2 - 8},${yMid}`}
                  fill={isCrit ? "var(--error)" : "var(--primary)"}
                  stroke="var(--surface)"
                  strokeWidth={1.5}
                  style={{ cursor: "pointer" }}
                  onClick={() => props.onSelectTask(task.id)}
                />
              ) : (
                (() => {
                  const barH = embedLabels
                    ? Math.max(22, lines.length * 16 + 6)
                    : 20;
                  const barY =
                    yTop +
                    (showBaseline ? 5 : Math.max(4, (rowH - barH) / 2));

                  return (
                    <g
                      className={`gantt-bar-group ${isSelected ? "selected" : ""}`}
                      data-task-id={task.id}
                      transform={dx ? `translate(${dx}, 0)` : undefined}
                    >
                      <rect
                        x={x1}
                        y={barY}
                        width={barW}
                        height={barH}
                        rx={4}
                        fill={isCrit ? "var(--error)" : "var(--bar-fill)"}
                        fillOpacity={0.26}
                        stroke={isCrit ? "var(--error)" : "var(--bar-stroke)"}
                        strokeWidth={isCrit ? 2 : 1.3}
                        style={{ cursor: "grab" }}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          const startClientX = ev.clientX;
                          let shift = 0;
                          const onMove = (mv: PointerEvent) => {
                            const d = Math.round(
                              (mv.clientX - startClientX) / dayWidth
                            );
                            if (d !== shift) {
                              shift = d;
                              setDragPreview({
                                taskId: task.id,
                                dx: shift * dayWidth,
                              });
                            }
                          };
                          const onUp = () => {
                            window.removeEventListener("pointermove", onMove);
                            window.removeEventListener("pointerup", onUp);
                            setDragPreview(null);
                            if (shift !== 0) {
                              props.onShiftTaskDays(task.id, shift);
                            } else {
                              props.onSelectTask(task.id);
                            }
                          };
                          window.addEventListener("pointermove", onMove);
                          window.addEventListener("pointerup", onUp);
                        }}
                      />

                      {computed.progress > 0 && (
                        <rect
                          x={x1}
                          y={barY}
                          width={Math.max(4, (barW * computed.progress) / 100)}
                          height={barH}
                          rx={4}
                          fill={isCrit ? "var(--error)" : "var(--bar-fill)"}
                          fillOpacity={0.78}
                          style={{ pointerEvents: "none" }}
                        />
                      )}

                      {embedLabels ? (
                        <text
                          x={x1 + 6}
                          y={barY + 15}
                          fontSize={12}
                          fontWeight={500}
                          fill="var(--fg)"
                          style={{ pointerEvents: "none" }}
                        >
                          {lines.map((ln, idx) => (
                            <tspan
                              key={idx}
                              x={x1 + 6}
                              dy={idx > 0 ? 16 : 0}
                            >
                              {ln}
                            </tspan>
                          ))}
                        </text>
                      ) : (
                        <text
                          x={x2 + 6}
                          y={barY + 14}
                          fontSize={12}
                          fill="var(--muted)"
                        >
                          {task.assignments
                            .map((a) => resNameMap.get(a.resourceId) || "")
                            .filter(Boolean)
                            .join(", ")}
                        </text>
                      )}

                      {/* Left & Right Resize Handles */}
                      {(["left", "right"] as const).map((edge) => (
                        <rect
                          key={edge}
                          className="bar-affordance"
                          x={edge === "left" ? x1 : x1 + barW - 6}
                          y={barY + 2}
                          width={6}
                          height={barH - 4}
                          rx={2}
                          fill="var(--fg)"
                          fillOpacity={0.55}
                          style={{ cursor: "ew-resize" }}
                          onPointerDown={(ev) => {
                            ev.stopPropagation();
                            const sx = ev.clientX;
                            let delta = 0;
                            const onMove = (mv: PointerEvent) => {
                              delta = Math.round((mv.clientX - sx) / dayWidth);
                            };
                            const onUp = () => {
                              window.removeEventListener("pointermove", onMove);
                              window.removeEventListener("pointerup", onUp);
                              if (delta !== 0) {
                                props.onResizeTaskEdge(task.id, edge, delta);
                              }
                            };
                            window.addEventListener("pointermove", onMove);
                            window.addEventListener("pointerup", onUp);
                          }}
                        />
                      ))}

                      {/* Right Link Dot for FS Dependency */}
                      <circle
                        className="bar-affordance"
                        cx={x1 + barW + 8}
                        cy={barY + barH / 2}
                        r={5}
                        fill="var(--surface)"
                        stroke="var(--primary)"
                        strokeWidth={2}
                        style={{ cursor: "crosshair" }}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          const rect = svgRef.current?.getBoundingClientRect();
                          if (!rect) return;
                          const sx = x1 + barW + 8;
                          const sy = barY + barH / 2;
                          setLinkPreview({ x1: sx, y1: sy, x2: sx, y2: sy });
                          const onMove = (mv: PointerEvent) => {
                            setLinkPreview({
                              x1: sx,
                              y1: sy,
                              x2: mv.clientX - rect.left,
                              y2: mv.clientY - rect.top,
                            });
                          };
                          const onUp = (upEv: PointerEvent) => {
                            window.removeEventListener("pointermove", onMove);
                            window.removeEventListener("pointerup", onUp);
                            setLinkPreview(null);
                            const hit = document.elementFromPoint(
                              upEv.clientX,
                              upEv.clientY
                            );
                            const grp = hit?.closest("[data-task-id]");
                            const succId = grp?.getAttribute("data-task-id");
                            if (succId && succId !== task.id) {
                              props.onCreateDependency(task.id, succId);
                            }
                          };
                          window.addEventListener("pointermove", onMove);
                          window.addEventListener("pointerup", onUp);
                        }}
                      />
                    </g>
                  );
                })()
              )}
            </g>
          );
        })}

        {/* Live Rubber-Band Dependency Line */}
        {linkPreview && (
          <line
            x1={linkPreview.x1}
            y1={linkPreview.y1}
            x2={linkPreview.x2}
            y2={linkPreview.y2}
            stroke="var(--primary)"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        )}

        {/* Today Line */}
        {todayX >= 0 && todayX <= totalW && (
          <g>
            <line
              x1={todayX}
              y1={headerH}
              x2={todayX}
              y2={totalH}
              stroke="var(--primary)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            <text
              x={todayX + 4}
              y={headerH + 14}
              fontSize={12}
              fontWeight={600}
              fill="var(--primary)"
            >
              {t.todayLabel} {todayIso.slice(5)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
