import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { WorkspaceService } from "./workspace.js";

function textResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function createMcpServer(workspace: WorkspaceService): McpServer {
  const server = new McpServer({
    name: "onlygantt-mcp",
    version: "0.1.0",
  });

  server.tool(
    "list_projects",
    "List all .gantt.json projects in the workspace directory.",
    {},
    async () => {
      const projects = await workspace.listProjects();
      return textResult({ projects });
    }
  );

  server.tool(
    "get_project_summary",
    "Get computed schedule dates, critical path tasks, and workload conflicts for a project.",
    { fileName: z.string() },
    async ({ fileName }) => {
      const bundle = await workspace.readProject(fileName);
      const criticalTasks = bundle.project.tasks
        .filter((t) => bundle.schedule.computedTasks[t.id]?.isCritical)
        .map((t) => ({
          id: t.id,
          title: t.title,
          type: t.type,
          start: bundle.schedule.computedTasks[t.id]?.start,
          end: bundle.schedule.computedTasks[t.id]?.end,
        }));
      return textResult({
        fileName: bundle.fileName,
        project: bundle.project.project,
        schedule: {
          ok: bundle.schedule.ok,
          projectStart: bundle.schedule.projectStart,
          projectEnd: bundle.schedule.projectEnd,
          projectDurationWorkdays: bundle.schedule.projectDurationWorkdays,
          criticalTasks,
        },
        conflictCount: bundle.workload.conflicts.length,
        conflicts: bundle.workload.conflicts.slice(0, 20),
      });
    }
  );

  server.tool(
    "list_tasks",
    "List tasks in a project with optional filters.",
    {
      fileName: z.string(),
      onlyCritical: z.boolean().optional(),
      status: z
        .enum(["not_started", "in_progress", "done", "blocked"])
        .optional(),
      resourceId: z.string().optional(),
    },
    async ({ fileName, onlyCritical, status, resourceId }) => {
      const bundle = await workspace.readProject(fileName);
      const tasks = bundle.project.tasks
        .filter((t) => {
          const comp = bundle.schedule.computedTasks[t.id];
          if (onlyCritical && !comp?.isCritical) return false;
          if (status && t.status !== status) return false;
          if (
            resourceId &&
            !t.assignments.some((a) => a.resourceId === resourceId)
          ) {
            return false;
          }
          return true;
        })
        .map((t) => ({
          ...t,
          computed: bundle.schedule.computedTasks[t.id] ?? null,
        }));
      return textResult({ tasks });
    }
  );

  server.tool(
    "upsert_task",
    "Create or update a task in a .gantt.json project (validated with JSON Schema & CPM cycle check).",
    {
      fileName: z.string(),
      id: z.string(),
      title: z.string().optional(),
      parentId: z.string().nullable().optional(),
      type: z.enum(["summary", "task", "milestone"]).optional(),
      scheduleMode: z.enum(["auto", "manual"]).optional(),
      start: z.string().optional(),
      end: z.string().optional(),
      durationWorkdays: z.number().int().min(0).optional(),
      progress: z.number().min(0).max(100).optional(),
      status: z
        .enum(["not_started", "in_progress", "done", "blocked"])
        .optional(),
      priority: z.enum(["low", "medium", "high", "critical"]).optional(),
      avoidMemberLeaves: z.boolean().optional(),
    },
    async (args) => {
      const bundle = await workspace.readProject(args.fileName);
      const next = structuredClone(bundle.project);
      const idx = next.tasks.findIndex((t) => t.id === args.id);
      if (idx >= 0) {
        const prev = next.tasks[idx];
        next.tasks[idx] = {
          ...prev,
          ...(args.title !== undefined ? { title: args.title } : {}),
          ...(args.parentId !== undefined ? { parentId: args.parentId } : {}),
          ...(args.type !== undefined ? { type: args.type } : {}),
          ...(args.scheduleMode !== undefined
            ? { scheduleMode: args.scheduleMode }
            : {}),
          ...(args.start !== undefined ? { start: args.start } : {}),
          ...(args.end !== undefined ? { end: args.end } : {}),
          ...(args.durationWorkdays !== undefined
            ? { durationWorkdays: args.durationWorkdays }
            : {}),
          ...(args.progress !== undefined ? { progress: args.progress } : {}),
          ...(args.status !== undefined ? { status: args.status } : {}),
          ...(args.priority !== undefined ? { priority: args.priority } : {}),
          ...(args.avoidMemberLeaves !== undefined
            ? { avoidMemberLeaves: args.avoidMemberLeaves }
            : {}),
        };
      } else {
        next.tasks.push({
          id: args.id,
          parentId: args.parentId ?? null,
          title: args.title || args.id,
          type: args.type ?? "task",
          scheduleMode: args.scheduleMode ?? "auto",
          ...(args.start ? { start: args.start } : {}),
          ...(args.end ? { end: args.end } : {}),
          durationWorkdays: args.durationWorkdays ?? 3,
          progress: args.progress ?? 0,
          status: args.status ?? "not_started",
          priority: args.priority ?? "medium",
          dependencies: [],
          assignments: [],
          avoidMemberLeaves: args.avoidMemberLeaves ?? true,
        });
      }
      const saved = await workspace.saveProject(args.fileName, next);
      return textResult({
        ok: true,
        task: saved.project.tasks.find((t) => t.id === args.id),
        computed: saved.schedule.computedTasks[args.id],
      });
    }
  );

  server.tool(
    "delete_task",
    "Delete a task and clean up references to it.",
    { fileName: z.string(), taskId: z.string() },
    async ({ fileName, taskId }) => {
      const bundle = await workspace.readProject(fileName);
      const next = structuredClone(bundle.project);
      next.tasks = next.tasks
        .filter((t) => t.id !== taskId && t.parentId !== taskId)
        .map((t) => ({
          ...t,
          dependencies: t.dependencies.filter(
            (d) => d.predecessorId !== taskId
          ),
        }));
      await workspace.saveProject(fileName, next);
      return textResult({ ok: true, deletedTaskId: taskId });
    }
  );

  server.tool(
    "set_dependency",
    "Add or remove a predecessor dependency on a task.",
    {
      fileName: z.string(),
      taskId: z.string(),
      predecessorId: z.string(),
      action: z.enum(["add", "remove"]).default("add"),
      type: z.enum(["FS", "SS", "FF", "SF"]).default("FS"),
      lagWorkdays: z.number().int().default(0),
    },
    async ({ fileName, taskId, predecessorId, action, type, lagWorkdays }) => {
      const bundle = await workspace.readProject(fileName);
      const next = structuredClone(bundle.project);
      next.tasks = next.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const filtered = t.dependencies.filter(
          (d) => d.predecessorId !== predecessorId
        );
        if (action === "remove") {
          return { ...t, dependencies: filtered };
        }
        return {
          ...t,
          dependencies: [
            ...filtered,
            { predecessorId, type, lagWorkdays },
          ],
        };
      });
      const saved = await workspace.saveProject(fileName, next);
      return textResult({
        ok: true,
        computed: saved.schedule.computedTasks[taskId],
        criticalTaskIds: saved.schedule.criticalTaskIds,
      });
    }
  );

  server.tool(
    "manage_personal_leave",
    "Add or remove a member personal leave range.",
    {
      fileName: z.string(),
      resourceId: z.string(),
      action: z.enum(["add", "remove"]).default("add"),
      leaveId: z.string().optional(),
      start: z.string().optional(),
      end: z.string().optional(),
      label: z.string().optional(),
    },
    async ({ fileName, resourceId, action, leaveId, start, end, label }) => {
      const bundle = await workspace.readProject(fileName);
      const next = structuredClone(bundle.project);
      next.resources = next.resources.map((r) => {
        if (r.id !== resourceId) return r;
        if (action === "remove") {
          return {
            ...r,
            personalLeaves: r.personalLeaves.filter((l) => l.id !== leaveId),
          };
        }
        if (!start || !end) {
          throw new Error("start and end are required when adding a leave.");
        }
        return {
          ...r,
          personalLeaves: [
            ...r.personalLeaves,
            {
              id: leaveId || `lv-mcp-${Date.now().toString().slice(-6)}`,
              start,
              end,
              label: label || "休假",
              source: "manual",
            },
          ],
        };
      });
      const saved = await workspace.saveProject(fileName, next);
      return textResult({
        ok: true,
        conflictCount: saved.workload.conflicts.length,
      });
    }
  );

  return server;
}

const isEntryPoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntryPoint) {
  const config = loadConfig();
  const workspace = new WorkspaceService(config.workspaceDir, config.schemaPath);
  const server = createMcpServer(workspace);
  const transport = new StdioServerTransport();
  server.connect(transport).catch((err) => {
    console.error("[onlygantt-mcp] fatal error:", err);
    process.exit(1);
  });
}
