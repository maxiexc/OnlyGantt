import { useState } from "react";
import type { ResourceMember } from "@onlygantt/core";
import { ChevronDown, ChevronRight, Pin, Plus, Trash2 } from "lucide-react";
import { MESSAGES, type AppLanguage } from "../i18n/messages.js";
import type { RowLayout } from "../utils/textWrap.js";
import type { VisibleColumns } from "./FilterZoomBar.js";

interface WbsTableProps {
  width: number;
  layouts: RowLayout[];
  resources: ResourceMember[];
  collapsedIds: Set<string>;
  selectedTaskId: string | null;
  visibleCols: VisibleColumns;
  language: AppLanguage;
  onSelectTask: (taskId: string) => void;
  onToggleCollapse: (taskId: string) => void;
  onRenameTask: (taskId: string, nextTitle: string) => void;
  onAddChildTask: (parentId: string) => void;
  onDeleteTask: (taskId: string) => void;
}

export function WbsTable(props: WbsTableProps) {
  const {
    width,
    layouts,
    resources,
    collapsedIds,
    selectedTaskId,
    visibleCols,
    language,
  } = props;
  const t = MESSAGES[language];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const colParts = ["1fr"];
  if (visibleCols.assignee) colParts.push("68px");
  if (visibleCols.dur) colParts.push("44px");
  if (visibleCols.pct) colParts.push("40px");
  if (visibleCols.float) colParts.push("44px");
  const gridTemplateColumns = colParts.join(" ");

  const resNameMap = new Map(resources.map((r) => [r.id, r.name]));

  const commitRename = (taskId: string, prevTitle: string) => {
    const trimmed = draftTitle.trim();
    setEditingId(null);
    if (trimmed && trimmed !== prevTitle) {
      props.onRenameTask(taskId, trimmed);
    }
  };

  return (
    <div className="wbs-pane" style={{ width }}>
      <div className="wbs-header" style={{ gridTemplateColumns }}>
        <div style={{ paddingLeft: 4 }}>{t.colTask}</div>
        {visibleCols.assignee && (
          <div style={{ textAlign: "center" }}>{t.colAssignee}</div>
        )}
        {visibleCols.dur && (
          <div style={{ textAlign: "right", paddingRight: 4 }}>
            {t.colDuration}
          </div>
        )}
        {visibleCols.pct && (
          <div style={{ textAlign: "right", paddingRight: 4 }}>%</div>
        )}
        {visibleCols.float && (
          <div style={{ textAlign: "right", paddingRight: 4 }}>{t.colFloat}</div>
        )}
      </div>

      <div>
        {layouts.map(({ task, computed, rowH }) => {
          const isSummary = task.type === "summary";
          const isCollapsed = collapsedIds.has(task.id);
          const isSelected = selectedTaskId === task.id;
          const isEditing = editingId === task.id;

          return (
            <div
              key={task.id}
              className={`wbs-row ${isSelected ? "selected" : ""}`}
              style={{ height: rowH, gridTemplateColumns }}
              onClick={() => {
                if (!isEditing) props.onSelectTask(task.id);
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  minWidth: 0,
                  paddingLeft: isSummary ? 2 : task.parentId ? 18 : 6,
                  fontWeight: isSummary ? 600 : 400,
                }}
              >
                {isSummary && (
                  <button
                    type="button"
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--fg)",
                      cursor: "pointer",
                      padding: 2,
                      display: "inline-flex",
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onToggleCollapse(task.id);
                    }}
                  >
                    {isCollapsed ? (
                      <ChevronRight size={14} />
                    ) : (
                      <ChevronDown size={14} />
                    )}
                  </button>
                )}

                {task.type === "milestone" && (
                  <span style={{ color: "var(--primary)", flexShrink: 0 }}>
                    ◆
                  </span>
                )}

                {isEditing ? (
                  <input
                    type="text"
                    className="input"
                    style={{ flex: 1, minWidth: 0, padding: "2px 6px" }}
                    autoFocus
                    value={draftTitle}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(task.id, task.title);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    onBlur={() => commitRename(task.id, task.title)}
                  />
                ) : (
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      flex: 1,
                    }}
                    title="雙擊編輯名稱"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingId(task.id);
                      setDraftTitle(task.title);
                    }}
                  >
                    {task.title}
                  </span>
                )}

                {!isSummary && task.scheduleMode === "manual" && (
                  <span
                    title="手動釘選日期"
                    style={{ display: "inline-flex", flexShrink: 0 }}
                  >
                    <Pin size={12} style={{ color: "var(--muted)" }} />
                  </span>
                )}

                {isSelected && isSummary && (
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "1px 4px" }}
                    title="新增子任務"
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onAddChildTask(task.id);
                    }}
                  >
                    <Plus size={12} />
                  </button>
                )}
                {isSelected && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: "1px 4px" }}
                    title="刪除任務"
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onDeleteTask(task.id);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>

              {visibleCols.assignee && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    gap: 3,
                    overflow: "hidden",
                  }}
                >
                  {task.assignments.length > 0 ? (
                    task.assignments.slice(0, 2).map((a) => {
                      const name = resNameMap.get(a.resourceId) || a.resourceId;
                      return (
                        <span
                          key={a.resourceId}
                          title={`${name} (${a.allocationPct}%)`}
                          style={{
                            padding: "1px 5px",
                            borderRadius: 4,
                            background: "var(--surface-2)",
                            border: "1px solid var(--border-subtle)",
                          }}
                        >
                          {name.slice(0, 2)}
                        </span>
                      );
                    })
                  ) : (
                    <span style={{ color: "var(--muted)" }}>—</span>
                  )}
                </div>
              )}

              {visibleCols.dur && (
                <div
                  className="tabular-nums"
                  style={{
                    textAlign: "right",
                    paddingRight: 4,
                    color: "var(--muted)",
                  }}
                >
                  {task.type === "milestone"
                    ? "0d"
                    : `${computed.durationWorkdays}d`}
                </div>
              )}

              {visibleCols.pct && (
                <div
                  className="tabular-nums"
                  style={{ textAlign: "right", paddingRight: 4 }}
                >
                  {computed.progress}%
                </div>
              )}

              {visibleCols.float && (
                <div
                  className="tabular-nums"
                  style={{
                    textAlign: "right",
                    paddingRight: 4,
                    fontWeight: computed.isCritical ? 600 : 400,
                    color: computed.isCritical ? "var(--error)" : "var(--muted)",
                  }}
                >
                  {computed.totalFloat}d
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
