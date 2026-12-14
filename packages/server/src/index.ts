import { createServer } from "./app.js";
import { loadConfig } from "./config.js";

async function main() {
  const config = loadConfig();
  const app = await createServer({
    workspaceDir: config.workspaceDir,
    schemaPath: config.schemaPath,
    webDistDir: config.webDistDir,
    watchPolling: config.watchPolling,
    enableWatcher: true,
    logger: false,
  });

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await app.listen({ port: config.port, host: config.host });
  console.log(
    `[only_gantt server] listening on http://${config.host}:${config.port} (workspace: ${config.workspaceDir})`
  );
}

main().catch((err) => {
  console.error("[only_gantt server] fatal startup error:", err);
  process.exit(1);
});
