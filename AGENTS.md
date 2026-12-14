# AGENTS.md — Development Quality & Engineering Contract

This repository (`onlygantt`) is a TypeScript npm-workspaces monorepo targeting **Ubuntu 22.04+** (native Node.js 20+ & Docker Compose) with full **Windows** development parity. Product and UI specifications live in `docs/SPEC.md`. Treat this file as the binding engineering quality contract for all AI coding agents and human contributors.

---

## 1. Repository Map & Ownership

- `packages/core` (`@onlygantt/core`): Pure TypeScript domain engine—UTC `YYYY-MM-DD` date utilities, workday calendar, RFC 5545 `.ics` parser/exporter, CPM scheduler, resource workload analyzer, CSV I/O, and JSON Schema/semantic validator.
- `packages/server` (`@onlygantt/server`): Fastify workspace API, `chokidar` File Watcher SSE hot-reload, Playwright Headless Chromium single-page vector PDF renderer (`pdf.ts`), OpenAI/Gemini/local AI Diff engine (`ai-config.ts`, `ai-service.ts`), and standard Stdio MCP Server (`mcp.ts`).
- `packages/web` (`@onlygantt/web`): React 18 + Vite interactive v2 Gantt UI (AGY-style Left/Right split panes, synchronized WBS table & SVG timeline, 3-tab right workspace).
- `schemas/only-gantt.schema.json`: Canonical Draft 2020-12 JSON Schema (`schemaVersion: "1.0"`) for `.gantt.json`.
- `projects/sample-q4-core.gantt.json`: Tracked reference fixture; all other files under `projects/*` are user data and git-ignored.

---

## 2. Definition of Done (Mandatory Verification Gate)

No task is complete until **all** relevant checks pass after the **final** edit:

```bash
npm run typecheck
npm run build
npm test
```

> **Windows environment note**: When running `npm install` or outbound HTTPS requests (e.g., Gemini/OpenAI) on Windows with corporate/system root CAs, set `NODE_USE_SYSTEM_CA=1` (never disable TLS verification).

### Testing Discipline

1. **Bug fixes require a regression test**: Before or alongside any fix, add a Vitest test in `packages/core/test/` or `packages/server/test/` that fails without the fix and passes with it.
2. **Core & server changes require tests**:
   - Any scheduling, calendar, `.ics`, CSV, workload, or validation change MUST add/update unit tests in `packages/core/test/*.test.ts`.
   - Any API route, File Watcher, AI Diff, MCP tool, or PDF change MUST add/update integration tests in `packages/server/test/*.test.ts` using isolated `fs.mkdtemp` directories and `fastify.inject(...)`.
   - Changes to `packages/server/src/pdf.ts` MUST verify real Chromium single-page PDF generation (`%PDF-` header, `application/pdf`, non-empty output).
3. **Zero test tampering**:
   - NEVER use `.skip`, `.only`, or `xtest` to bypass failing tests.
   - NEVER weaken or delete existing assertions to make a broken change pass.
   - NEVER claim tests, builds, or typechecks passed unless you executed them after your last edit and observed exit code `0`.

---

## 3. Zero-Drift Architecture & Invariants

### 3.1 Single Source of Truth (`@onlygantt/core`)

- **Do not duplicate domain logic** across `server` or `web`. Date arithmetic, holiday/working-weekend (`補班日`) rules, `.ics` parsing, CPM forward/backward pass, float calculation, cycle detection, workload conflicts, and CSV serialization MUST live exclusively in `@onlygantt/core`.
- **UTC `YYYY-MM-DD` invariant**: All date calculations in `core` and timeline alignment in `web`/`pdf` MUST use pure UTC calendar math (`date-utils.ts`)—never local `new Date(y, m, d)` or DST-sensitive timestamps.
- **Taiwan `補班日` precedence**: In `calendar.ts`, `workingWeekends` overrides `workWeek` weekends, while `personalLeaves` (when `avoidMemberLeaves` is enabled) and `holidays` block workdays. Preserve this exact precedence.

### 3.2 Schema & Spec Synchronization

Whenever `.gantt.json` fields, enums, constraints, or dependencies change, update **all five** locations in the same change set:

1. `schemas/only-gantt.schema.json`
2. `packages/core/src/types.ts`
3. `packages/core/src/validator.ts`
4. `projects/sample-q4-core.gantt.json`
5. `docs/SPEC.md`

### 3.3 TypeScript & Code Quality

- **Strict typing**: `any`, `@ts-ignore`, `@ts-expect-error`, and `@ts-nocheck` are prohibited. Model edge cases explicitly with discriminated unions and `unknown` narrowing.
- **ESM discipline**: `packages/core` and `packages/server` use `"module": "NodeNext"`; keep explicit `.js` extensions on all relative TypeScript imports.
- **No silent failures**: Validation, save, and scheduling errors MUST propagate as structured errors (`ValidationResult`, `ScheduleError`, `WorkspaceError`)—never swallow errors silently or persist unvalidated `.gantt.json`.
- **Keep functions cohesive**: Extract shared helpers rather than copying logic; preserve existing comments/docstrings unrelated to your diff.

### 3.4 UI, PDF, Theme & i18n Parity

- **AGY-style split layout**: Preserve Left (WBS + Gantt workspace) / Right (3 tabs: `AI 協作`, `任務詳情`, `資源與休假`) split panes with draggable `SplitResizer` dividers.
- **Row height synchronization**: Whenever `embedBarLabels` (bar text wrapping) or row geometry changes, `WbsTable` and `GanttTimelineSvg` MUST share the exact `computeRowLayouts` height calculation (`utils/textWrap.ts`) so table rows and SVG rows stay pixel-aligned.
- **PDF print parity**: Changes to Gantt bar rendering, dependency arrows, Critical Path highlighting, Baselines, or wrapped labels MUST be reflected in `packages/server/src/pdf.ts` (`renderGanttPrintHtml`) using high-contrast light print styling and CJK-safe fonts (`Noto Sans TC`).
- **Semantic theme tokens & bilingual i18n**: Use CSS variables from `packages/web/src/styles/tokens.css` (verify both Light and Dark themes) instead of hardcoded colors; keep `zh-TW` and `en-US` keys synchronized in `packages/web/src/i18n/messages.ts`.

---

## 4. Security, Privacy & Cross-Platform Rules

- **Cross-platform paths & line endings**: Target **Ubuntu 22.04+** and **Windows**. Always use `node:path` (never hardcode `/` or `\` when joining filesystem paths), UTF-8 encoding, and CRLF/LF-safe parsing.
- **TLS verification**: NEVER disable certificate verification (`NODE_TLS_REJECT_UNAUTHORIZED=0`, `strict-ssl=false`, or `http.sslVerify=false` are strictly forbidden). On Windows, use `NODE_USE_SYSTEM_CA=1` for Node/npm and `http.sslBackend=schannel` for Git.
- **Secret protection**:
  - AI API keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `.onlygantt-ai.json`) MUST remain server-side only. `GET /api/ai/config` and UI responses MUST return masked previews only (`sk-***1234`), never raw secrets.
  - Validate remote `.ics` fetch URLs to `http:`/`https:` only with bounded timeouts.
- **Path traversal & File Watcher safety**:
  - All project filenames entering `WorkspaceService` MUST pass `assertSafeFileNameParam` / `normalizeFileName` (`^[a-zA-Z0-9._-]+\.gantt\.json$`).
  - Keep `markSelfWrite` / `wasRecentlyWrittenBySelf` intact when writing project files from the server so `WorkspaceWatcher` ignores self-writes without missing external AI/editor edits.
- **Safe AI schedule mutations**:
  - In-app AI edits (`ai-service.ts`) MUST route through `buildDiffProposal` (schema + CPM validation + impact summary + user Diff confirmation + Undo).
  - External MCP tool mutations (`mcp.ts`) MUST persist through `WorkspaceService.saveProject` so schema validation, cycle checks, and SSE hot-reload always execute.

---

## 5. Git Discipline & Ask-First Boundaries

### Git Rules

- **SHA-256 repository**: This repo uses `--object-format=sha256` on branch `main` (tracking `origin/main`). Never force-push `main` (`git push --force`) or rewrite shared history.
- **Conventional Commits**: Prefix commits with `feat:`, `fix:`, `test:`, `refactor:`, `docs:`, or `chore:`.
- **Green commits only**: Never commit if `npm run typecheck`, `npm run build`, or `npm test` is failing.
- **Never commit user data or secrets**: Keep `projects/*` (except `projects/sample-q4-core.gantt.json`), `**/.onlygantt-ai.json`, `.env`, `node_modules/`, and `dist/` out of Git.

### Ask First (Mandatory Human Confirmation)

Stop and ask the user **before** performing any of the following:

1. Adding, upgrading, or removing dependencies in any `package.json`.
2. Making breaking `.gantt.json` schema changes or bumping `schemaVersion`.
3. Changing the core AGY-style split-pane UI layout or removing user-facing features defined in `docs/SPEC.md`.
4. Modifying deployment/runtime infrastructure (`Dockerfile`, `docker-compose.yml`, `scripts/`, `.env.example`).
5. Running `git push` to a remote repository (unless explicitly instructed by the user in the current request).
