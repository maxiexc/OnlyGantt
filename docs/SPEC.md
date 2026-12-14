# only_gantt 軟體功能與架構規格書（v1.0）

> 本文件彙整 `/grill-me` 功能與 UI v2 釐清定案之完整規格，作為後續開發與驗收基準。

---

## 1. 目標與運行環境

* **目標平台**：**Ubuntu 22.04+（含 24.04 LTS）**，同時支援：
  1. **原生運行**：Node.js 20+ 啟動腳本 / systemd。
  2. **容器運行**：Docker Compose（內建 Playwright Chromium 與中文字型如 Noto Sans TC）。
* **應用型態**：**本機／內網全端 Web 應用程式**（React 前端 + Node.js 後端）。
* **工作區模式（Workspace Directory）**：後端管理指定的專案資料夾（預設 `./projects`），Web 介面可直接新建、切換、複製、刪除多個 `.gantt.json` 專案，並支援從外部上傳匯入或下載專案 JSON 檔。

---

## 2. Monorepo 架構

```text
onlygantt/
├── docs/
│   └── SPEC.md                  # 本規格書
├── schemas/
│   └── only-gantt.schema.json   # .gantt.json JSON Schema (Draft 2020-12)
├── projects/                    # 預設工作區資料夾（存放 .gantt.json）
└── packages/
    ├── core/                    # 前後端共用排程核心（純 TypeScript）
    ├── server/                  # Node.js 20+ 後端 API、File Watcher、PDF 輸出、AI 代理、MCP Server
    └── web/                     # React + Vite 前端介面
```

---

## 3. 標準資料格式與外部互通

### 3.1 核心原始檔格式：`.gantt.json`（`schemaVersion: "1.0"`）
採用結構化、Git diff 友善且對 LLM Token 效率極高的單一自包含 JSON 檔，並以 `schemas/only-gantt.schema.json` 進行嚴格驗證。頂層結構包含：
* `schemaVersion`: `"1.0"`
* `project`: `{ id, name, description, startDate, defaultCapacityPct, createdAt, updatedAt }`
* `calendar`: 專案主工作日曆（每週工作天、假日列表、台灣補班日例外工作日列表、`.ics` 匯入/訂閱來源）
* `resources`: 成員清單，含預設產能（`100%`）與 `personalLeaves` 個人休假陣列
* `tasks`: WBS 任務樹狀清單（`summary` / `task` / `milestone`）、依賴項目、限制條件、進度、指派資源、避讓休假旗標、備註、標籤與顏色
* `baselines`: 多組命名基準線快照（保存任務原訂起訖日）
* `viewConfig`: 顯示與篩選偏好（縮放層級、關鍵路徑開關、基準線選取、條內文字換行開關、語系與主題）

### 3.2 外部格式匯入／匯出（實用完整版）
* **iCalendar（`.ics`, RFC 5545）雙向**：匯入國定假日／個人行事曆；反向匯出專案里程碑或任務為 `.ics`。
* **CSV / Excel**：任務清單雙向匯入與匯出。
* **圖片與文件**：PNG / SVG 圖片匯出、Headless Chromium 單頁向量 PDF 匯出（暫緩 MS Project XML）。

---

## 4. 行事曆、假日辨識與個人休假引擎

* **專案主日曆**：
  * 支援匯入多份本機 `.ics` 檔或訂閱 URL，並支援手動覆寫日期為工作日或休假日。
  * 解析 RFC 5545 折行（unfolding）、全天事件（`VALUE=DATE` 排他性 `DTEND`）、時區與年度重複規則（`RRULE`）。
  * **自動辨識規則**：
    * 國定假日：辨識全天休假事件。
    * **台灣補班日（Working Weekend）**：關鍵字偵測（如 `補班`、`補行上班`、`調整上班`），自動標記為例外工作日（優先權高於週末規則）。
    * 一般行事曆過濾：依休假關鍵字（如 `休假`、`Holiday`、`PTO`、`公休`、`特休`、`Leave`）預選並提供匯入預覽確認。
* **成員個人休假（以手動填入為主，`.ics` 匯入為輔）**：
  * 支援新增單日或連續日期區間（`start` ~ `end`）及備註（如 `特休`、`出差`、`病假`），並標註來源（`manual` / `ics`）。
  * 手動新增後立即反映於資源負載與衝突警示；若任務啟用 `avoidMemberLeaves: true`，排程引擎自動跳過該任務指派成員的個人休假日期。

---

## 5. 排程引擎與關鍵路徑（CPM）

* **時間粒度**：以**工作日（天）**為單位（ISO `YYYY-MM-DD`）。
* **混合排程模式**：每個任務可獨立切換 `auto`（自動排程：隨前驅任務、日曆與限制自動推算）或 `manual`（手動釘選日期）。
* **依賴關係**：完整支援 4 種標準依賴——`FS`（Finish-to-Start）、`SS`（Start-to-Start）、`FF`（Finish-to-Finish）、`SF`（Start-to-Finish），並支援正負工作日偏移量（`lagWorkdays`，正數為 Lag、負數為 Lead）。
* **限制條件（Constraints）**：`ASAP`（預設）、`SNET`（最早開始日）、`FNLT`（最晚完成日）、`MSO`（必須開始於）。
* **循環依賴偵測**：建立依賴與執行排程前以拓撲排序偵測閉環（Cycle），回報參與循環之任務 ID 並阻止無窮計算。
* **CPM 計算與 WBS 彙總**：
  * 正向推算 `earlyStart` / `earlyFinish`；反向推算 `lateStart` / `lateFinish`。
  * 計算 `totalFloat`（總浮時）與 `freeFloat`（自由浮時），`totalFloat <= 0` 標記為 `isCritical: true`。
  * 父層 `summary` 摘要任務自動彙總所有子任務的最早開始日、最晚結束日、工作日工期與加權進度（只要任一子任務為關鍵任務，摘要亦標記為關鍵）。
* **多組命名基準線（Baselines）**：可建立多份基準線快照並切換對照原訂計畫與當前排程落差。

---

## 6. 資源分配與過載警示

* **多人指派與投入比例**：任務可指派多位成員並設定投入百分比（預設 `100%`）。
* **每日負載計算**：統計每位成員在每個工作日的總投入比例，並疊加個人休假狀態。
* **過載與衝突判定**：
  * 單日總投入超過成員容量上限（預設 `100%`）標記為過載（Overallocation）。
  * 個人休假期間仍有工作指派標記為休假衝突（Leave Conflict）。

---

## 7. 單頁大畫布向量 PDF 匯出

* **實作引擎**：後端使用 **Playwright（Headless Chromium）** 進行單頁大畫布向量渲染（支援文字選取與搜尋、放大不失真）。
* **字型與內容**：內嵌繁體中文字型（如 Noto Sans TC）；忠實呈現當前的篩選條件、展開狀態、縮放層級、關鍵路徑高亮、基準線對照與條內文字換行設定。
* **列印樣式**：預設強制使用高對比淺色列印主題，並附帶專案摘要標頭與圖例（可由匯出預覽視窗勾選開關）。

---

## 8. AI 協作架構

* **內建側邊欄 AI Copilot**：
  * 支援 **OpenAI**（含自訂 OpenAI-compatible Base URL）與 **Google Gemini**。
  * API 金鑰透過 `.env` 環境變數或介面設定安全保存於後端本機設定檔，不暴露於前端瀏覽器。
  * 支援自然語言問答、關鍵路徑風險分析、過載診斷與 What-if 試算。
  * **變更預覽（Diff Preview）＋ 確認機制**：涉及修改任務或依賴時，AI 透過 Tool Calling 產出結構化變更預覽卡片，同步於左側甘特圖顯示**虛線殘影**，經使用者確認套用後寫入 `.gantt.json`，並納入完整 **Undo / Redo** 堆疊。
* **外部 AI 工具協作**：
  * **File Watcher 熱重載**：後端監聽工作區 `.gantt.json` 檔案變更，驗證通過後透過 SSE / WebSocket 即時推送前端重新渲染。
  * **標準 MCP Server**：隨附標準 MCP（Model Context Protocol）Server，提供外部 AI 代理查詢專案摘要與關鍵路徑、建立/更新任務、新增依賴與檢查衝突。

---

## 9. 定案 UI v2 規格（AGY 風格左／右雙子畫面）

* **整體佈局與視覺密度**：
  * 採用 **現代工程工具風**（參考 Linear / GitHub Projects，預設行高 `38–40px`，清爽線條與克制配色）。
  * **AGY 風格左／右雙子畫面**：左子畫面顯示甘特圖工作區，右子畫面以分頁呈現輔助功能；中間具備**可拖曳分隔線**調整寬度，並支援**一鍵收合／展開右側欄**。
  * **精簡兩段式頂欄**：最上方極簡標題列（專案切換、本機同步燈號、總工期／關鍵路徑／過載衝突 KPI、Undo/Redo、語系與主題切換、`.ics` 行事曆與 PDF 預覽鈕、收合右側欄按鈕）；左子畫面內嵌緊湊篩選縮放列。
* **左側子畫面（WBS 表格 + SVG 甘特圖）**：
  * **篩選與縮放列**：搜尋框、高亮關鍵路徑／僅關鍵路徑／顯示基準線／**條內顯示名稱（換行）** 開關、負責人／狀態篩選、欄位顯示切換選單、`日 / 週 / 月` 縮放、`跳至今日`。
  * **WBS 表格**：預設精簡欄位（WBS / 名稱、負責人、工期、`%`、浮時），支援拖曳分隔線調整欄寬、**雙擊行內編輯名稱**；單擊任務自動切換右側分頁至「任務詳情」。
  * **SVG 甘特圖**：
    * 兩層時間軸表頭（年-月 + 日/週）、週末與 `.ics` 假日／台灣補班日底紋、今日垂直基準線、基準線細灰條、關鍵路徑紅橘高亮與正交箭頭。
    * 開啟「**條內顯示名稱（換行）**」時，名稱直接內嵌於甘特條中，超長自動換行並同步撐開左右兩側該列高度以維持像素對齊。
    * 懸停甘特條兩端顯示「調整工期手把」與右側「拉線圓點」建立依賴；拖曳甘特條主體水平移動日期；收到 AI Diff 預覽時顯示「虛線殘影」對照。
* **右側子畫面（三合一分頁工作區）**：
  1. `AI 協作`：模型切換、對話紀錄、Diff Preview 卡片（含左側虛線預覽開關、套用／復原）、快捷提問與輸入框。
  2. `任務詳情`：即時編輯選中任務的名稱、自動／手動模式、起訖日、進度條、前置依賴增刪、排程限制、自動避開成員休假開關、標籤與 Markdown 備註。
  3. `資源與休假`：每日資源負載矩陣（`>100%` 與個人休假衝突高亮警告）、成員個人休假手動增刪表單（單日／區間與備註），以及快速開啟 `.ics` 專案日曆管理視窗。
* **語系與主題**：支援繁體中文（`zh-TW`，預設）與英文（`en-US`）切換，以及淺色／深色主題切換。

---

## 10. 分階段開發路線（Roadmap）

1. **Phase 1（完成）**：Monorepo 骨架、`.gantt.json` JSON Schema、核心日曆／`.ics`／CPM 排程／資源負載／CSV／驗證引擎（`@onlygantt/core`）與單元測試。
2. **Phase 2（完成）**：Node.js 後端工作區 API + File Watcher 熱重載 + React 互動甘特圖前端（v2 雙子畫面、WBS 拖曳與依賴、Undo/Redo、雙語與主題）。
3. **Phase 3（完成）**：基準線對照、資源負載與休假管理完整介面、CSV/`.ics`/PNG/SVG 匯入匯出、Playwright 單頁向量 PDF 匯出。
4. **Phase 4（完成）**：OpenAI / Gemini / 本機試算側邊欄 + Diff 預覽與虛線殘影、標準 MCP Server、Ubuntu 22.04+ 原生腳本與 Docker Compose 部署檔案。
