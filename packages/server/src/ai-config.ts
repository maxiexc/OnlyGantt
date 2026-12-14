import fs from "node:fs/promises";
import path from "node:path";

export type AiProvider = "local" | "openai" | "gemini";

export interface AiStoredConfig {
  defaultProvider: AiProvider;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  openaiModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}

export interface AiPublicConfig {
  defaultProvider: AiProvider;
  openai: {
    hasKey: boolean;
    maskedKey: string;
    baseUrl: string;
    model: string;
  };
  gemini: {
    hasKey: boolean;
    maskedKey: string;
    model: string;
  };
}

function maskSecret(val?: string): string {
  if (!val || val.trim().length === 0) return "";
  const s = val.trim();
  if (s.length <= 8) return "***";
  return `${s.slice(0, 4)}***${s.slice(-4)}`;
}

export class AiConfigStore {
  private readonly filePath: string;

  constructor(workspaceDir: string) {
    this.filePath = path.join(workspaceDir, ".onlygantt-ai.json");
  }

  private envDefaults(): AiStoredConfig {
    return {
      defaultProvider: process.env.GEMINI_API_KEY
        ? "gemini"
        : process.env.OPENAI_API_KEY
          ? "openai"
          : "local",
      openaiApiKey: process.env.OPENAI_API_KEY || "",
      openaiBaseUrl: process.env.OPENAI_BASE_URL || "",
      openaiModel: process.env.OPENAI_MODEL || "gpt-4.1",
      geminiApiKey: process.env.GEMINI_API_KEY || "",
      geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-pro",
    };
  }

  async readRaw(): Promise<AiStoredConfig> {
    const defaults = this.envDefaults();
    try {
      const txt = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(txt) as Partial<AiStoredConfig>;
      return {
        defaultProvider: parsed.defaultProvider ?? defaults.defaultProvider,
        openaiApiKey: parsed.openaiApiKey ?? defaults.openaiApiKey,
        openaiBaseUrl: parsed.openaiBaseUrl ?? defaults.openaiBaseUrl,
        openaiModel: parsed.openaiModel || defaults.openaiModel,
        geminiApiKey: parsed.geminiApiKey ?? defaults.geminiApiKey,
        geminiModel: parsed.geminiModel || defaults.geminiModel,
      };
    } catch {
      return defaults;
    }
  }

  async getPublicConfig(): Promise<AiPublicConfig> {
    const raw = await this.readRaw();
    return {
      defaultProvider: raw.defaultProvider,
      openai: {
        hasKey: Boolean(raw.openaiApiKey && raw.openaiApiKey.trim().length > 0),
        maskedKey: maskSecret(raw.openaiApiKey),
        baseUrl: raw.openaiBaseUrl || "",
        model: raw.openaiModel || "gpt-4.1",
      },
      gemini: {
        hasKey: Boolean(raw.geminiApiKey && raw.geminiApiKey.trim().length > 0),
        maskedKey: maskSecret(raw.geminiApiKey),
        model: raw.geminiModel || "gemini-2.5-pro",
      },
    };
  }

  async updateConfig(patch: Partial<AiStoredConfig>): Promise<AiPublicConfig> {
    const current = await this.readRaw();
    const next: AiStoredConfig = {
      defaultProvider: patch.defaultProvider ?? current.defaultProvider,
      openaiApiKey:
        patch.openaiApiKey !== undefined
          ? patch.openaiApiKey.trim()
          : current.openaiApiKey,
      openaiBaseUrl:
        patch.openaiBaseUrl !== undefined
          ? patch.openaiBaseUrl.trim()
          : current.openaiBaseUrl,
      openaiModel:
        patch.openaiModel !== undefined && patch.openaiModel.trim()
          ? patch.openaiModel.trim()
          : current.openaiModel,
      geminiApiKey:
        patch.geminiApiKey !== undefined
          ? patch.geminiApiKey.trim()
          : current.geminiApiKey,
      geminiModel:
        patch.geminiModel !== undefined && patch.geminiModel.trim()
          ? patch.geminiModel.trim()
          : current.geminiModel,
    };

    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(
      this.filePath,
      JSON.stringify(next, null, 2) + "\n",
      { encoding: "utf8", mode: 0o600 }
    );
    return this.getPublicConfig();
  }
}
