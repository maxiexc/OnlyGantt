import { useState } from "react";
import type {
  ComputedTask,
  ConstraintType,
  DependencyType,
  GanttProject,
  GanttTask,
  ScheduleMode,
  TaskPriority,
  TaskStatus,
  TaskType,
} from "@onlygantt/core";

interface TaskDetailsTabProps {
  project: GanttProject;
  task: GanttTask | null;
  computed: ComputedTask | null;
  onUpdateTask: (taskId: string, updater: (t: GanttTask) => GanttTask) => void;
}

export function TaskDetailsTab({
  project,
  task,
  computed,
  onUpdateTask,
}: TaskDetailsTabProps) {
  const [newPredId, setNewPredId] = useState("");
  const [newDepType, setNewDepType] = useState<DependencyType>("FS");
  const [newLag, setNewLag] = useState(0);
  const [newTag, setNewTag] = useState("");

  if (!task || !computed) {
    return (
      <div className="card" style={{ color: "var(--muted)", textAlign: "center" }}>
        請在左側表格或甘特圖點擊任一工作項目以檢視與編輯詳情。
      </div>
    );
  }

  const summaryOptions = project.tasks.filter(
    (t) => t.type === "summary" && t.id !== task.id
  );
  const predCandidates = project.tasks.filter(
    (t) =>
      t.id !== task.id &&
      !task.dependencies.some((d) => d.predecessorId === t.id)
  );

  const taskMap = new Map(project.tasks.map((t) => [t.id, t]));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <span
            className="pill"
            style={{
              borderColor: computed.isCritical ? "var(--error)" : "var(--border)",
              color: computed.isCritical ? "var(--error)" : "var(--muted)",
            }}
          >
            {computed.isCritical
              ? "關鍵路徑 • Float 0d"
              : `非關鍵 • Float ${computed.totalFloat}d`}
          </span>

          <button
            type="button"
            className="btn"
            onClick={() =>
              onUpdateTask(task.id, (prev) => ({
                ...prev,
                scheduleMode:
                  prev.scheduleMode === "auto" ? "manual" : "auto",
                start: prev.start || computed.start,
                end: prev.end || computed.end,
              }))
            }
          >
            {task.scheduleMode === "auto"
              ? "自動排程 (Auto)"
              : "手動釘選 (Pinned)"}
          </button>
        </div>

        <div>
          <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
            任務名稱
          </label>
          <input
            type="text"
            className="input"
            style={{ width: "100%" }}
            value={task.title}
            onChange={(e) =>
              onUpdateTask(task.id, (prev) => ({ ...prev, title: e.target.value }))
            }
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              類型
            </label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={task.type}
              onChange={(e) => {
                const nextType = e.target.value as TaskType;
                onUpdateTask(task.id, (prev) => ({
                  ...prev,
                  type: nextType,
                  durationWorkdays:
                    nextType === "milestone" ? 0 : Math.max(1, prev.durationWorkdays),
                }));
              }}
            >
              <option value="task">工作項目 (Task)</option>
              <option value="milestone">里程碑 (Milestone)</option>
              <option value="summary">摘要群組 (Summary)</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              上層摘要 (Parent)
            </label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={task.parentId ?? ""}
              onChange={(e) =>
                onUpdateTask(task.id, (prev) => ({
                  ...prev,
                  parentId: e.target.value || null,
                }))
              }
            >
              <option value="">（頂層）</option>
              {summaryOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {task.type !== "summary" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 78px", gap: 8 }}>
            <div>
              <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
                開始日期
              </label>
              <input
                type="date"
                className="input"
                style={{ width: "100%" }}
                value={
                  task.scheduleMode === "manual"
                    ? task.start || computed.start
                    : computed.start
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  onUpdateTask(task.id, (prev) => ({
                    ...prev,
                    scheduleMode: "manual" as ScheduleMode,
                    start: val,
                    end: prev.end && prev.end >= val ? prev.end : val,
                  }));
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
                結束日期
              </label>
              <input
                type="date"
                className="input"
                style={{ width: "100%" }}
                value={
                  task.scheduleMode === "manual"
                    ? task.end || computed.end
                    : computed.end
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  onUpdateTask(task.id, (prev) => ({
                    ...prev,
                    scheduleMode: "manual" as ScheduleMode,
                    start: prev.start || computed.start,
                    end: val >= (prev.start || computed.start) ? val : prev.start || computed.start,
                  }));
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
                工期 (天)
              </label>
              <input
                type="number"
                className="input"
                style={{ width: "100%" }}
                min={task.type === "milestone" ? 0 : 1}
                disabled={task.type === "milestone"}
                value={task.durationWorkdays}
                onChange={(e) => {
                  const d = Math.max(1, Number.parseInt(e.target.value || "1", 10));
                  onUpdateTask(task.id, (prev) => ({
                    ...prev,
                    durationWorkdays: d,
                  }));
                }}
              />
            </div>
          </div>
        )}

        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              color: "var(--muted)",
              marginBottom: 4,
            }}
          >
            <span>完成度</span>
            <strong className="tabular-nums" style={{ color: "var(--fg)" }}>
              {computed.progress}%
            </strong>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            style={{ width: "100%" }}
            disabled={task.type === "summary"}
            value={task.progress}
            onChange={(e) =>
              onUpdateTask(task.id, (prev) => ({
                ...prev,
                progress: Number(e.target.value),
              }))
            }
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              狀態
            </label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={task.status}
              onChange={(e) =>
                onUpdateTask(task.id, (prev) => ({
                  ...prev,
                  status: e.target.value as TaskStatus,
                }))
              }
            >
              <option value="not_started">未開始</option>
              <option value="in_progress">進行中</option>
              <option value="done">已完成</option>
              <option value="blocked">阻擋</option>
            </select>
          </div>
          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              優先級
            </label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={task.priority}
              onChange={(e) =>
                onUpdateTask(task.id, (prev) => ({
                  ...prev,
                  priority: e.target.value as TaskPriority,
                }))
              }
            >
              <option value="low">低</option>
              <option value="medium">中</option>
              <option value="high">高</option>
              <option value="critical">關鍵</option>
            </select>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              排程限制 (Constraint)
            </label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={task.constraint?.type || "ASAP"}
              onChange={(e) => {
                const cType = e.target.value as ConstraintType;
                onUpdateTask(task.id, (prev) => ({
                  ...prev,
                  constraint:
                    cType === "ASAP"
                      ? { type: "ASAP" }
                      : { type: cType, date: prev.constraint?.date || computed.start },
                }));
              }}
            >
              <option value="ASAP">ASAP（儘快開始）</option>
              <option value="SNET">SNET（最早開始於）</option>
              <option value="FNLT">FNLT（最晚完成於）</option>
              <option value="MSO">MSO（必須開始於）</option>
            </select>
          </div>
          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              限制日期
            </label>
            <input
              type="date"
              className="input"
              style={{ width: "100%" }}
              disabled={!task.constraint || task.constraint.type === "ASAP"}
              value={task.constraint?.date || ""}
              onChange={(e) =>
                onUpdateTask(task.id, (prev) => ({
                  ...prev,
                  constraint: {
                    type: prev.constraint?.type || "SNET",
                    date: e.target.value,
                  },
                }))
              }
            />
          </div>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={Boolean(task.avoidMemberLeaves)}
            onChange={(e) =>
              onUpdateTask(task.id, (prev) => ({
                ...prev,
                avoidMemberLeaves: e.target.checked,
              }))
            }
          />
          <span>自動避開指派成員個人休假</span>
        </label>
      </div>

      {/* Assignees */}
      {task.type !== "summary" && (
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <strong style={{ fontSize: 12 }}>指派負責人與投入比例 (%)</strong>
          {project.resources.length === 0 ? (
            <span style={{ color: "var(--muted)" }}>
              尚未建立成員，請先到「資源與休假」分頁新增。
            </span>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {project.resources.map((res) => {
                const existing = task.assignments.find(
                  (a) => a.resourceId === res.id
                );
                return (
                  <div
                    key={res.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(existing)}
                        onChange={(e) => {
                          onUpdateTask(task.id, (prev) => ({
                            ...prev,
                            assignments: e.target.checked
                              ? [
                                  ...prev.assignments,
                                  { resourceId: res.id, allocationPct: 100 },
                                ]
                              : prev.assignments.filter(
                                  (a) => a.resourceId !== res.id
                                ),
                          }));
                        }}
                      />
                      <span>{res.name}</span>
                    </label>
                    {existing && (
                      <input
                        type="number"
                        className="input tabular-nums"
                        style={{ width: 68 }}
                        min={10}
                        max={300}
                        step={10}
                        value={existing.allocationPct}
                        onChange={(e) => {
                          const pct = Math.max(
                            0,
                            Number.parseInt(e.target.value || "0", 10)
                          );
                          onUpdateTask(task.id, (prev) => ({
                            ...prev,
                            assignments: prev.assignments.map((a) =>
                              a.resourceId === res.id
                                ? { ...a, allocationPct: pct }
                                : a
                            ),
                          }));
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Predecessor Dependencies */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: 12 }}>前置依賴項目 (Predecessors)</strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {task.dependencies.length === 0 ? (
            <span style={{ color: "var(--muted)" }}>無前置依賴</span>
          ) : (
            task.dependencies.map((dep, idx) => (
              <span
                key={`${dep.predecessorId}-${idx}`}
                className="kpi-pill"
                style={{ fontFamily: "monospace" }}
              >
                {taskMap.get(dep.predecessorId)?.wbs || dep.predecessorId}{" "}
                {dep.type}
                {dep.lagWorkdays !== 0
                  ? `${dep.lagWorkdays > 0 ? "+" : ""}${dep.lagWorkdays}d`
                  : ""}
                <button
                  type="button"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "var(--error)",
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                  onClick={() =>
                    onUpdateTask(task.id, (prev) => ({
                      ...prev,
                      dependencies: prev.dependencies.filter((_, i) => i !== idx),
                    }))
                  }
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 64px 56px auto", gap: 6 }}>
          <select
            className="select"
            value={newPredId}
            onChange={(e) => setNewPredId(e.target.value)}
          >
            <option value="">選擇前置任務...</option>
            {predCandidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={newDepType}
            onChange={(e) => setNewDepType(e.target.value as DependencyType)}
          >
            <option value="FS">FS</option>
            <option value="SS">SS</option>
            <option value="FF">FF</option>
            <option value="SF">SF</option>
          </select>
          <input
            type="number"
            className="input"
            value={newLag}
            title="Lag/Lead 工作天"
            onChange={(e) =>
              setNewLag(Number.parseInt(e.target.value || "0", 10) || 0)
            }
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!newPredId}
            onClick={() => {
              if (!newPredId) return;
              onUpdateTask(task.id, (prev) => ({
                ...prev,
                dependencies: [
                  ...prev.dependencies,
                  {
                    predecessorId: newPredId,
                    type: newDepType,
                    lagWorkdays: newLag,
                  },
                ],
              }));
              setNewPredId("");
              setNewLag(0);
            }}
          >
            新增
          </button>
        </div>
      </div>

      {/* Tags & Notes */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: 12 }}>標籤與 Markdown 備註</strong>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {(task.tags || []).map((tg, idx) => (
            <span key={idx} className="kpi-pill">
              {tg}
              <button
                type="button"
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--error)",
                  cursor: "pointer",
                }}
                onClick={() =>
                  onUpdateTask(task.id, (prev) => ({
                    ...prev,
                    tags: (prev.tags || []).filter((_, i) => i !== idx),
                  }))
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1 }}
            placeholder="新增標籤..."
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              const v = newTag.trim();
              if (!v) return;
              onUpdateTask(task.id, (prev) => ({
                ...prev,
                tags: [...(prev.tags || []), v],
              }));
              setNewTag("");
            }}
          >
            加入
          </button>
        </div>
        <textarea
          className="textarea"
          rows={3}
          placeholder="Markdown 備註..."
          value={task.notesMarkdown || ""}
          onChange={(e) =>
            onUpdateTask(task.id, (prev) => ({
              ...prev,
              notesMarkdown: e.target.value,
            }))
          }
        />
      </div>
    </div>
  );
}
