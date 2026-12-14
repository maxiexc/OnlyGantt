import type {
  GanttProject,
  IsoDate,
  ParsedIcsEvent,
  ScheduleResult,
  ValidationResult,
  WorkloadReport,
} from "@onlygantt/core";

export interface ProjectListItem {
  fileName: string;
  id: string;
  name: string;
  updatedAt?: string;
  taskCount: number;
  valid: boolean;
}

export interface ProjectBundle {
  fileName: string;
  project: GanttProject;
  schedule: ScheduleResult;
  workload: WorkloadReport;
  validation: ValidationResult;
}

export interface WorkspaceChangeEvent {
  event: "add" | "change" | "unlink";
  fileName: string;
  timestamp: string;
}

export type AiProvider = "local" | "openai" | "gemini";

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

export interface AiDiffItem {
  taskId: string;
  title: string;
  kind: "updated" | "added" | "deleted" | "leave_added";
  beforeStart?: IsoDate;
  beforeEnd?: IsoDate;
  afterStart?: IsoDate;
  afterEnd?: IsoDate;
  deltaDays?: number;
}

export interface AiDiffProposal {
  summary: string;
  changes: AiDiffItem[];
  proposedProject: GanttProject;
  impact: {
    beforeProjectEnd: IsoDate;
    afterProjectEnd: IsoDate;
    beforeConflicts: number;
    afterConflicts: number;
    validationOk: boolean;
    errors: string[];
  };
}

export interface AiChatResponse {
  reply: string;
  proposal: AiDiffProposal | null;
  provider: AiProvider;
  model: string;
}

export interface PdfExportPayload {
  zoom?: "day" | "week" | "month";
  showHeader?: boolean;
  highlightCriticalPath?: boolean;
  onlyCriticalPath?: boolean;
  showBaseline?: boolean;
  embedBarLabels?: boolean;
  assigneeFilter?: string;
  statusFilter?: string;
  search?: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (res.status === 204) {
    return undefined as T;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (data && typeof data.message === "string" && data.message) ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function listProjects(): Promise<ProjectListItem[]> {
  const res = await requestJson<{ projects: ProjectListItem[] }>("/api/projects");
  return res.projects;
}

export async function fetchProject(fileName: string): Promise<ProjectBundle> {
  return requestJson<ProjectBundle>(
    `/api/projects/${encodeURIComponent(fileName)}`
  );
}

export async function saveProject(
  fileName: string,
  project: GanttProject
): Promise<ProjectBundle> {
  return requestJson<ProjectBundle>(
    `/api/projects/${encodeURIComponent(fileName)}`,
    {
      method: "PUT",
      body: JSON.stringify(project),
    }
  );
}

export async function createProject(payload: {
  fileName: string;
  name?: string;
  startDate?: string;
  project?: GanttProject;
}): Promise<ProjectBundle> {
  return requestJson<ProjectBundle>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function duplicateProject(
  sourceFileName: string,
  targetFileName: string,
  newName?: string
): Promise<ProjectBundle> {
  return requestJson<ProjectBundle>(
    `/api/projects/${encodeURIComponent(sourceFileName)}/duplicate`,
    {
      method: "POST",
      body: JSON.stringify({ targetFileName, newName }),
    }
  );
}

export async function deleteProject(fileName: string): Promise<void> {
  return requestJson<void>(`/api/projects/${encodeURIComponent(fileName)}`, {
    method: "DELETE",
  });
}

export function subscribeWorkspaceEvents(
  onChange: (evt: WorkspaceChangeEvent) => void
): () => void {
  const es = new EventSource("/api/events");
  es.addEventListener("workspace_changed", (ev) => {
    try {
      const parsed = JSON.parse(
        (ev as MessageEvent<string>).data
      ) as WorkspaceChangeEvent;
      onChange(parsed);
    } catch {
      // ignore malformed event payload
    }
  });
  return () => {
    es.close();
  };
}

export async function parseIcsApi(payload: {
  icsText: string;
  mode?: "holiday_calendar" | "personal_calendar";
}): Promise<ParsedIcsEvent[]> {
  const res = await requestJson<{ events: ParsedIcsEvent[] }>(
    "/api/calendar/parse-ics",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return res.events;
}

export async function fetchIcsUrlApi(payload: {
  url: string;
  mode?: "holiday_calendar" | "personal_calendar";
}): Promise<ParsedIcsEvent[]> {
  const res = await requestJson<{ events: ParsedIcsEvent[] }>(
    "/api/calendar/fetch-ics",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return res.events;
}

export async function exportPdfApi(
  fileName: string,
  options: PdfExportPayload
): Promise<Blob> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(fileName)}/export-pdf`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || `PDF export failed (HTTP ${res.status})`);
  }
  return res.blob();
}

export async function getAiConfig(): Promise<AiPublicConfig> {
  return requestJson<AiPublicConfig>("/api/ai/config");
}

export async function updateAiConfig(patch: {
  defaultProvider?: AiProvider;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  openaiModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
}): Promise<AiPublicConfig> {
  return requestJson<AiPublicConfig>("/api/ai/config", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function sendAiChat(
  fileName: string,
  payload: { prompt: string; provider?: AiProvider; model?: string }
): Promise<AiChatResponse> {
  return requestJson<AiChatResponse>(
    `/api/projects/${encodeURIComponent(fileName)}/ai/chat`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}
