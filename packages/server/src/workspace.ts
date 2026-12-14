import fs from "node:fs/promises";
import path from "node:path";
import {
  computeSchedule,
  computeWorkload,
  validateProject,
  validateWithJsonSchema,
  type GanttProject,
  type ScheduleResult,
  type ValidationIssue,
  type ValidationResult,
  type WorkloadReport,
} from "@onlygantt/core";

const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+\.gantt\.json$/;
const SELF_WRITE_TTL_MS = 1200;

export class WorkspaceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly issues?: ValidationIssue[]
  ) {
    super(message);
    this.name = "WorkspaceError";
  }
}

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

export function normalizeFileName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new WorkspaceError(400, "INVALID_FILENAME", "File name cannot be empty.");
  }
  const withExt = trimmed.endsWith(".gantt.json")
    ? trimmed
    : `${trimmed.replace(/\.json$/i, "")}.gantt.json`;

  if (
    withExt.includes("/") ||
    withExt.includes("\\") ||
    withExt.includes("..") ||
    !SAFE_FILENAME_RE.test(withExt)
  ) {
    throw new WorkspaceError(
      400,
      "INVALID_FILENAME",
      `Invalid file name "${rawName}". Allowed characters: letters, numbers, '.', '_', '-' ending in .gantt.json.`
    );
  }
  return withExt;
}

export function assertSafeFileNameParam(fileName: string): string {
  if (
    !fileName ||
    fileName.includes("/") ||
    fileName.includes("\\") ||
    fileName.includes("..") ||
    !SAFE_FILENAME_RE.test(fileName)
  ) {
    throw new WorkspaceError(
      400,
      "INVALID_FILENAME",
      `Invalid project file name "${fileName}".`
    );
  }
  return fileName;
}

export class WorkspaceService {
  private schemaCache: Record<string, unknown> | null = null;
  private selfWriteTimestamps = new Map<string, number>();

  constructor(
    public readonly workspaceDir: string,
    public readonly schemaPath: string
  ) {}

  async ensureWorkspaceDir(): Promise<void> {
    await fs.mkdir(this.workspaceDir, { recursive: true });
  }

  private async getSchema(): Promise<Record<string, unknown>> {
    if (!this.schemaCache) {
      const raw = await fs.readFile(this.schemaPath, "utf8");
      this.schemaCache = JSON.parse(raw) as Record<string, unknown>;
    }
    return this.schemaCache;
  }

  private resolveProjectPath(fileName: string): string {
    const safe = assertSafeFileNameParam(fileName);
    const full = path.resolve(this.workspaceDir, safe);
    const rel = path.relative(this.workspaceDir, full);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new WorkspaceError(400, "PATH_TRAVERSAL", "Invalid project path.");
    }
    return full;
  }

  markSelfWrite(fileName: string): void {
    this.selfWriteTimestamps.set(fileName, Date.now());
  }

  wasRecentlyWrittenBySelf(fileName: string): boolean {
    const ts = this.selfWriteTimestamps.get(fileName);
    if (!ts) return false;
    if (Date.now() - ts <= SELF_WRITE_TTL_MS) {
      return true;
    }
    this.selfWriteTimestamps.delete(fileName);
    return false;
  }

  async listProjects(): Promise<ProjectListItem[]> {
    await this.ensureWorkspaceDir();
    const entries = await fs.readdir(this.workspaceDir, { withFileTypes: true });
    const files = entries
      .filter((e) => e.isFile() && SAFE_FILENAME_RE.test(e.name))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));

    const results: ProjectListItem[] = [];
    const schema = await this.getSchema();

    for (const fileName of files) {
      const fullPath = path.join(this.workspaceDir, fileName);
      try {
        const raw = await fs.readFile(fullPath, "utf8");
        const parsed = JSON.parse(raw) as GanttProject;
        const sRes = validateWithJsonSchema(parsed, schema);
        const pRes = sRes.valid ? validateProject(parsed) : sRes;
        results.push({
          fileName,
          id: parsed.project?.id || fileName,
          name: parsed.project?.name || fileName,
          updatedAt: parsed.project?.updatedAt,
          taskCount: Array.isArray(parsed.tasks) ? parsed.tasks.length : 0,
          valid: sRes.valid && pRes.valid,
        });
      } catch {
        results.push({
          fileName,
          id: fileName,
          name: fileName,
          taskCount: 0,
          valid: false,
        });
      }
    }
    return results;
  }

  private async validateFull(data: unknown): Promise<ValidationResult> {
    const schema = await this.getSchema();
    const schemaRes = validateWithJsonSchema(data, schema);
    if (!schemaRes.valid) {
      return schemaRes;
    }
    return validateProject(data as GanttProject);
  }

  private buildBundle(
    fileName: string,
    project: GanttProject,
    validation: ValidationResult
  ): ProjectBundle {
    const schedule = computeSchedule(project);
    const workload = computeWorkload(project, schedule);
    return { fileName, project, schedule, workload, validation };
  }

  async readProject(fileName: string): Promise<ProjectBundle> {
    const fullPath = this.resolveProjectPath(fileName);
    let raw: string;
    try {
      raw = await fs.readFile(fullPath, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        throw new WorkspaceError(404, "PROJECT_NOT_FOUND", `Project "${fileName}" not found.`);
      }
      throw err;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new WorkspaceError(400, "INVALID_JSON", `File "${fileName}" is not valid JSON.`);
    }

    const validation = await this.validateFull(parsed);
    if (!validation.valid) {
      throw new WorkspaceError(
        400,
        "VALIDATION_FAILED",
        `Project "${fileName}" failed validation.`,
        validation.issues
      );
    }

    return this.buildBundle(fileName, parsed as GanttProject, validation);
  }

  async saveProject(fileName: string, input: GanttProject): Promise<ProjectBundle> {
    const fullPath = this.resolveProjectPath(fileName);
    const now = new Date().toISOString();
    const nextProject: GanttProject = {
      ...input,
      project: {
        ...input.project,
        updatedAt: now,
      },
    };

    const validation = await this.validateFull(nextProject);
    if (!validation.valid) {
      throw new WorkspaceError(
        400,
        "VALIDATION_FAILED",
        validation.issues[0]?.message || "Project validation failed.",
        validation.issues
      );
    }

    await this.ensureWorkspaceDir();
    this.markSelfWrite(fileName);
    await fs.writeFile(fullPath, JSON.stringify(nextProject, null, 2) + "\n", "utf8");
    return this.buildBundle(fileName, nextProject, validation);
  }

  async createProject(params: {
    fileName: string;
    name?: string;
    startDate?: string;
    project?: GanttProject;
  }): Promise<ProjectBundle> {
    const safeName = normalizeFileName(params.fileName);
    const fullPath = this.resolveProjectPath(safeName);

    await this.ensureWorkspaceDir();
    try {
      await fs.access(fullPath);
      throw new WorkspaceError(
        409,
        "PROJECT_EXISTS",
        `Project "${safeName}" already exists.`
      );
    } catch (err) {
      if (err instanceof WorkspaceError) throw err;
    }

    const now = new Date().toISOString();
    const todayIso = now.slice(0, 10);
    const startDate = params.startDate || todayIso;
    const starter: GanttProject = params.project ?? {
      schemaVersion: "1.0",
      project: {
        id: `proj-${Date.now()}`,
        name: params.name?.trim() || safeName.replace(/\.gantt\.json$/, ""),
        description: "",
        startDate,
        defaultCapacityPct: 100,
        createdAt: now,
        updatedAt: now,
      },
      calendar: {
        timezone: "Asia/Taipei",
        workWeek: [1, 2, 3, 4, 5],
        holidays: [],
        workingWeekends: [],
        icsSources: [],
      },
      resources: [],
      tasks: [
        {
          id: "t1",
          parentId: null,
          wbs: "1",
          title: "1. 專案啟動",
          type: "task",
          scheduleMode: "auto",
          durationWorkdays: 3,
          constraint: { type: "ASAP" },
          progress: 0,
          status: "not_started",
          priority: "medium",
          dependencies: [],
          assignments: [],
          avoidMemberLeaves: true,
          tags: [],
        },
      ],
      baselines: [],
      viewConfig: {
        zoom: "day",
        highlightCriticalPath: true,
        onlyCriticalPath: false,
        activeBaselineId: null,
        embedBarLabels: true,
        language: "zh-TW",
        theme: "light",
        collapsedTaskIds: [],
      },
    };

    return this.saveProject(safeName, starter);
  }

  async duplicateProject(
    sourceFileName: string,
    targetFileName: string,
    newName?: string
  ): Promise<ProjectBundle> {
    const source = await this.readProject(sourceFileName);
    const safeTarget = normalizeFileName(targetFileName);
    const now = new Date().toISOString();

    const copy: GanttProject = {
      ...structuredClone(source.project),
      project: {
        ...structuredClone(source.project.project),
        id: `proj-${Date.now()}`,
        name: newName?.trim() || `${source.project.project.name} (Copy)`,
        createdAt: now,
        updatedAt: now,
      },
    };

    return this.createProject({ fileName: safeTarget, project: copy });
  }

  async deleteProject(fileName: string): Promise<void> {
    const fullPath = this.resolveProjectPath(fileName);
    try {
      this.markSelfWrite(fileName);
      await fs.unlink(fullPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        throw new WorkspaceError(404, "PROJECT_NOT_FOUND", `Project "${fileName}" not found.`);
      }
      throw err;
    }
  }
}
