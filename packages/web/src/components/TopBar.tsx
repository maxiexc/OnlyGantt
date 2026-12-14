import { useRef, useState, type ChangeEvent } from "react";
import type { GanttProject } from "@onlygantt/core";
import {
  Calendar,
  Copy,
  FileDown,
  FileText,
  Layers,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Sun,
  Undo2,
} from "lucide-react";
import type { ProjectListItem } from "../api/client.js";
import type { SyncStatus } from "../hooks/useProjectWorkspace.js";
import { MESSAGES, type AppLanguage } from "../i18n/messages.js";

interface TopBarProps {
  projects: ProjectListItem[];
  activeFileName: string;
  project: GanttProject | null;
  syncStatus: SyncStatus;
  durationWorkdays: number;
  criticalCount: number;
  conflictCount: number;
  canUndo: boolean;
  canRedo: boolean;
  language: AppLanguage;
  theme: "light" | "dark";
  rightPaneOpen: boolean;
  onSelectProject: (fileName: string) => void;
  onOpenNewModal: () => void;
  onDuplicate: () => void;
  onImportJson: (fileName: string, parsed: GanttProject) => void;
  onDownloadJson: () => void;
  onImportCsv: (csvText: string) => void;
  onExportCsv: () => void;
  onExportIcs: (milestonesOnly: boolean) => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  onOpenCalendar: () => void;
  onOpenBaselines: () => void;
  onOpenPdf: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onToggleRightPane: () => void;
  onClickConflicts: () => void;
}

export function TopBar(props: TopBarProps) {
  const {
    projects,
    activeFileName,
    project,
    syncStatus,
    durationWorkdays,
    criticalCount,
    conflictCount,
    canUndo,
    canRedo,
    language,
    theme,
    rightPaneOpen,
  } = props;
  const t = MESSAGES[language];
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [ioMenuOpen, setIoMenuOpen] = useState(false);

  const syncLabel =
    syncStatus === "saving"
      ? t.saving
      : syncStatus === "hot_reloaded"
        ? t.hotReloaded
        : syncStatus === "error"
          ? "Error"
          : t.fileSynced;

  const syncColor =
    syncStatus === "error"
      ? "var(--error)"
      : syncStatus === "saving"
        ? "var(--warning)"
        : "var(--success)";

  const handleJsonImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as GanttProject;
      props.onImportJson(file.name, parsed);
    } catch {
      alert("匯入的檔案不是有效的 JSON 格式。");
    }
  };

  const handleCsvImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    props.onImportCsv(text);
  };

  return (
    <header className="topbar">
      <div className="topbar-group">
        <div className="brand">
          <span className="brand-badge">OG</span>
          <span>only_gantt</span>
        </div>

        <select
          className="select"
          aria-label="Workspace Project"
          value={activeFileName}
          onChange={(e) => props.onSelectProject(e.target.value)}
        >
          {projects.map((p) => (
            <option key={p.fileName} value={p.fileName}>
              {p.name} ({p.fileName})
            </option>
          ))}
        </select>

        <button type="button" className="btn" onClick={props.onOpenNewModal}>
          <Plus size={14} />
          {t.newProject}
        </button>

        <button
          type="button"
          className="btn"
          disabled={!project}
          onClick={props.onDuplicate}
        >
          <Copy size={14} />
          {t.duplicateProject}
        </button>

        {/* Import / Export Menu */}
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="btn"
            onClick={() => setIoMenuOpen((v) => !v)}
          >
            <FileDown size={14} />
            匯入 / 匯出
          </button>
          {ioMenuOpen && (
            <div
              className="card"
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: 4,
                zIndex: 50,
                width: 185,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                boxShadow: "0 10px 26px rgba(0,0,0,0.22)",
              }}
              onClick={() => setIoMenuOpen(false)}
            >
              <button type="button" className="btn" onClick={() => jsonInputRef.current?.click()}>
                匯入 .gantt.json
              </button>
              <button type="button" className="btn" disabled={!project} onClick={props.onDownloadJson}>
                下載 .gantt.json
              </button>
              <button type="button" className="btn" disabled={!project} onClick={() => csvInputRef.current?.click()}>
                匯入 CSV 任務清單
              </button>
              <button type="button" className="btn" disabled={!project} onClick={props.onExportCsv}>
                匯出 CSV (Excel)
              </button>
              <button type="button" className="btn" disabled={!project} onClick={() => props.onExportIcs(true)}>
                匯出 .ics (僅里程碑)
              </button>
              <button type="button" className="btn" disabled={!project} onClick={() => props.onExportIcs(false)}>
                匯出 .ics (全部任務)
              </button>
              <button type="button" className="btn" disabled={!project} onClick={props.onExportPng}>
                匯出 PNG 圖片
              </button>
              <button type="button" className="btn" disabled={!project} onClick={props.onExportSvg}>
                匯出 SVG 向量圖
              </button>
            </div>
          )}
        </div>

        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,.gantt.json"
          style={{ display: "none" }}
          onChange={handleJsonImport}
        />
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv"
          style={{ display: "none" }}
          onChange={handleCsvImport}
        />

        <span
          className="kpi-pill"
          style={{ color: syncColor, borderColor: "var(--border-subtle)" }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: syncColor,
              display: "inline-block",
            }}
          />
          {syncLabel}
        </span>
      </div>

      <div className="topbar-group">
        <div className="kpi-pill">
          <span style={{ color: "var(--muted)" }}>{t.totalDuration}</span>
          <strong className="tabular-nums">{durationWorkdays}d</strong>
        </div>

        <div className="kpi-pill">
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: "var(--error)",
              display: "inline-block",
            }}
          />
          <span style={{ color: "var(--muted)" }}>{t.criticalTasks}</span>
          <strong className="tabular-nums" style={{ color: "var(--error)" }}>
            {criticalCount}
          </strong>
        </div>

        <button
          type="button"
          className="kpi-pill"
          style={{
            cursor: "pointer",
            color: conflictCount > 0 ? "var(--error)" : "var(--fg)",
            borderColor:
              conflictCount > 0 ? "var(--error)" : "var(--border-subtle)",
          }}
          onClick={props.onClickConflicts}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: conflictCount > 0 ? "var(--error)" : "var(--success)",
              display: "inline-block",
            }}
          />
          {t.conflicts} {conflictCount}
        </button>
      </div>

      <div className="topbar-group">
        <button
          type="button"
          className="btn"
          disabled={!canUndo}
          onClick={props.onUndo}
          title="Ctrl+Z"
        >
          <Undo2 size={14} />
          {t.undo}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!canRedo}
          onClick={props.onRedo}
          title="Ctrl+Y"
        >
          <Redo2 size={14} />
          {t.redo}
        </button>

        <button
          type="button"
          className="btn"
          disabled={!project}
          onClick={props.onOpenCalendar}
        >
          <Calendar size={14} />
          行事曆 (.ics)
        </button>
        <button
          type="button"
          className="btn"
          disabled={!project}
          onClick={props.onOpenBaselines}
        >
          <Layers size={14} />
          基準線
        </button>
        <button
          type="button"
          className="btn"
          disabled={!project}
          onClick={props.onOpenPdf}
        >
          <FileText size={14} />
          PDF 匯出
        </button>

        <button type="button" className="btn" onClick={props.onToggleTheme}>
          {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          {theme === "dark" ? "Light" : "Dark"}
        </button>
        <button type="button" className="btn" onClick={props.onToggleLanguage}>
          {language === "zh-TW" ? "繁中 / EN" : "EN / 繁中"}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={props.onToggleRightPane}
        >
          {rightPaneOpen ? (
            <PanelRightClose size={14} />
          ) : (
            <PanelRightOpen size={14} />
          )}
          {rightPaneOpen ? t.hidePanel : t.showPanel}
        </button>
      </div>
    </header>
  );
}
