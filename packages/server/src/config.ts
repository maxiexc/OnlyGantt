import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/server/src (or dist) -> repo root is 3 levels up
const REPO_ROOT = path.resolve(__dirname, "../../..");

export interface ServerConfig {
  port: number;
  host: string;
  workspaceDir: string;
  schemaPath: string;
  webDistDir: string;
  watchPolling: boolean;
}

export function loadConfig(): ServerConfig {
  return {
    port: Number(process.env.PORT || "3000"),
    host: process.env.HOST || "127.0.0.1",
    workspaceDir: process.env.WORKSPACE_DIR
      ? path.resolve(process.env.WORKSPACE_DIR)
      : path.join(REPO_ROOT, "projects"),
    schemaPath: process.env.SCHEMA_PATH
      ? path.resolve(process.env.SCHEMA_PATH)
      : path.join(REPO_ROOT, "schemas", "only-gantt.schema.json"),
    webDistDir: process.env.WEB_DIST_DIR
      ? path.resolve(process.env.WEB_DIST_DIR)
      : path.resolve(__dirname, "../../web/dist"),
    watchPolling: process.env.WATCH_POLLING === "true",
  };
}
