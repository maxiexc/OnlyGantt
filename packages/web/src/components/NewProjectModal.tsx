import { useState, type FormEvent } from "react";

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: {
    fileName: string;
    name: string;
    startDate: string;
  }) => Promise<void>;
}

export function NewProjectModal({
  open,
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const [name, setName] = useState("");
  const [fileName, setFileName] = useState("");
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [err, setErr] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const safeFile =
      fileName.trim() || `project-${Date.now().toString().slice(-6)}`;
    setErr("");
    setSubmitting(true);
    try {
      await onCreate({
        fileName: safeFile,
        name: name.trim() || safeFile,
        startDate,
      });
      setName("");
      setFileName("");
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "建立專案失敗");
    } finally {
      setSubmitting(false);
    }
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
          <strong style={{ fontSize: 14 }}>新建專案 (.gantt.json)</strong>
          <button type="button" className="btn" onClick={onClose}>
            關閉
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              專案顯示名稱
            </label>
            <input
              type="text"
              className="input"
              style={{ width: "100%" }}
              placeholder="例如：2027 Q1 產品改版"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              檔案名稱（限英數、點、底線、連字號）
            </label>
            <input
              type="text"
              className="input"
              style={{ width: "100%" }}
              placeholder="例如：q1-roadmap.gantt.json"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: "block", color: "var(--muted)", marginBottom: 4 }}>
              專案起始日
            </label>
            <input
              type="date"
              className="input"
              style={{ width: "100%" }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
          </div>

          {err && (
            <div style={{ color: "var(--error)", fontSize: 12 }}>{err}</div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? "建立中..." : "建立專案"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
