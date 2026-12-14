import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createServer } from "../src/app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, "../../../schemas/only-gantt.schema.json");

describe("Workspace Projects API", () => {
  let tmpDir: string;
  let app: FastifyInstance;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "onlygantt-test-"));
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

  it("supports health check, create, list, read, update, duplicate, and delete", async () => {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe("ok");

    // Create project
    const created = await app.inject({
      method: "POST",
      url: "/api/projects",
      payload: {
        fileName: "alpha",
        name: "Alpha Plan",
        startDate: "2026-12-14",
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json();
    expect(body.fileName).toBe("alpha.gantt.json");
    expect(body.schedule.ok).toBe(true);
    expect(body.schedule.computedTasks.t1.start).toBe("2026-12-14");

    // List projects
    const listRes = await app.inject({ method: "GET", url: "/api/projects" });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().projects).toHaveLength(1);
    expect(listRes.json().projects[0].fileName).toBe("alpha.gantt.json");

    // Read project
    const readRes = await app.inject({
      method: "GET",
      url: "/api/projects/alpha.gantt.json",
    });
    expect(readRes.statusCode).toBe(200);
    expect(readRes.json().project.project.name).toBe("Alpha Plan");

    // Update project (add second task depending on t1)
    const updatedProj = structuredClone(body.project);
    updatedProj.tasks.push({
      id: "t2",
      parentId: null,
      wbs: "2",
      title: "2. 開發階段",
      type: "task",
      scheduleMode: "auto",
      durationWorkdays: 2,
      progress: 0,
      status: "not_started",
      priority: "high",
      dependencies: [{ predecessorId: "t1", type: "FS", lagWorkdays: 0 }],
      assignments: [],
    });

    const putRes = await app.inject({
      method: "PUT",
      url: "/api/projects/alpha.gantt.json",
      payload: updatedProj,
    });
    expect(putRes.statusCode).toBe(200);
    expect(putRes.json().schedule.computedTasks.t2.start).toBe("2026-12-17");

    // Duplicate project
    const dupRes = await app.inject({
      method: "POST",
      url: "/api/projects/alpha.gantt.json/duplicate",
      payload: { targetFileName: "alpha-copy", newName: "Alpha Copy" },
    });
    expect(dupRes.statusCode).toBe(201);
    expect(dupRes.json().fileName).toBe("alpha-copy.gantt.json");
    expect(dupRes.json().project.project.name).toBe("Alpha Copy");

    // Delete copy
    const delRes = await app.inject({
      method: "DELETE",
      url: "/api/projects/alpha-copy.gantt.json",
    });
    expect(delRes.statusCode).toBe(204);
  });

  it("rejects cyclic dependencies and path traversal attempts with 400", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/projects",
      payload: { fileName: "cycle-test", name: "Cycle Test", startDate: "2026-12-14" },
    });
    const proj = created.json().project;
    proj.tasks.push({
      id: "t2",
      parentId: null,
      title: "T2",
      type: "task",
      scheduleMode: "auto",
      durationWorkdays: 1,
      progress: 0,
      status: "not_started",
      priority: "medium",
      dependencies: [{ predecessorId: "t1", type: "FS", lagWorkdays: 0 }],
      assignments: [],
    });
    proj.tasks[0].dependencies.push({
      predecessorId: "t2",
      type: "FS",
      lagWorkdays: 0,
    });

    const badPut = await app.inject({
      method: "PUT",
      url: "/api/projects/cycle-test.gantt.json",
      payload: proj,
    });
    expect(badPut.statusCode).toBe(400);
    expect(badPut.json().error).toBe("VALIDATION_FAILED");

    const traversal = await app.inject({
      method: "GET",
      url: "/api/projects/..%2Fevil.gantt.json",
    });
    expect(traversal.statusCode).toBe(400);
  });
});
