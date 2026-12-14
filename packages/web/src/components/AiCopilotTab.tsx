import { useEffect, useState, type FormEvent } from "react";
import type { GanttProject, ScheduleResult, WorkloadReport } from "@onlygantt/core";
import { Settings, Sparkles } from "lucide-react";
import {
  getAiConfig,
  sendAiChat,
  type AiDiffProposal,
  type AiProvider,
  type AiPublicConfig,
} from "../api/client.js";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
}

interface AiCopilotTabProps {
  activeFileName: string;
  project: GanttProject;
  schedule: ScheduleResult;
  workload: WorkloadReport | null;
  pendingProposal: AiDiffProposal | null;
  showDiffGhost: boolean;
  onToggleDiffGhost: (val: boolean) => void;
  onProposalGenerated: (proposal: AiDiffProposal | null) => void;
  onApplyProposal: (proposal: AiDiffProposal) => void;
  onDismissProposal: () => void;
  onOpenAiSettings: () => void;
}

export function AiCopilotTab(props: AiCopilotTabProps) {
  const {
    activeFileName,
    project,
    schedule,
    workload,
    pendingProposal,
    showDiffGhost,
  } = props;

  const [provider, setProvider] = useState<AiProvider>("local");
  const [aiCfg, setAiCfg] = useState<AiPublicConfig | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    getAiConfig()
      .then((cfg) => {
        setAiCfg(cfg);
        setProvider(cfg.defaultProvider);
      })
      .catch(() => undefined);
  }, []);

  const criticalCount = project.tasks.filter(
    (t) => t.type !== "summary" && schedule.computedTasks[t.id]?.isCritical
  ).length;

  const askAi = async (promptText: string) => {
    const q = promptText.trim();
    if (!q || sending) return;
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setInput("");
    setSending(true);
    try {
      const res = await sendAiChat(activeFileName, { prompt: q, provider });
      setMessages((prev) => [...prev, { role: "assistant", text: res.reply }]);
      if (res.proposal) {
        props.onProposalGenerated(res.proposal);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: `⚠️ ${err instanceof Error ? err.message : "AI 呼叫失敗"}`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askAi(input);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        height: "100%",
      }}
    >
      {/* Provider & Settings Header */}
      <div
        className="card"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <select
            className="select"
            style={{ flex: 1 }}
            value={provider}
            onChange={(e) => setProvider(e.target.value as AiProvider)}
          >
            <option value="local">本機智慧試算（免 API Key）</option>
            <option value="gemini">
              Google Gemini {aiCfg?.gemini.hasKey ? "✓" : "(未設 Key)"}
            </option>
            <option value="openai">
              OpenAI / Compatible {aiCfg?.openai.hasKey ? "✓" : "(未設 Key)"}
            </option>
          </select>
          <button
            type="button"
            className="btn"
            onClick={props.onOpenAiSettings}
            title="設定 OpenAI / Gemini API Key"
          >
            <Settings size={13} />
            設定
          </button>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 6,
            color: "var(--muted)",
            fontSize: 12,
          }}
        >
          <span>
            關鍵任務 <strong style={{ color: "var(--error)" }}>{criticalCount}</strong>
          </span>
          <span>•</span>
          <span>
            衝突{" "}
            <strong
              style={{
                color:
                  workload && workload.conflicts.length > 0
                    ? "var(--error)"
                    : "var(--success)",
              }}
            >
              {workload?.conflicts.length ?? 0}
            </strong>
          </span>
          <span>•</span>
          <span style={{ color: "var(--success)" }}>外部修改熱重載就緒</span>
        </div>
      </div>

      {/* Chat Messages + Diff Preview */}
      <div
        className="scroll-thin"
        style={{
          flex: 1,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          minHeight: 120,
        }}
      >
        {messages.length === 0 && (
          <div className="card" style={{ color: "var(--muted)", lineHeight: 1.55 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--fg)", fontWeight: 600, marginBottom: 4 }}>
              <Sparkles size={14} style={{ color: "var(--primary)" }} />
              AI 排程協作助手
            </div>
            你可以詢問關鍵路徑風險、過載診斷，或直接請 AI 試算調整排程（所有修改會先顯示 Diff 預覽與左側虛線殘影，確認才會寫入檔案）。
          </div>
        )}

        {messages.map((m, idx) => (
          <div
            key={idx}
            style={{
              alignSelf: m.role === "user" ? "flex-end" : "stretch",
              maxWidth: m.role === "user" ? "90%" : "100%",
              padding: "8px 10px",
              borderRadius: 8,
              background:
                m.role === "user" ? "var(--primary)" : "var(--surface)",
              color: m.role === "user" ? "var(--primary-fg)" : "var(--fg)",
              border:
                m.role === "user"
                  ? "none"
                  : "1px solid var(--border-subtle)",
              whiteSpace: "pre-wrap",
              lineHeight: 1.5,
            }}
          >
            {m.text}
          </div>
        ))}

        {/* Interactive Diff Preview Card */}
        {pendingProposal && (
          <div
            className="card"
            style={{
              borderColor: "var(--primary)",
              background: "var(--surface-2)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>變更預覽 (Diff Preview)</strong>
              <span
                className="pill"
                style={{
                  borderColor: pendingProposal.impact.validationOk
                    ? "var(--success)"
                    : "var(--error)",
                  color: pendingProposal.impact.validationOk
                    ? "var(--success)"
                    : "var(--error)",
                }}
              >
                {pendingProposal.impact.validationOk ? "驗證通過" : "驗證異常"}
              </span>
            </div>

            <div style={{ color: "var(--fg)" }}>{pendingProposal.summary}</div>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                color: "var(--muted)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={showDiffGhost}
                onChange={(e) => props.onToggleDiffGhost(e.target.checked)}
              />
              左側甘特圖同步顯示虛線殘影
            </label>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                fontFamily: "monospace",
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: 6,
              }}
            >
              {pendingProposal.changes.length === 0 ? (
                <span style={{ color: "var(--muted)" }}>日期無變動（僅屬性更新）</span>
              ) : (
                pendingProposal.changes.map((c) => (
                  <div
                    key={c.taskId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.title}
                    </span>
                    <span className="tabular-nums" style={{ flexShrink: 0 }}>
                      {c.beforeStart?.slice(5)}~{c.beforeEnd?.slice(5)} →{" "}
                      <strong style={{ color: "var(--primary)" }}>
                        {c.afterStart?.slice(5)}~{c.afterEnd?.slice(5)}
                      </strong>
                    </span>
                  </div>
                ))
              )}
            </div>

            <div style={{ color: "var(--muted)", fontSize: 12 }}>
              結束日：{pendingProposal.impact.beforeProjectEnd} →{" "}
              <strong>{pendingProposal.impact.afterProjectEnd}</strong> • 衝突：
              {pendingProposal.impact.beforeConflicts} →{" "}
              <strong>{pendingProposal.impact.afterConflicts}</strong>
            </div>

            {!pendingProposal.impact.validationOk && (
              <div style={{ color: "var(--error)" }}>
                {pendingProposal.impact.errors.join("; ")}
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, justifyContent: "center" }}
                disabled={!pendingProposal.impact.validationOk}
                onClick={() => props.onApplyProposal(pendingProposal)}
              >
                套用變更
              </button>
              <button
                type="button"
                className="btn"
                onClick={props.onDismissProposal}
              >
                放棄
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Prompts + Input */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          flexShrink: 0,
          borderTop: "1px solid var(--border-subtle)",
          paddingTop: 8,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {[
            "分析關鍵路徑風險",
            "找出過載與休假衝突",
            "自動避開成員休假並重算排程",
          ].map((qp) => (
            <button
              key={qp}
              type="button"
              className="pill"
              disabled={sending}
              onClick={() => void askAi(qp)}
            >
              {qp}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", gap: 6 }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1 }}
            placeholder="輸入排程問題或調整指令..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || !input.trim()}
          >
            {sending ? "思考中..." : "送出"}
          </button>
        </form>
      </div>
    </div>
  );
}
