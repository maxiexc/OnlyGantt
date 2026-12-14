# only_gantt

可在 **Ubuntu 22.04+** 與 Windows 運行的本機／內網全端甘特圖 Web 應用程式，具備標準 `.gantt.json` 格式、iCalendar (`.ics`) 假日與補班日辨識、關鍵路徑（CPM）自動排程、資源負載與個人休假管理、Headless Chromium 單頁向量 PDF 匯出，以及 OpenAI / Gemini / MCP 雙軌 AI 協作。

完整規格請見 [docs/SPEC.md](./docs/SPEC.md)。

---

## 目錄架構

```text
onlygantt/
├── docs/SPEC.md                  # 完整軟體功能、資料格式與 UI 規格
├── schemas/only-gantt.schema.json# .gantt.json v1.0 JSON Schema
├── projects/                     # 工作區資料夾（存放 .gantt.json）
├── scripts/                      # Ubuntu 原生啟動與 systemd 範例
├── Dockerfile & docker-compose.yml
└── packages/
    ├── core/                     # 共用排程引擎（CPM、日曆、.ics、資源負載、CSV、驗證）
    ├── server/                   # Node.js API、File Watcher、PDF 輸出、AI 代理與 MCP Server
    └── web/                      # React + Vite v2 雙子畫面互動前端
```

---

## 快速啟動

### 1. 本機開發與啟動（Windows / Ubuntu 22.04+ 原生）
需要 **Node.js 20+**（與本機 Chrome / Edge / Chromium 供向量 PDF 匯出使用）：

```bash
npm install
npm run build
npm test
npm start
```
啟動後開啟瀏覽器前往：`http://127.0.0.1:3000`

> **Ubuntu 22.04+ 原生系統套件建議**：
> ```bash
> sudo apt update && sudo apt install -y chromium fonts-noto-cjk
> ./scripts/start-ubuntu.sh
> ```

### 2. Docker Compose 部署（Ubuntu 22.04+）
```bash
docker compose up -d --build
```
服務將自動於 `http://<server-ip>:3000` 啟動，專案檔掛載於 `./projects`。

---

## AI 協作與標準 MCP Server

### 內建 AI 側邊欄（OpenAI / Gemini / 本機試算）
* 可複製 `.env.example` 為 `.env` 設定 `GEMINI_API_KEY` 或 `OPENAI_API_KEY`（含自訂 `OPENAI_BASE_URL`），或直接在介面右側「AI 協作 → 設定」輸入（金鑰僅保存於後端工作區 `.onlygantt-ai.json`，不會暴露給前端）。
* 沒設定 API Key 時仍可使用內建**本機智慧試算**進行關鍵路徑與休假衝突自動調整試算，並在左側甘特圖預覽虛線殘影與套用 Diff。

### 外部 AI 工具整合（File Watcher + MCP Server）
* 任何外部工具直接修改 `projects/*.gantt.json` 時，畫面會透過 SSE 自動驗證並熱重載。
* 可在支援 MCP 的 AI 用戶端加入以下設定（Stdio Transport）：
```json
{
  "mcpServers": {
    "onlygantt": {
      "command": "node",
      "args": ["/你的路徑/onlygantt/packages/server/dist/mcp.js"],
      "env": {
        "WORKSPACE_DIR": "/你的路徑/onlygantt/projects"
      }
    }
  }
}
```

---

## 開發階段進度

- [x] **Phase 1**：Monorepo 骨架、`.gantt.json` JSON Schema、核心日曆／`.ics`／CPM／資源負載／CSV 引擎與單元測試
- [x] **Phase 2**：後端工作區 API + File Watcher 熱重載 + React 互動甘特圖 UI（v2 雙子畫面）
- [x] **Phase 3**：`.ics` 匯入／匯出介面、基準線快照管理、CSV / PNG / SVG 匯出與 Playwright 單頁向量 PDF 匯出
- [x] **Phase 4**：OpenAI / Gemini / 本機試算側邊欄 + Diff 預覽與虛線殘影、標準 MCP Server、Ubuntu 22.04+ 與 Docker Compose 部署檔案
