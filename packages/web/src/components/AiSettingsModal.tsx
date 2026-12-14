import { useEffect, useState, type FormEvent } from "react";
import {
  getAiConfig,
  updateAiConfig,
  type AiProvider,
  type AiPublicConfig,
} from "../api/client.js";

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (cfg: AiPublicConfig) => void;
}

export function AiSettingsModal({
  open,
  onClose,
  onSaved,
}: AiSettingsModalProps) {
  const [provider, setProvider] = useState<AiProvider>("local");
  const [openaiKey, setOpenaiKey] = useState("");
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState("");
  const [openaiModel, setOpenaiModel] = useState("gpt-4.1");
  const [geminiKey, setGeminiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-pro");
  const [publicCfg, setPublicCfg] = useState<AiPublicConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    getAiConfig()
      .then((cfg) => {
        setPublicCfg(cfg);
        setProvider(cfg.defaultProvider);
        setOpenaiBaseUrl(cfg.openai.baseUrl);
        setOpenaiModel(cfg.openai.model);
        setGeminiModel(cfg.gemini.model);
        setOpenaiKey("");
        setGeminiKey("");
      })
      .catch(() => undefined);
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateAiConfig({
        defaultProvider: provider,
        ...(openaiKey.trim() ? { openaiApiKey: openaiKey.trim() } : {}),
        openaiBaseUrl,
        openaiModel,
        ...(geminiKey.trim() ? { geminiApiKey: geminiKey.trim() } : {}),
        geminiModel,
      });
      onSaved(updated);
      onClose();
    } finally {
      setSaving(false);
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
          <strong style={{ fontSize: 14 }}>AI 模型與金鑰設定（保存於後端）</strong>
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
              預設 AI 提供者
            </label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={provider}
              onChange={(e) => setProvider(e.target.value as AiProvider)}
            >
              <option value="local">本機智慧試算（免 API Key）</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI / OpenAI-Compatible</option>
            </select>
          </div>

          <div className="card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <strong>Google Gemini</strong>
            <div style={{ color: "var(--muted)", fontSize: 12 }}>
              目前狀態：
              {publicCfg?.gemini.hasKey
                ? `已設定 (${publicCfg.gemini.maskedKey})`
                : "未設定"}
            </div>
            <input
              type="password"
              className="input"
              placeholder="輸入新 Gemini API Key（留白保留原值）"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
            <input
              type="text"
              className="input"
              placeholder="Model (如 gemini-2.5-pro)"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
            />
          </div>

          <div className="card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <strong>OpenAI / OpenAI-Compatible</strong>
            <div style={{ color: "var(--muted)", fontSize: 12 }}>
              目前狀態：
              {publicCfg?.openai.hasKey
                ? `已設定 (${publicCfg.openai.maskedKey})`
                : "未設定"}
            </div>
            <input
              type="password"
              className="input"
              placeholder="輸入新 OpenAI API Key（留白保留原值）"
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
            />
            <input
              type="text"
              className="input"
              placeholder="自訂 Base URL（選填，例如 Ollama http://127.0.0.1:11434/v1）"
              value={openaiBaseUrl}
              onChange={(e) => setOpenaiBaseUrl(e.target.value)}
            />
            <input
              type="text"
              className="input"
              placeholder="Model (如 gpt-4.1)"
              value={openaiModel}
              onChange={(e) => setOpenaiModel(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "儲存中..." : "儲存設定"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
