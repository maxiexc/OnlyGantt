import path from "node:path";
import chokidar, { type FSWatcher } from "chokidar";
import type { WorkspaceService } from "./workspace.js";

export interface WorkspaceChangeEvent {
  event: "add" | "change" | "unlink";
  fileName: string;
  timestamp: string;
}

export type WorkspaceChangeListener = (evt: WorkspaceChangeEvent) => void;

export class WorkspaceWatcher {
  private watcher: FSWatcher | null = null;
  private listeners = new Set<WorkspaceChangeListener>();

  constructor(
    private readonly workspace: WorkspaceService,
    private readonly usePolling = false
  ) {}

  start(): void {
    if (this.watcher) return;
    this.watcher = chokidar.watch(this.workspace.workspaceDir, {
      ignoreInitial: true,
      depth: 0,
      usePolling: this.usePolling,
      awaitWriteFinish: {
        stabilityThreshold: 120,
        pollInterval: 50,
      },
    });

    const handle = (event: "add" | "change" | "unlink") => (filePath: string) => {
      const fileName = path.basename(filePath);
      if (!fileName.endsWith(".gantt.json")) return;
      if (this.workspace.wasRecentlyWrittenBySelf(fileName)) return;

      const payload: WorkspaceChangeEvent = {
        event,
        fileName,
        timestamp: new Date().toISOString(),
      };
      for (const listener of this.listeners) {
        listener(payload);
      }
    };

    this.watcher
      .on("add", handle("add"))
      .on("change", handle("change"))
      .on("unlink", handle("unlink"));
  }

  subscribe(listener: WorkspaceChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async close(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
    this.listeners.clear();
  }
}
