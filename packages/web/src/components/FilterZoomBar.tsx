import { useState } from "react";
import type { ResourceMember } from "@onlygantt/core";
import { Columns3, Plus, Search } from "lucide-react";
import { MESSAGES, type AppLanguage } from "../i18n/messages.js";

export interface VisibleColumns {
  assignee: boolean;
  dur: boolean;
  pct: boolean;
  float: boolean;
}

interface FilterZoomBarProps {
  language: AppLanguage;
  search: string;
  highlightCp: boolean;
  onlyCp: boolean;
  showBaseline: boolean;
  embedLabels: boolean;
  assigneeFilter: string;
  statusFilter: string;
  zoom: "day" | "week" | "month";
  resources: ResourceMember[];
  visibleCols: VisibleColumns;
  onSearchChange: (val: string) => void;
  onToggleHighlightCp: () => void;
  onToggleOnlyCp: () => void;
  onToggleBaseline: () => void;
  onToggleEmbedLabels: () => void;
  onAssigneeChange: (val: string) => void;
  onStatusChange: (val: string) => void;
  onToggleCol: (col: keyof VisibleColumns) => void;
  onZoomChange: (zoom: "day" | "week" | "month") => void;
  onJumpToday: () => void;
  onAddTask: () => void;
}

export function FilterZoomBar(props: FilterZoomBarProps) {
  const t = MESSAGES[props.language];
  const [colMenuOpen, setColMenuOpen] = useState(false);

  return (
    <div className="filter-bar">
      <div className="topbar-group">
        <div style={{ position: "relative" }}>
          <Search
            size={13}
            style={{
              position: "absolute",
              left: 8,
              top: 7,
              color: "var(--muted)",
            }}
          />
          <input
            type="text"
            className="input"
            style={{ paddingLeft: 26, width: 190 }}
            placeholder={t.searchPlaceholder}
            value={props.search}
            onChange={(e) => props.onSearchChange(e.target.value)}
          />
        </div>

        <button
          type="button"
          className={`pill ${props.highlightCp ? "active-error" : ""}`}
          onClick={props.onToggleHighlightCp}
        >
          {t.highlightCp}
        </button>

        <button
          type="button"
          className={`pill ${props.onlyCp ? "active-error" : ""}`}
          onClick={props.onToggleOnlyCp}
        >
          {t.onlyCp}
        </button>

        <button
          type="button"
          className={`pill ${props.showBaseline ? "active" : ""}`}
          onClick={props.onToggleBaseline}
        >
          {t.showBaseline}
        </button>

        <button
          type="button"
          className={`pill ${props.embedLabels ? "active" : ""}`}
          onClick={props.onToggleEmbedLabels}
        >
          {t.embedLabels}
        </button>

        <select
          className="select"
          value={props.assigneeFilter}
          onChange={(e) => props.onAssigneeChange(e.target.value)}
        >
          <option value="all">{t.assigneeAll}</option>
          {props.resources.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={props.statusFilter}
          onChange={(e) => props.onStatusChange(e.target.value)}
        >
          <option value="all">{t.statusAll}</option>
          <option value="not_started">{t.statusNotStarted}</option>
          <option value="in_progress">{t.statusInProgress}</option>
          <option value="done">{t.statusDone}</option>
          <option value="blocked">{t.statusBlocked}</option>
        </select>

        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="btn"
            onClick={() => setColMenuOpen((v) => !v)}
          >
            <Columns3 size={13} />
            {t.columns}
          </button>
          {colMenuOpen && (
            <div
              className="card"
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: 4,
                zIndex: 40,
                width: 150,
                display: "flex",
                flexDirection: "column",
                gap: 6,
                boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
              }}
            >
              {(
                [
                  ["assignee", t.colAssignee],
                  ["dur", t.colDuration],
                  ["pct", "%"],
                  ["float", t.colFloat],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={props.visibleCols[key]}
                    onChange={() => props.onToggleCol(key)}
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="topbar-group">
        <div
          style={{
            display: "inline-flex",
            border: "1px solid var(--border)",
            borderRadius: 6,
            overflow: "hidden",
          }}
        >
          {(
            [
              ["day", t.zoomDay],
              ["week", t.zoomWeek],
              ["month", t.zoomMonth],
            ] as const
          ).map(([z, label], idx) => (
            <button
              key={z}
              type="button"
              className={`btn ${props.zoom === z ? "btn-primary" : ""}`}
              style={{
                border: "none",
                borderLeft: idx > 0 ? "1px solid var(--border)" : "none",
                borderRadius: 0,
              }}
              onClick={() => props.onZoomChange(z)}
            >
              {label}
            </button>
          ))}
        </div>

        <button type="button" className="btn" onClick={props.onJumpToday}>
          {t.jumpToday}
        </button>

        <button type="button" className="btn btn-primary" onClick={props.onAddTask}>
          <Plus size={13} />
          {t.addTask}
        </button>
      </div>
    </div>
  );
}
