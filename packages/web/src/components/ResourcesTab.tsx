import { useState, type FormEvent } from "react";
import {
  addCalendarDays,
  type GanttProject,
  type IsoDate,
  type WorkloadReport,
} from "@onlygantt/core";

interface ResourcesTabProps {
  project: GanttProject;
  workload: WorkloadReport | null;
  onAddResource: (name: string, role: string) => void;
  onAddLeave: (
    resourceId: string,
    start: IsoDate,
    end: IsoDate,
    label: string
  ) => void;
  onDeleteLeave: (resourceId: string, leaveId: string) => void;
}

export function ResourcesTab({
  project,
  workload,
  onAddResource,
  onAddLeave,
  onDeleteLeave,
}: ResourcesTabProps) {
  const [resName, setResName] = useState("");
  const [resRole, setResRole] = useState("");
  const [leaveResId, setLeaveResId] = useState(project.resources[0]?.id || "");
  const [leaveStart, setLeaveStart] = useState(project.project.startDate);
  const [leaveEnd, setLeaveEnd] = useState(project.project.startDate);
  const [leaveLabel, setLeaveLabel] = useState("特休");

  const days: IsoDate[] = [];
  if (workload) {
    let cur = workload.rangeStart;
    while (cur <= workload.rangeEnd && days.length < 35) {
      days.push(cur);
      cur = addCalendarDays(cur, 1);
    }
  }

  const handleAddRes = (e: FormEvent) => {
    e.preventDefault();
    const n = resName.trim();
    if (!n) return;
    onAddResource(n, resRole.trim());
    setResName("");
    setResRole("");
  };

  const handleAddLeave = (e: FormEvent) => {
    e.preventDefault();
    const targetId = leaveResId || project.resources[0]?.id;
    if (!targetId || !leaveStart || !leaveEnd || leaveEnd < leaveStart) return;
    onAddLeave(targetId, leaveStart, leaveEnd, leaveLabel.trim() || "休假");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <strong style={{ fontSize: 12 }}>每日資源負載矩陣</strong>
          <span className="pill" style={{ borderColor: "var(--error)", color: "var(--error)" }}>
            &gt;100% 過載
          </span>
          <span className="pill" style={{ borderColor: "var(--warning)", color: "var(--warning)" }}>
            個人休假衝突
          </span>
        </div>

        {!workload || project.resources.length === 0 ? (
          <div style={{ color: "var(--muted)" }}>尚無成員或負載資料。</div>
        ) : (
          <div className="scroll-thin" style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: 12,
              }}
            >
              <thead>
                <tr style={{ background: "var(--surface-2)" }}>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "6px 8px",
                      position: "sticky",
                      left: 0,
                      background: "var(--surface-2)",
                      minWidth: 68,
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    成員
                  </th>
                  {days.map((d) => (
                    <th
                      key={d}
                      className="tabular-nums"
                      style={{
                        padding: "4px 6px",
                        minWidth: 40,
                        textAlign: "center",
                        color: "var(--muted)",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      {d.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {project.resources.map((res) => (
                  <tr key={res.id}>
                    <td
                      style={{
                        padding: "6px 8px",
                        fontWeight: 500,
                        position: "sticky",
                        left: 0,
                        background: "var(--surface)",
                        borderBottom: "1px solid var(--border-subtle)",
                        borderRight: "1px solid var(--border-subtle)",
                      }}
                    >
                      {res.name}
                    </td>
                    {days.map((d) => {
                      const cell = workload.byResource[res.id]?.[d];
                      if (!cell) return <td key={d} />;
                      let bg = "transparent";
                      let color = "var(--muted)";
                      let label = cell.allocationPct
                        ? `${cell.allocationPct}%`
                        : "—";
                      if (cell.isLeaveConflict) {
                        bg = "var(--error)";
                        color = "var(--primary-fg)";
                        label = `${cell.leaveLabels[0] || "假"}!`;
                      } else if (cell.leaveLabels.length > 0) {
                        bg = "var(--holiday-bg)";
                        color = "var(--warning)";
                        label = cell.leaveLabels[0];
                      } else if (cell.isOverallocated) {
                        bg = "rgba(220, 38, 38, 0.16)";
                        color = "var(--error)";
                      } else if (cell.allocationPct > 0) {
                        bg = "var(--accent)";
                        color = "var(--fg)";
                      }
                      return (
                        <td
                          key={d}
                          className="tabular-nums"
                          style={{
                            textAlign: "center",
                            padding: "5px 4px",
                            background: bg,
                            color,
                            borderBottom: "1px solid var(--border-subtle)",
                            borderLeft: "1px solid var(--border-subtle)",
                            fontWeight:
                              cell.isOverallocated || cell.isLeaveConflict
                                ? 600
                                : 400,
                          }}
                        >
                          {label}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Personal Leave Manager */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: 12 }}>成員個人休假管理（手動單日 / 區間）</strong>
        <form
          onSubmit={handleAddLeave}
          style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}
        >
          <select
            className="select"
            value={leaveResId || project.resources[0]?.id || ""}
            onChange={(e) => setLeaveResId(e.target.value)}
          >
            {project.resources.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="input"
            placeholder="備註 (如特休/出差)"
            value={leaveLabel}
            onChange={(e) => setLeaveLabel(e.target.value)}
          />
          <input
            type="date"
            className="input"
            value={leaveStart}
            onChange={(e) => setLeaveStart(e.target.value)}
          />
          <input
            type="date"
            className="input"
            value={leaveEnd}
            onChange={(e) => setLeaveEnd(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary"
            style={{ gridColumn: "1 / -1", justifyContent: "center" }}
            disabled={project.resources.length === 0}
          >
            + 新增個人休假
          </button>
        </form>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {project.resources.flatMap((res) =>
            res.personalLeaves.map((lv) => (
              <div
                key={lv.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingTop: 6,
                  borderTop: "1px solid var(--border-subtle)",
                }}
              >
                <div>
                  <strong>{res.name}</strong>{" "}
                  <span className="kpi-pill">{lv.label}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                    {lv.start} ~ {lv.end}
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: "2px 6px" }}
                    onClick={() => onDeleteLeave(res.id, lv.id)}
                  >
                    刪除
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add Resource Member */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: 12 }}>新增團隊成員</strong>
        <form onSubmit={handleAddRes} style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1 }}
            placeholder="姓名 (如 Alice)"
            value={resName}
            onChange={(e) => setResName(e.target.value)}
          />
          <input
            type="text"
            className="input"
            style={{ flex: 1 }}
            placeholder="角色 (選填)"
            value={resRole}
            onChange={(e) => setResRole(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            新增
          </button>
        </form>
      </div>
    </div>
  );
}
