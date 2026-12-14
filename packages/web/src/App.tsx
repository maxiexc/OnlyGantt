import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addCalendarDays,
  diffCalendarDays,
  importTasksFromCsv,
  maxIsoDate,
  minIsoDate,
  type GanttProject,
  type GanttTask,
  type IsoDate,
} from "@onlygantt/core";
import type { AiDiffProposal } from "./api/client.js";
import { AiSettingsModal } from "./components/AiSettingsModal.js";
import { BaselineModal } from "./components/BaselineModal.js";
import { CalendarModal } from "./components/CalendarModal.js";
import { FilterZoomBar, type VisibleColumns } from "./components/FilterZoomBar.js";
import { GanttTimelineSvg } from "./components/GanttTimelineSvg.js";
import { NewProjectModal } from "./components/NewProjectModal.js";
import { PdfPreviewModal } from "./components/PdfPreviewModal.js";
import { RightTabsPane, type RightTabKey } from "./components/RightTabsPane.js";
import { SplitResizer } from "./components/SplitResizer.js";
import { TopBar } from "./components/TopBar.js";
import { WbsTable } from "./components/WbsTable.js";
import { useProjectWorkspace } from "./hooks/useProjectWorkspace.js";
import type { AppLanguage } from "./i18n/messages.js";
import {
  downloadCsv,
  downloadGanttPng,
  downloadGanttSvg,
  downloadIcs,
} from "./utils/exportHelpers.js";
import { computeRowLayouts } from "./utils/textWrap.js";

export function App() {
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const ws = useProjectWorkspace(notify);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [rightPaneOpen, setRightPaneOpen] = useState(true);
  const [rightPaneWidth, setRightPaneWidth] = useState(390);
  const [wbsPaneWidth, setWbsPaneWidth] = useState(410);
  const [activeTab, setActiveTab] = useState<RightTabKey>("ai");

  const [search, setSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [visibleCols, setVisibleCols] = useState<VisibleColumns>({
    assignee: true,
    dur: true,
    pct: true,
    float: true,
  });

  const [newModalOpen, setNewModalOpen] = useState(false);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [baselineModalOpen, setBaselineModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);

  const [pendingProposal, setPendingProposal] = useState<AiDiffProposal | null>(
    null
  );
  const [showDiffGhost, setShowDiffGhost] = useState(true);

  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const ganttSvgRef = useRef<SVGSVGElement | null>(null);

  const project = ws.project;
  const schedule = ws.schedule;
  const workload = ws.workload;

  const language: AppLanguage =
    project?.viewConfig.language === "en-US" ? "en-US" : "zh-TW";
  const theme: "light" | "dark" =
    project?.viewConfig.theme === "dark" ? "dark" : "light";
  const zoom = project?.viewConfig.zoom ?? "day";
  const highlightCp = project?.viewConfig.highlightCriticalPath ?? true;
  const onlyCp = project?.viewConfig.onlyCriticalPath ?? false;
  const showBaseline = Boolean(project?.viewConfig.activeBaselineId);
  const embedLabels = project?.viewConfig.embedBarLabels ?? true;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) void ws.redo();
        else void ws.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        void ws.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ws]);

  const collapsedSet = useMemo(
    () => new Set(project?.viewConfig.collapsedTaskIds ?? []),
    [project?.viewConfig.collapsedTaskIds]
  );

  const dayWidth = zoom === "day" ? 34 : zoom === "week" ? 18 : 11;

  const filteredTasks = useMemo(() => {
    if (!project || !schedule) return [];
    const q = search.trim().toLowerCase();
    const resMap = new Map(project.resources.map((r) => [r.id, r.name]));

    return project.tasks.filter((t) => {
      if (t.parentId && collapsedSet.has(t.parentId)) return false;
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
      if (q) {
        const hit =
          t.title.toLowerCase().includes(q) ||
          (t.tags ?? []).some((tg) => tg.toLowerCase().includes(q)) ||
          t.assignments.some((a) =>
            (resMap.get(a.resourceId) || "").toLowerCase().includes(q)
          );
        if (!hit && t.type !== "summary") return false;
      }
      return true;
    });
  }, [
    project,
    schedule,
    collapsedSet,
    onlyCp,
    assigneeFilter,
    statusFilter,
    search,
  ]);

  const todayIso: IsoDate = useMemo(
    () => new Date().toISOString().slice(0, 10),
    []
  );

  const { timelineStart, timelineEnd } = useMemo(() => {
    if (!project || !schedule) {
      return { timelineStart: todayIso, timelineEnd: addCalendarDays(todayIso, 30) };
    }
    const baseStart = minIsoDate(project.project.startDate, schedule.projectStart);
    const baseEnd = maxIsoDate(schedule.projectEnd, addCalendarDays(baseStart, 28));
    return {
      timelineStart: addCalendarDays(baseStart, -3),
      timelineEnd: addCalendarDays(baseEnd, 7),
    };
  }, [project, schedule, todayIso]);

  const rowLayouts = useMemo(() => {
    if (!schedule) return [];
    return computeRowLayouts({
      tasks: filteredTasks,
      computedTasks: schedule.computedTasks,
      timelineStart,
      dayWidth,
      embedBarLabels: embedLabels,
      showBaseline,
    });
  }, [
    filteredTasks,
    schedule,
    timelineStart,
    dayWidth,
    embedLabels,
    showBaseline,
  ]);

  const diffGhostMap = useMemo(() => {
    if (!pendingProposal || !showDiffGhost) return undefined;
    const map: Record<string, { start: IsoDate; end: IsoDate; badge: string }> = {};
    for (const c of pendingProposal.changes) {
      if (c.afterStart && c.afterEnd && c.kind !== "deleted") {
        const delta = c.deltaDays ?? 0;
        map[c.taskId] = {
          start: c.afterStart,
          end: c.afterEnd,
          badge: delta === 0 ? "調整" : `${delta > 0 ? "+" : ""}${delta}d`,
        };
      }
    }
    return map;
  }, [pendingProposal, showDiffGhost]);

  const activeBaseline = useMemo(() => {
    if (!project || !project.viewConfig.activeBaselineId) return null;
    return (
      project.baselines.find(
        (b) => b.id === project.viewConfig.activeBaselineId
      ) || null
    );
  }, [project]);

  const selectedTask = useMemo(
    () => project?.tasks.find((t) => t.id === selectedTaskId) || null,
    [project, selectedTaskId]
  );

  const updateViewConfig = (patch: Partial<GanttProject["viewConfig"]>) => {
    void ws.commitProject(
      (prev) => ({
        ...prev,
        viewConfig: { ...prev.viewConfig, ...patch },
      }),
      { recordUndo: false }
    );
  };

  const handleUpdateTask = (
    taskId: string,
    updater: (t: GanttTask) => GanttTask
  ) => {
    void ws.commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? updater(t) : t)),
    }));
  };

  const handleAddTask = (parentId: string | null = null) => {
    if (!project) return;
    const newId = `task-${Date.now().toString().slice(-6)}`;
    const nextIdx = project.tasks.length + 1;
    const newTask: GanttTask = {
      id: newId,
      parentId,
      wbs: String(nextIdx),
      title: `新工作項目 ${nextIdx}`,
      type: "task",
      scheduleMode: "auto",
      durationWorkdays: 3,
      constraint: { type: "ASAP" },
      progress: 0,
      status: "not_started",
      priority: "medium",
      dependencies: [],
      assignments: [],
      avoidMemberLeaves: true,
      tags: [],
    };
    void ws
      .commitProject((prev) => ({
        ...prev,
        tasks: [...prev.tasks, newTask],
      }))
      .then((ok) => {
        if (ok) {
          setSelectedTaskId(newId);
          setActiveTab("details");
          setRightPaneOpen(true);
        }
      });
  };

  const handleDeleteTask = (taskId: string) => {
    void ws.commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks
        .filter((t) => t.id !== taskId && t.parentId !== taskId)
        .map((t) => ({
          ...t,
          dependencies: t.dependencies.filter(
            (d) => d.predecessorId !== taskId
          ),
        })),
    }));
    if (selectedTaskId === taskId) setSelectedTaskId(null);
  };

  const handleShiftTaskDays = (taskId: string, deltaDays: number) => {
    if (!schedule) return;
    const comp = schedule.computedTasks[taskId];
    if (!comp) return;
    void ws.commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const baseStart =
          t.scheduleMode === "manual" && t.start ? t.start : comp.start;
        const baseEnd =
          t.scheduleMode === "manual" && t.end ? t.end : comp.end;
        return {
          ...t,
          scheduleMode: "manual",
          start: addCalendarDays(baseStart, deltaDays),
          end: addCalendarDays(baseEnd, deltaDays),
        };
      }),
    }));
  };

  const handleResizeTaskEdge = (
    taskId: string,
    edge: "left" | "right",
    deltaDays: number
  ) => {
    if (!schedule) return;
    const comp = schedule.computedTasks[taskId];
    if (!comp) return;
    void ws.commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        if (edge === "right") {
          const nextDur = Math.max(1, t.durationWorkdays + deltaDays);
          const baseStart =
            t.scheduleMode === "manual" && t.start ? t.start : comp.start;
          const baseEnd =
            t.scheduleMode === "manual" && t.end ? t.end : comp.end;
          const nextEnd = addCalendarDays(baseEnd, deltaDays);
          return {
            ...t,
            durationWorkdays: nextDur,
            ...(t.scheduleMode === "manual"
              ? { end: nextEnd >= baseStart ? nextEnd : baseStart }
              : {}),
          };
        }
        const baseStart =
          t.scheduleMode === "manual" && t.start ? t.start : comp.start;
        const baseEnd =
          t.scheduleMode === "manual" && t.end ? t.end : comp.end;
        const nextStart = addCalendarDays(baseStart, deltaDays);
        if (nextStart > baseEnd) return t;
        return {
          ...t,
          scheduleMode: "manual",
          start: nextStart,
          end: baseEnd,
          durationWorkdays: Math.max(1, t.durationWorkdays - deltaDays),
        };
      }),
    }));
  };

  const handleCreateDependency = (predId: string, succId: string) => {
    void ws.commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== succId) return t;
        if (t.dependencies.some((d) => d.predecessorId === predId)) return t;
        return {
          ...t,
          dependencies: [
            ...t.dependencies,
            { predecessorId: predId, type: "FS", lagWorkdays: 0 },
          ],
        };
      }),
    }));
  };

  const handleJumpToday = () => {
    const scroller = timelineScrollRef.current;
    if (!scroller) return;
    const targetIso =
      todayIso >= timelineStart && todayIso <= timelineEnd
        ? todayIso
        : project?.project.startDate || timelineStart;
    const x = diffCalendarDays(timelineStart, targetIso) * dayWidth;
    scroller.scrollTo({ left: Math.max(0, x - 120), behavior: "smooth" });
  };

  const handleDownloadJson = () => {
    if (!project) return;
    const blob = new Blob([JSON.stringify(project, null, 2) + "\n"], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = ws.activeFileName || "project.gantt.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDuplicate = () => {
    if (!ws.activeFileName) return;
    const suggested = ws.activeFileName.replace(
      /\.gantt\.json$/,
      `-copy.gantt.json`
    );
    const target = window.prompt("輸入複製後的新檔案名稱：", suggested);
    if (!target) return;
    void ws
      .duplicateCurrent(target)
      .then(() => notify(`已複製為 ${target}`))
      .catch((err) => notify(err instanceof Error ? err.message : "複製失敗"));
  };

  const handleImportCsv = (csvText: string) => {
    const imported = importTasksFromCsv(csvText);
    if (imported.length === 0) {
      notify("CSV 檔案內沒有可匯入的任務資料。");
      return;
    }
    void ws
      .commitProject((prev) => ({
        ...prev,
        tasks: imported,
      }))
      .then((ok) => {
        if (ok) notify(`已匯入 ${imported.length} 項 CSV 任務`);
      });
  };

  const criticalCount = useMemo(() => {
    if (!project || !schedule) return 0;
    return project.tasks.filter(
      (t) => t.type !== "summary" && schedule.computedTasks[t.id]?.isCritical
    ).length;
  }, [project, schedule]);

  if (ws.loading && !project) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: "center", justifyContent: "center" }}
      >
        <span>載入專案工作區中...</span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        projects={ws.projects}
        activeFileName={ws.activeFileName}
        project={project}
        syncStatus={ws.syncStatus}
        durationWorkdays={schedule?.projectDurationWorkdays ?? 0}
        criticalCount={criticalCount}
        conflictCount={workload?.conflicts.length ?? 0}
        canUndo={ws.canUndo}
        canRedo={ws.canRedo}
        language={language}
        theme={theme}
        rightPaneOpen={rightPaneOpen}
        onSelectProject={(f) => {
          setSelectedTaskId(null);
          setPendingProposal(null);
          void ws.openProject(f, true);
        }}
        onOpenNewModal={() => setNewModalOpen(true)}
        onDuplicate={handleDuplicate}
        onImportJson={(fileName, parsed) => {
          void ws
            .createAndOpen({ fileName, project: parsed })
            .then(() => notify(`已匯入 ${fileName}`))
            .catch((err) =>
              notify(err instanceof Error ? err.message : "匯入失敗")
            );
        }}
        onDownloadJson={handleDownloadJson}
        onImportCsv={handleImportCsv}
        onExportCsv={() => {
          if (project) downloadCsv(project, ws.activeFileName);
        }}
        onExportIcs={(milestonesOnly) => {
          if (project) downloadIcs(project, ws.activeFileName, milestonesOnly);
        }}
        onExportPng={() =>
          downloadGanttPng(ganttSvgRef.current, ws.activeFileName)
        }
        onExportSvg={() =>
          downloadGanttSvg(ganttSvgRef.current, ws.activeFileName)
        }
        onOpenCalendar={() => setCalendarModalOpen(true)}
        onOpenBaselines={() => setBaselineModalOpen(true)}
        onOpenPdf={() => setPdfModalOpen(true)}
        onUndo={() => void ws.undo()}
        onRedo={() => void ws.redo()}
        onToggleLanguage={() =>
          updateViewConfig({
            language: language === "zh-TW" ? "en-US" : "zh-TW",
          })
        }
        onToggleTheme={() =>
          updateViewConfig({ theme: theme === "dark" ? "light" : "dark" })
        }
        onToggleRightPane={() => setRightPaneOpen((v) => !v)}
        onClickConflicts={() => {
          setRightPaneOpen(true);
          setActiveTab("resources");
        }}
      />

      {!project || !schedule ? (
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          <span>工作區內目前沒有專案檔。</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setNewModalOpen(true)}
          >
            + 新建第一個專案
          </button>
        </div>
      ) : (
        <div className="split-root">
          <section className="left-pane">
            <FilterZoomBar
              language={language}
              search={search}
              highlightCp={highlightCp}
              onlyCp={onlyCp}
              showBaseline={showBaseline}
              embedLabels={embedLabels}
              assigneeFilter={assigneeFilter}
              statusFilter={statusFilter}
              zoom={zoom}
              resources={project.resources}
              visibleCols={visibleCols}
              onSearchChange={setSearch}
              onToggleHighlightCp={() =>
                updateViewConfig({ highlightCriticalPath: !highlightCp })
              }
              onToggleOnlyCp={() =>
                updateViewConfig({ onlyCriticalPath: !onlyCp })
              }
              onToggleBaseline={() =>
                updateViewConfig({
                  activeBaselineId: showBaseline
                    ? null
                    : project.baselines[0]?.id ?? null,
                })
              }
              onToggleEmbedLabels={() =>
                updateViewConfig({ embedBarLabels: !embedLabels })
              }
              onAssigneeChange={setAssigneeFilter}
              onStatusChange={setStatusFilter}
              onToggleCol={(col) =>
                setVisibleCols((prev) => ({ ...prev, [col]: !prev[col] }))
              }
              onZoomChange={(z) => updateViewConfig({ zoom: z })}
              onJumpToday={handleJumpToday}
              onAddTask={() => handleAddTask(null)}
            />

            <div className="gantt-vscroll scroll-thin">
              <WbsTable
                width={wbsPaneWidth}
                layouts={rowLayouts}
                resources={project.resources}
                collapsedIds={collapsedSet}
                selectedTaskId={selectedTaskId}
                visibleCols={visibleCols}
                language={language}
                onSelectTask={(id) => {
                  setSelectedTaskId(id);
                  setActiveTab("details");
                  setRightPaneOpen(true);
                }}
                onToggleCollapse={(id) => {
                  const next = new Set(collapsedSet);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  updateViewConfig({ collapsedTaskIds: Array.from(next) });
                }}
                onRenameTask={(id, title) =>
                  handleUpdateTask(id, (t) => ({ ...t, title }))
                }
                onAddChildTask={(parentId) => handleAddTask(parentId)}
                onDeleteTask={handleDeleteTask}
              />

              <SplitResizer
                currentWidth={wbsPaneWidth}
                minWidth={220}
                maxWidth={680}
                title="拖曳調整表格寬度"
                onResize={setWbsPaneWidth}
              />

              <GanttTimelineSvg
                layouts={rowLayouts}
                calendar={project.calendar}
                resources={project.resources}
                timelineStart={timelineStart}
                timelineEnd={timelineEnd}
                todayIso={todayIso}
                dayWidth={dayWidth}
                zoom={zoom}
                highlightCp={highlightCp}
                showBaseline={showBaseline}
                activeBaseline={activeBaseline}
                embedLabels={embedLabels}
                selectedTaskId={selectedTaskId}
                language={language}
                scrollContainerRef={timelineScrollRef}
                externalSvgRef={ganttSvgRef}
                diffGhostMap={diffGhostMap}
                onSelectTask={(id) => {
                  setSelectedTaskId(id);
                  setActiveTab("details");
                  setRightPaneOpen(true);
                }}
                onShiftTaskDays={handleShiftTaskDays}
                onResizeTaskEdge={handleResizeTaskEdge}
                onCreateDependency={handleCreateDependency}
              />
            </div>
          </section>

          {rightPaneOpen && (
            <>
              <SplitResizer
                currentWidth={rightPaneWidth}
                minWidth={280}
                maxWidth={660}
                invert
                title="拖曳調整左右子畫面比例"
                onResize={setRightPaneWidth}
              />
              <RightTabsPane
                width={rightPaneWidth}
                activeTab={activeTab}
                language={language}
                activeFileName={ws.activeFileName}
                project={project}
                schedule={schedule}
                workload={workload}
                selectedTask={selectedTask}
                pendingProposal={pendingProposal}
                showDiffGhost={showDiffGhost}
                onToggleDiffGhost={setShowDiffGhost}
                onProposalGenerated={setPendingProposal}
                onApplyProposal={(proposal) => {
                  void ws
                    .commitProject(() => proposal.proposedProject)
                    .then((ok) => {
                      if (ok) {
                        setPendingProposal(null);
                        notify("已套用 AI 排程變更（可使用 Ctrl+Z 復原）");
                      }
                    });
                }}
                onDismissProposal={() => setPendingProposal(null)}
                onOpenAiSettings={() => setAiSettingsOpen(true)}
                onTabChange={setActiveTab}
                onUpdateTask={handleUpdateTask}
                onAddResource={(name, role) => {
                  void ws.commitProject((prev) => ({
                    ...prev,
                    resources: [
                      ...prev.resources,
                      {
                        id: `res-${Date.now().toString().slice(-6)}`,
                        name,
                        role,
                        defaultCapacityPct: 100,
                        personalLeaves: [],
                      },
                    ],
                  }));
                }}
                onAddLeave={(resourceId, start, end, label) => {
                  void ws.commitProject((prev) => ({
                    ...prev,
                    resources: prev.resources.map((r) =>
                      r.id === resourceId
                        ? {
                            ...r,
                            personalLeaves: [
                              ...r.personalLeaves,
                              {
                                id: `lv-${Date.now().toString().slice(-6)}`,
                                start,
                                end,
                                label,
                                source: "manual",
                              },
                            ],
                          }
                        : r
                    ),
                  }));
                }}
                onDeleteLeave={(resourceId, leaveId) => {
                  void ws.commitProject((prev) => ({
                    ...prev,
                    resources: prev.resources.map((r) =>
                      r.id === resourceId
                        ? {
                            ...r,
                            personalLeaves: r.personalLeaves.filter(
                              (l) => l.id !== leaveId
                            ),
                          }
                        : r
                    ),
                  }));
                }}
              />
            </>
          )}
        </div>
      )}

      <NewProjectModal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        onCreate={async (payload) => {
          await ws.createAndOpen(payload);
          notify(`已建立專案 ${payload.name}`);
        }}
      />

      {project && (
        <CalendarModal
          open={calendarModalOpen}
          project={project}
          onClose={() => setCalendarModalOpen(false)}
          onUpdateProject={(updater) => void ws.commitProject(updater)}
        />
      )}

      {project && schedule && (
        <BaselineModal
          open={baselineModalOpen}
          project={project}
          schedule={schedule}
          onClose={() => setBaselineModalOpen(false)}
          onUpdateProject={(updater) => void ws.commitProject(updater)}
        />
      )}

      {project && schedule && (
        <PdfPreviewModal
          open={pdfModalOpen}
          activeFileName={ws.activeFileName}
          project={project}
          schedule={schedule}
          zoom={zoom}
          highlightCp={highlightCp}
          onlyCp={onlyCp}
          showBaseline={showBaseline}
          embedLabels={embedLabels}
          assigneeFilter={assigneeFilter}
          statusFilter={statusFilter}
          search={search}
          onClose={() => setPdfModalOpen(false)}
        />
      )}

      <AiSettingsModal
        open={aiSettingsOpen}
        onClose={() => setAiSettingsOpen(false)}
        onSaved={() => notify("已更新 AI 模型與金鑰設定")}
      />

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}
