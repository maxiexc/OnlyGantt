import { useState } from "react";
import type { GanttProject, ScheduleResult } from "@onlygantt/core";
import { exportPdfApi } from "../api/client.js";

interface PdfPreviewModalProps {
  open: boolean;
  activeFileName: string;
  project: GanttProject;
  schedule: ScheduleResult;
  zoom: "day" | "week" | "month";
  highlightCp: boolean;
  onlyCp: boolean;
  showBaseline: boolean;
  embedLabels: boolean;
  assigneeFilter: string;
  statusFilter: string;
  search: string;
  onClose: () => void;
}

export function PdfPreviewModal(props: PdfPreviewModalProps) {
  const { open, activeFileName, project, schedule } = props;
  const [showHeader, setShowHeader] = useState(true);
  const [showCp, setShowCp] = useState(props.highlightCp);
  const [showBase, setShowBase] = useState(props.showBaseline);
  const [showEmbed, setShowEmbed] = useState(props.embedLabels);
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState("");

  if (!open) return null;

  const handleDownload = async () => {
    setErr("");
    setExporting(true);
    try {
      const blob = await exportPdfApi(activeFileName, {
        zoom: props.zoom,
        showHeader,
        highlightCriticalPath: showCp,
        onlyCriticalPath: props.onlyCp,
        showBaseline: showBase,
        embedBarLabels: showEmbed,
        assigneeFilter: props.assigneeFilter,
        statusFilter: props.statusFilter,
        search: props.search,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeFileName.replace(/\.gantt\.json$/, "")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      props.onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "PDF 匯出失敗");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={props.onClose}>
      <div
        className="modal-box"
        style={{ maxWidth: 560 }}
        onClick={(e) => e.stopPropagation()}
      >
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
          <strong style={{ fontSize: 14 }}>
            單頁大畫布向量 PDF 匯出（Headless Chromium）
          </strong>
          <button type="button" className="btn" onClick={props.onClose}>
            關閉
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            className="card"
            style={{ display: "flex", flexWrap: "wrap", gap: 12 }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={showHeader}
                onChange={(e) => setShowHeader(e.target.checked)}
              />
              顯示專案摘要標頭與圖例
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={showCp}
                onChange={(e) => setShowCp(e.target.checked)}
              />
              高亮關鍵路徑
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={showBase}
                onChange={(e) => setShowBase(e.target.checked)}
              />
              包含基準線對照
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={showEmbed}
                onChange={(e) => setShowEmbed(e.target.checked)}
              />
              條內顯示名稱（換行）
            </label>
          </div>

          <div className="card" style={{ background: "var(--surface-2)" }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              {project.project.name}
            </div>
            <div style={{ color: "var(--muted)" }}>
              專案期間：{schedule.projectStart} ~ {schedule.projectEnd}（
              {schedule.projectDurationWorkdays} 天） • 目前縮放：
              {props.zoom.toUpperCase()} • 高對比淺色列印主題 • Noto Sans TC 向量字型
            </div>
          </div>

          {err && (
            <div style={{ color: "var(--error)", fontSize: 12 }}>{err}</div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={props.onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={exporting}
              onClick={handleDownload}
            >
              {exporting ? "Chromium 渲染中..." : "產生並下載向量 PDF"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
