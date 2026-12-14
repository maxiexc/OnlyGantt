import fs from "node:fs";
import path from "node:path";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { parseIcs, type GanttProject } from "@onlygantt/core";
import {
  AiConfigStore,
  type AiProvider,
  type AiStoredConfig,
} from "./ai-config.js";
import { runAiChat } from "./ai-service.js";
import { loadConfig } from "./config.js";
import { exportProjectToPdfBuffer, type PdfExportOptions } from "./pdf.js";
import { WorkspaceWatcher } from "./watcher.js";
import { WorkspaceError, WorkspaceService } from "./workspace.js";

export interface CreateServerOptions {
  workspaceDir?: string;
  schemaPath?: string;
  webDistDir?: string;
  watchPolling?: boolean;
  enableWatcher?: boolean;
  logger?: boolean;
}

export async function createServer(
  options: CreateServerOptions = {}
): Promise<FastifyInstance> {
  const defaults = loadConfig();
  const workspaceDir = options.workspaceDir ?? defaults.workspaceDir;
  const schemaPath = options.schemaPath ?? defaults.schemaPath;
  const webDistDir = options.webDistDir ?? defaults.webDistDir;
  const watchPolling = options.watchPolling ?? defaults.watchPolling;
  const enableWatcher = options.enableWatcher ?? true;

  const app = Fastify({ logger: options.logger ?? false });
  await app.register(cors, { origin: true });

  const workspace = new WorkspaceService(workspaceDir, schemaPath);
  await workspace.ensureWorkspaceDir();
  const aiConfigStore = new AiConfigStore(workspaceDir);

  const watcher = new WorkspaceWatcher(workspace, watchPolling);
  if (enableWatcher) {
    watcher.start();
  }

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof WorkspaceError) {
      return reply.status(err.statusCode).send({
        error: err.code,
        message: err.message,
        ...(err.issues ? { issues: err.issues } : {}),
      });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    return reply.status(status).send({
      error: "INTERNAL_ERROR",
      message: err instanceof Error ? err.message : "Unknown error",
    });
  });

  app.get("/api/health", async () => ({
    status: "ok",
    workspaceDir,
    watcherEnabled: enableWatcher,
    timestamp: new Date().toISOString(),
  }));

  app.get("/api/projects", async () => {
    const projects = await workspace.listProjects();
    return { projects };
  });

  app.get<{ Params: { fileName: string } }>(
    "/api/projects/:fileName",
    async (req) => {
      return workspace.readProject(req.params.fileName);
    }
  );

  app.put<{ Params: { fileName: string }; Body: GanttProject }>(
    "/api/projects/:fileName",
    async (req) => {
      return workspace.saveProject(req.params.fileName, req.body);
    }
  );

  app.post<{
    Body: {
      fileName: string;
      name?: string;
      startDate?: string;
      project?: GanttProject;
    };
  }>("/api/projects", async (req, reply) => {
    const bundle = await workspace.createProject(req.body);
    return reply.status(201).send(bundle);
  });

  app.post<{
    Params: { fileName: string };
    Body: { targetFileName: string; newName?: string };
  }>("/api/projects/:fileName/duplicate", async (req, reply) => {
    const bundle = await workspace.duplicateProject(
      req.params.fileName,
      req.body.targetFileName,
      req.body.newName
    );
    return reply.status(201).send(bundle);
  });

  app.delete<{ Params: { fileName: string } }>(
    "/api/projects/:fileName",
    async (req, reply) => {
      await workspace.deleteProject(req.params.fileName);
      return reply.status(204).send();
    }
  );

  // --- Calendar (.ics) Parse & Fetch ---
  app.post<{
    Body: {
      icsText: string;
      mode?: "holiday_calendar" | "personal_calendar";
      rruleYearStart?: number;
      rruleYearEnd?: number;
    };
  }>("/api/calendar/parse-ics", async (req) => {
    if (!req.body?.icsText || typeof req.body.icsText !== "string") {
      throw new WorkspaceError(400, "INVALID_ICS", "icsText is required.");
    }
    const events = parseIcs(req.body.icsText, {
      mode: req.body.mode ?? "holiday_calendar",
      rruleYearStart: req.body.rruleYearStart,
      rruleYearEnd: req.body.rruleYearEnd,
    });
    return { events };
  });

  app.post<{
    Body: {
      url: string;
      mode?: "holiday_calendar" | "personal_calendar";
      rruleYearStart?: number;
      rruleYearEnd?: number;
    };
  }>("/api/calendar/fetch-ics", async (req) => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.body?.url || "");
    } catch {
      throw new WorkspaceError(400, "INVALID_URL", "Invalid calendar URL.");
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new WorkspaceError(
        400,
        "INVALID_URL",
        "Only http/https calendar URLs are supported."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(parsedUrl.toString(), { signal: controller.signal });
      if (!res.ok) {
        throw new WorkspaceError(
          502,
          "ICS_FETCH_FAILED",
          `Failed to fetch .ics (HTTP ${res.status}).`
        );
      }
      const icsText = await res.text();
      const events = parseIcs(icsText, {
        mode: req.body.mode ?? "holiday_calendar",
        rruleYearStart: req.body.rruleYearStart,
        rruleYearEnd: req.body.rruleYearEnd,
      });
      return { events };
    } finally {
      clearTimeout(timer);
    }
  });

  // --- Single-Page Vector PDF Export ---
  app.post<{
    Params: { fileName: string };
    Body: PdfExportOptions;
  }>("/api/projects/:fileName/export-pdf", async (req, reply) => {
    const bundle = await workspace.readProject(req.params.fileName);
    const pdfBuffer = await exportProjectToPdfBuffer(
      bundle.project,
      bundle.schedule,
      req.body ?? {}
    );
    const baseName = bundle.fileName.replace(/\.gantt\.json$/, "");
    return reply
      .header("Content-Type", "application/pdf")
      .header(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(baseName)}.pdf"`
      )
      .send(pdfBuffer);
  });

  // --- AI Copilot Config & Chat ---
  app.get("/api/ai/config", async () => {
    return aiConfigStore.getPublicConfig();
  });

  app.put<{ Body: Partial<AiStoredConfig> }>(
    "/api/ai/config",
    async (req) => {
      return aiConfigStore.updateConfig(req.body ?? {});
    }
  );

  app.post<{
    Params: { fileName: string };
    Body: {
      prompt: string;
      provider?: AiProvider;
      model?: string;
    };
  }>("/api/projects/:fileName/ai/chat", async (req) => {
    const prompt = req.body?.prompt?.trim();
    if (!prompt) {
      throw new WorkspaceError(400, "INVALID_PROMPT", "prompt is required.");
    }
    const bundle = await workspace.readProject(req.params.fileName);
    const config = await aiConfigStore.readRaw();
    return runAiChat({
      project: bundle.project,
      prompt,
      provider: req.body.provider,
      model: req.body.model,
      config,
    });
  });

  app.get("/api/events", (req, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write(
      `event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`
    );

    const unsubscribe = watcher.subscribe((evt) => {
      res.write(`event: workspace_changed\ndata: ${JSON.stringify(evt)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(": ping\n\n");
    }, 25_000);

    req.raw.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  });

  // Serve built frontend in production if available
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: "/",
      wildcard: false,
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api")) {
        return reply.status(404).send({
          error: "NOT_FOUND",
          message: `Route ${req.method} ${req.url} not found.`,
        });
      }
      const indexFile = path.join(webDistDir, "index.html");
      if (fs.existsSync(indexFile)) {
        return reply.sendFile("index.html");
      }
      return reply.status(404).send({ error: "NOT_FOUND" });
    });
  }

  app.addHook("onClose", async () => {
    await watcher.close();
  });

  return app;
}
