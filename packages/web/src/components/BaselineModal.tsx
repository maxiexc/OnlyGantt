import { useState, type FormEvent } from "react";
import type { GanttProject, ScheduleResult } from "@onlygantt/core";

interface BaselineModalProps {
  open: boolean;
  project: GanttProject;
  schedule: ScheduleResult;
  onClose: () => void;
  onUpdateProject: (updater: (prev: GanttProject) => GanttProject) => void;
}

export function BaselineModal({
  open,
  project,
  schedule,
  onClose,
  onUpdateProject,
}: BaselineModalProps) {
  const [name, setName] = useState(
    `基準線 v${project.baselines.length + 1}`
  );

  if (!open) return null;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const id = `base-${Date.now().toString().slice(-6)}`;
    const snapshots = project.tasks
      .filter((t) => t.type !== "summary" && schedule.computedTasks[t.id])
      .map((t) => ({
        taskId: t.id,
        start: schedule.computedTasks[t.id].start,
        end: schedule.computedTasks[t.id].end,
      }));

    onUpdateProject((prev) => ({
      ...prev,
      baselines: [
        ...prev.baselines,
        {
          id,
          name: name.trim() || `基準線 v${prev.baselines.length + 1}`,
          createdAt: new Date().toISOString(),
          snapshots,
        },
      ],
      viewConfig: {
        ...prev.viewConfig,
        activeBaselineId: id,
      },
    }));
    setName(`基準線 v${project.baselines.length + 2}`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingBottom: 10,
            borderBottom: "1px solid var(--border-subtle)",
            marginBottom: 12,
          }}
        >
          <strong style={{ fontSize: 14 }}>基準線快照管理 (Baselines)</strong>
          <button type="button" className="btn" onClick={onClose}>
            關閉
          </button>
        </div>

        <form onSubmit={handleCreate} style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1 }}
            placeholder="輸入新基準線名稱..."
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            + 拍攝當前快照
          </button>
        </form>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {project.baselines.length === 0 ? (
            <div style={{ color: "var(--muted)" }}>尚未建立基準線快照。</div>
          ) : (
            project.baselines.map((b) => {
              const isActive = project.viewConfig.activeBaselineId === b.id;
              return (
                <div
                  key={b.id}
                  className="card"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    borderColor: isActive
                      ? "var(--primary)"
                      : "var(--border-subtle)",
                  }}
                >
                  <div>
                    <strong>{b.name}</strong>
                    <div style={{ color: "var(--muted)", fontSize: 12 }}>
                      {b.snapshots.length} 項任務 • {b.createdAt.slice(0, 10)}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={`btn ${isActive ? "btn-primary" : ""}`}
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          viewConfig: {
                            ...prev.viewConfig,
                            activeBaselineId: isActive ? null : b.id,
                          },
                        }))
                      }
                    >
                      {isActive ? "顯示中" : "套用對照"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          baselines: prev.baselines.filter((x) => x.id !== b.id),
                          viewConfig: {
                            ...prev.viewConfig,
                            activeBaselineId:
                              prev.viewConfig.activeBaselineId === b.id
                                ? null
                                : prev.viewConfig.activeBaselineId,
                          },
                        }))
                      }
                    >
                      刪除
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
