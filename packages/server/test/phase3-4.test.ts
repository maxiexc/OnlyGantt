import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createServer } from "../src/app.js";
import { createMcpServer } from "../src/mcp.js";
import { WorkspaceService } from "../src/workspace.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, "../../../schemas/only-gantt.schema.json");
const SAMPLE_PROJECT_PATH = path.resolve(__dirname, "../../../projects/sample-q4-core.gantt.json");

describe("Phase 3 & 4 APIs (ICS, Vector PDF, AI Copilot, MCP)", () => {
  let tmpDir: string;
  let app: FastifyInstance;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "onlygantt-p34-"));
    const sampleRaw = await fs.readFile(SAMPLE_PROJECT_PATH, "utf8");
    await fs.writeFile(
      path.join(tmpDir, "sample-q4-core.gantt.json"),
      sampleRaw,
      "utf8"
    );

    app = await createServer({
      workspaceDir: tmpDir,
      schemaPath: SCHEMA_PATH,
      webDistDir: path.join(tmpDir, "no-web"),
      enableWatcher: false,
      logger: false,
    });
  });

  afterEach(async () => {
    await app.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("parses .ics events with Taiwan holiday & makeup workday detection", async () => {
    const icsText = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:mk-1",
      "DTSTART;VALUE=DATE:20261219",
      "DTEND;VALUE=DATE:20261220",
      "SUMMARY:補行上班",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:hol-1",
      "DTSTART;VALUE=DATE:20261225",
      "DTEND;VALUE=DATE:20261226",
      "SUMMARY:行憲紀念日",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const res = await app.inject({
      method: "POST",
      url: "/api/calendar/parse-ics",
      payload: { icsText, mode: "holiday_calendar" },
    });
    expect(res.statusCode).toBe(200);
    const events = res.json().events;
    expect(events).toHaveLength(2);
    expect(events[0].classification).toBe("working_weekend");
    expect(events[1].classification).toBe("holiday");
  });

  it("exports a real single-page vector PDF via Headless Chromium", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/projects/sample-q4-core.gantt.json/export-pdf",
      payload: {
        zoom: "day",
        showHeader: true,
        highlightCriticalPath: true,
        showBaseline: true,
        embedBarLabels: true,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(res.rawPayload.length).toBeGreaterThan(5000);
  }, 30_000);

  it("masks API keys in /api/ai/config and generates local AI Diff proposals avoiding member leaves", async () => {
    const putCfg = await app.inject({
      method: "PUT",
      url: "/api/ai/config",
      payload: {
        defaultProvider: "local",
        openaiApiKey: "sk-test-12345678",
        openaiModel: "gpt-4.1",
      },
    });
    expect(putCfg.statusCode).toBe(200);
    const cfgBody = putCfg.json();
    expect(cfgBody.openai.hasKey).toBe(true);
    expect(cfgBody.openai.maskedKey).toBe("sk-t***5678");
    expect(JSON.stringify(cfgBody)).not.toContain("sk-test-12345678");

    const chatRes = await app.inject({
      method: "POST",
      url: "/api/projects/sample-q4-core.gantt.json/ai/chat",
      payload: {
        provider: "local",
        prompt: "請自動避開成員休假並重算排程",
      },
    });
    expect(chatRes.statusCode).toBe(200);
    const chat = chatRes.json();
    expect(chat.proposal).not.toBeNull();
    expect(chat.proposal.impact.validationOk).toBe(true);
    expect(chat.proposal.impact.afterConflicts).toBeLessThanOrEqual(
      chat.proposal.impact.beforeConflicts
    );
  });

  it("initializes MCP server cleanly", () => {
    const workspace = new WorkspaceService(tmpDir, SCHEMA_PATH);
    const mcp = createMcpServer(workspace);
    expect(mcp).toBeDefined();
  });
});
