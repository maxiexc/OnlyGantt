import { useState, type ChangeEvent } from "react";
import {
  mergeIcsIntoCalendar,
  type GanttProject,
  type ParsedIcsEvent,
} from "@onlygantt/core";
import { fetchIcsUrlApi, parseIcsApi } from "../api/client.js";

interface CalendarModalProps {
  open: boolean;
  project: GanttProject;
  onClose: () => void;
  onUpdateProject: (updater: (prev: GanttProject) => GanttProject) => void;
}

export function CalendarModal({
  open,
  project,
  onClose,
  onUpdateProject,
}: CalendarModalProps) {
  const [icsUrl, setIcsUrl] = useState("");
  const [icsMode, setIcsMode] = useState<"holiday_calendar" | "personal_calendar">(
    "holiday_calendar"
  );
  const [targetResourceId, setTargetResourceId] = useState(
    project.resources[0]?.id || ""
  );
  const [previewEvents, setPreviewEvents] = useState<ParsedIcsEvent[]>([]);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [manualDate, setManualDate] = useState(project.project.startDate);
  const [manualName, setManualName] = useState("國定假日");
  const [manualKind, setManualKind] = useState<"holiday" | "workingWeekend">(
    "holiday"
  );

  if (!open) return null;

  const loadParsedEvents = (events: ParsedIcsEvent[]) => {
    setPreviewEvents(events);
    const autoPicked = new Set(
      events
        .filter((e) => e.classification !== "other")
        .map((e) => `${e.uid}:${e.start}`)
    );
    setSelectedUids(autoPicked);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorMsg("");
    setLoading(true);
    try {
      const icsText = await file.text();
      const events = await parseIcsApi({ icsText, mode: icsMode });
      loadParsedEvents(events);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "解析 .ics 失敗");
    } finally {
      setLoading(false);
    }
  };

  const handleFetchUrl = async () => {
    if (!icsUrl.trim()) return;
    setErrorMsg("");
    setLoading(true);
    try {
      const events = await fetchIcsUrlApi({ url: icsUrl.trim(), mode: icsMode });
      loadParsedEvents(events);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "讀取 URL .ics 失敗");
    } finally {
      setLoading(false);
    }
  };

  const handleApplyPreview = () => {
    const chosen = previewEvents.filter((e) =>
      selectedUids.has(`${e.uid}:${e.start}`)
    );
    if (chosen.length === 0) return;

    if (icsMode === "holiday_calendar") {
      onUpdateProject((prev) => ({
        ...prev,
        calendar: mergeIcsIntoCalendar(
          prev.calendar,
          chosen.map((c) => ({
            ...c,
            classification:
              c.classification === "working_weekend"
                ? "working_weekend"
                : "holiday",
          })),
          `ics-${Date.now().toString().slice(-5)}`
        ),
      }));
    } else {
      const resId = targetResourceId || project.resources[0]?.id;
      if (!resId) {
        setErrorMsg("請先建立至少一位團隊成員再匯入個人休假。");
        return;
      }
      onUpdateProject((prev) => ({
        ...prev,
        resources: prev.resources.map((r) =>
          r.id === resId
            ? {
                ...r,
                personalLeaves: [
                  ...r.personalLeaves,
                  ...chosen.map((ev, idx) => ({
                    id: `lv-ics-${Date.now().toString().slice(-5)}-${idx}`,
                    start: ev.start,
                    end: ev.end,
                    label: ev.summary,
                    source: "ics" as const,
                  })),
                ],
              }
            : r
        ),
      }));
    }
    setPreviewEvents([]);
    setSelectedUids(new Set());
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ maxWidth: 680, maxHeight: "90vh", overflowY: "auto" }}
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
          <strong style={{ fontSize: 14 }}>行事曆 (.ics) 與假日／補班日設定</strong>
          <button type="button" className="btn" onClick={onClose}>
            關閉
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Import .ics */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>匯入標準 .ics 行事曆（自動辨識假日與補班日）</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <select
                className="select"
                value={icsMode}
                onChange={(e) =>
                  setIcsMode(
                    e.target.value as "holiday_calendar" | "personal_calendar"
                  )
                }
              >
                <option value="holiday_calendar">專案國定假日 / 補班日</option>
                <option value="personal_calendar">成員個人請假行事曆</option>
              </select>

              {icsMode === "personal_calendar" && (
                <select
                  className="select"
                  value={targetResourceId || project.resources[0]?.id || ""}
                  onChange={(e) => setTargetResourceId(e.target.value)}
                >
                  {project.resources.map((r) => (
                    <option key={r.id} value={r.id}>
                      套用到：{r.name}
                    </option>
                  ))}
                </select>
              )}

              <label className="btn btn-primary">
                上傳本機 .ics 檔
                <input
                  type="file"
                  accept=".ics"
                  style={{ display: "none" }}
                  onChange={handleFileUpload}
                />
              </label>
            </div>

            <div style={{ display: "flex", gap: 6 }}>
              <input
                type="url"
                className="input"
                style={{ flex: 1 }}
                placeholder="或輸入遠端 .ics 訂閱網址 (https://...)"
                value={icsUrl}
                onChange={(e) => setIcsUrl(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={loading || !icsUrl.trim()}
                onClick={handleFetchUrl}
              >
                {loading ? "讀取中..." : "讀取 URL"}
              </button>
            </div>

            {errorMsg && (
              <div style={{ color: "var(--error)", fontSize: 12 }}>{errorMsg}</div>
            )}

            {previewEvents.length > 0 && (
              <div
                style={{
                  borderTop: "1px solid var(--border-subtle)",
                  paddingTop: 8,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>預覽偵測結果（共 {previewEvents.length} 筆）</strong>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleApplyPreview}
                  >
                    確認匯入勾選項目 ({selectedUids.size})
                  </button>
                </div>
                <div style={{ maxHeight: 160, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                  {previewEvents.map((ev) => {
                    const key = `${ev.uid}:${ev.start}`;
                    return (
                      <label
                        key={key}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          padding: "4px 6px",
                          background: "var(--surface-2)",
                          borderRadius: 4,
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input
                            type="checkbox"
                            checked={selectedUids.has(key)}
                            onChange={(e) => {
                              const next = new Set(selectedUids);
                              if (e.target.checked) next.add(key);
                              else next.delete(key);
                              setSelectedUids(next);
                            }}
                          />
                          <span>{ev.summary}</span>
                        </span>
                        <span className="tabular-nums" style={{ color: ev.classification === "working_weekend" ? "var(--success)" : "var(--warning)" }}>
                          {ev.start}
                          {ev.end !== ev.start ? ` ~ ${ev.end}` : ""} •{" "}
                          {ev.classification === "working_weekend"
                            ? "補班日"
                            : ev.classification === "holiday"
                              ? "假日"
                              : ev.classification === "leave"
                                ? "請假"
                                : "一般事件"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Manual Holiday / Makeup Workday */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>手動覆寫假日／補班日</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <input
                type="date"
                className="input"
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
              />
              <select
                className="select"
                value={manualKind}
                onChange={(e) =>
                  setManualKind(e.target.value as "holiday" | "workingWeekend")
                }
              >
                <option value="holiday">設為休假日</option>
                <option value="workingWeekend">設為補班工作日</option>
              </select>
              <input
                type="text"
                className="input"
                style={{ flex: 1 }}
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!manualDate) return;
                  onUpdateProject((prev) => {
                    const cal = { ...prev.calendar };
                    const entry = {
                      date: manualDate,
                      name: manualName.trim() || "手動設定",
                      source: "manual" as const,
                    };
                    if (manualKind === "holiday") {
                      cal.workingWeekends = cal.workingWeekends.filter(
                        (w) => w.date !== manualDate
                      );
                      cal.holidays = [
                        ...cal.holidays.filter((h) => h.date !== manualDate),
                        entry,
                      ].sort((a, b) => a.date.localeCompare(b.date));
                    } else {
                      cal.holidays = cal.holidays.filter(
                        (h) => h.date !== manualDate
                      );
                      cal.workingWeekends = [
                        ...cal.workingWeekends.filter(
                          (w) => w.date !== manualDate
                        ),
                        entry,
                      ].sort((a, b) => a.date.localeCompare(b.date));
                    }
                    return { ...prev, calendar: cal };
                  });
                }}
              >
                新增
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div>
                <div style={{ color: "var(--muted)", marginBottom: 4 }}>
                  專案休假日 ({project.calendar.holidays.length})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {project.calendar.holidays.map((h) => (
                    <div
                      key={h.date}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                    >
                      <span className="tabular-nums">
                        {h.date} • {h.name}
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: "1px 6px" }}
                        onClick={() =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            calendar: {
                              ...prev.calendar,
                              holidays: prev.calendar.holidays.filter(
                                (x) => x.date !== h.date
                              ),
                            },
                          }))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ color: "var(--muted)", marginBottom: 4 }}>
                  補班工作日 ({project.calendar.workingWeekends.length})
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {project.calendar.workingWeekends.map((w) => (
                    <div
                      key={w.date}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                    >
                      <span className="tabular-nums" style={{ color: "var(--success)" }}>
                        {w.date} • {w.name}
                      </span>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: "1px 6px" }}
                        onClick={() =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            calendar: {
                              ...prev.calendar,
                              workingWeekends: prev.calendar.workingWeekends.filter(
                                (x) => x.date !== w.date
                              ),
                            },
                          }))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
