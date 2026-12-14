import {
  computeSchedule,
  computeWorkload,
  diffCalendarDays,
  validateProject,
  type DependencyType,
  type GanttProject,
  type GanttTask,
  type IsoDate,
  type ScheduleMode,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
} from "@onlygantt/core";
import type { AiProvider, AiStoredConfig } from "./ai-config.js";

export type AiOperation =
  | {
      op: "update_task";
      taskId: string;
      patch: {
        title?: string;
        scheduleMode?: ScheduleMode;
        start?: IsoDate;
        end?: IsoDate;
        durationWorkdays?: number;
        progress?: number;
        status?: TaskStatus;
        priority?: TaskPriority;
        avoidMemberLeaves?: boolean;
        notesMarkdown?: string;
      };
    }
  | {
      op: "add_task";
      task: {
        id: string;
        parentId?: string | null;
        title: string;
        type?: TaskType;
        durationWorkdays: number;
        scheduleMode?: ScheduleMode;
        start?: IsoDate;
        end?: IsoDate;
        dependencies?: Array<{
          predecessorId: string;
          type: DependencyType;
          lagWorkdays: number;
        }>;
      };
    }
  | {
      op: "delete_task";
      taskId: string;
    }
  | {
      op: "add_dependency";
      taskId: string;
      predecessorId: string;
      type?: DependencyType;
      lagWorkdays?: number;
    }
  | {
      op: "remove_dependency";
      taskId: string;
      predecessorId: string;
    }
  | {
      op: "add_leave";
      resourceId: string;
      start: IsoDate;
      end: IsoDate;
      label: string;
    };

export interface AiDiffItem {
  taskId: string;
  title: string;
  kind: "updated" | "added" | "deleted" | "leave_added";
  beforeStart?: IsoDate;
  beforeEnd?: IsoDate;
  afterStart?: IsoDate;
  afterEnd?: IsoDate;
  deltaDays?: number;
}

export interface AiDiffProposal {
  summary: string;
  operations: AiOperation[];
  changes: AiDiffItem[];
  proposedProject: GanttProject;
  impact: {
    beforeProjectEnd: IsoDate;
    afterProjectEnd: IsoDate;
    beforeConflicts: number;
    afterConflicts: number;
    validationOk: boolean;
    errors: string[];
  };
}

export interface AiChatResponse {
  reply: string;
  proposal: AiDiffProposal | null;
  provider: AiProvider;
  model: string;
}

export function applyOperationsToProject(
  baseProject: GanttProject,
  operations: AiOperation[]
): GanttProject {
  const next = structuredClone(baseProject);

  for (const op of operations) {
    if (op.op === "update_task") {
      next.tasks = next.tasks.map((t) =>
        t.id === op.taskId ? { ...t, ...op.patch } : t
      );
    } else if (op.op === "add_task") {
      if (!next.tasks.some((t) => t.id === op.task.id)) {
        const newTask: GanttTask = {
          id: op.task.id,
          parentId: op.task.parentId ?? null,
          title: op.task.title,
          type: op.task.type ?? "task",
          scheduleMode: op.task.scheduleMode ?? "auto",
          ...(op.task.start ? { start: op.task.start } : {}),
          ...(op.task.end ? { end: op.task.end } : {}),
          durationWorkdays: op.task.durationWorkdays,
          progress: 0,
          status: "not_started",
          priority: "medium",
          dependencies: op.task.dependencies ?? [],
          assignments: [],
          avoidMemberLeaves: true,
        };
        next.tasks.push(newTask);
      }
    } else if (op.op === "delete_task") {
      next.tasks = next.tasks
        .filter((t) => t.id !== op.taskId && t.parentId !== op.taskId)
        .map((t) => ({
          ...t,
          dependencies: t.dependencies.filter(
            (d) => d.predecessorId !== op.taskId
          ),
        }));
    } else if (op.op === "add_dependency") {
      next.tasks = next.tasks.map((t) => {
        if (t.id !== op.taskId) return t;
        if (t.dependencies.some((d) => d.predecessorId === op.predecessorId)) {
          return t;
        }
        return {
          ...t,
          dependencies: [
            ...t.dependencies,
            {
              predecessorId: op.predecessorId,
              type: op.type ?? "FS",
              lagWorkdays: op.lagWorkdays ?? 0,
            },
          ],
        };
      });
    } else if (op.op === "remove_dependency") {
      next.tasks = next.tasks.map((t) =>
        t.id === op.taskId
          ? {
              ...t,
              dependencies: t.dependencies.filter(
                (d) => d.predecessorId !== op.predecessorId
              ),
            }
          : t
      );
    } else if (op.op === "add_leave") {
      next.resources = next.resources.map((r) =>
        r.id === op.resourceId
          ? {
              ...r,
              personalLeaves: [
                ...r.personalLeaves,
                {
                  id: `lv-ai-${Date.now().toString().slice(-5)}`,
                  start: op.start,
                  end: op.end,
                  label: op.label,
                  source: "manual",
                },
              ],
            }
          : r
      );
    }
  }

  return next;
}

export function buildDiffProposal(
  baseProject: GanttProject,
  operations: AiOperation[],
  summary: string
): AiDiffProposal {
  const beforeSched = computeSchedule(baseProject);
  const beforeWl = beforeSched.ok
    ? computeWorkload(baseProject, beforeSched)
    : null;

  const proposedProject = applyOperationsToProject(baseProject, operations);
  const validation = validateProject(proposedProject);
  const afterSched = computeSchedule(proposedProject);
  const afterWl = afterSched.ok
    ? computeWorkload(proposedProject, afterSched)
    : null;

  const beforeMap = new Map(baseProject.tasks.map((t) => [t.id, t]));
  const afterMap = new Map(proposedProject.tasks.map((t) => [t.id, t]));
  const changes: AiDiffItem[] = [];

  for (const t of proposedProject.tasks) {
    const prev = beforeMap.get(t.id);
    const bComp = beforeSched.computedTasks[t.id];
    const aComp = afterSched.computedTasks[t.id];
    if (!prev) {
      changes.push({
        taskId: t.id,
        title: t.title,
        kind: "added",
        afterStart: aComp?.start,
        afterEnd: aComp?.end,
      });
    } else if (bComp && aComp && (bComp.start !== aComp.start || bComp.end !== aComp.end)) {
      changes.push({
        taskId: t.id,
        title: t.title,
        kind: "updated",
        beforeStart: bComp.start,
        beforeEnd: bComp.end,
        afterStart: aComp.start,
        afterEnd: aComp.end,
        deltaDays: diffCalendarDays(bComp.end, aComp.end),
      });
    }
  }

  for (const prev of baseProject.tasks) {
    if (!afterMap.has(prev.id)) {
      const bComp = beforeSched.computedTasks[prev.id];
      changes.push({
        taskId: prev.id,
        title: prev.title,
        kind: "deleted",
        beforeStart: bComp?.start,
        beforeEnd: bComp?.end,
      });
    }
  }

  return {
    summary,
    operations,
    changes,
    proposedProject,
    impact: {
      beforeProjectEnd: beforeSched.projectEnd,
      afterProjectEnd: afterSched.projectEnd,
      beforeConflicts: beforeWl?.conflicts.length ?? 0,
      afterConflicts: afterWl?.conflicts.length ?? 0,
      validationOk: validation.valid && afterSched.ok,
      errors: [
        ...validation.issues.map((i) => i.message),
        ...afterSched.errors.map((e) => e.message),
      ],
    },
  };
}

export function runLocalHeuristicAdvisor(
  project: GanttProject,
  prompt: string
): AiChatResponse {
  const sched = computeSchedule(project);
  const wl = sched.ok ? computeWorkload(project, sched) : null;
  const criticalTasks = project.tasks.filter(
    (t) => t.type !== "summary" && sched.computedTasks[t.id]?.isCritical
  );
  const leaveConflicts = (wl?.conflicts ?? []).filter(
    (c) => c.kind === "leave_conflict"
  );
  const overConflicts = (wl?.conflicts ?? []).filter(
    (c) => c.kind === "overallocation"
  );

  const wantsLeaveFix = /休假|避開|衝突|avoid|leave|fix|解決/i.test(prompt);

  if (wantsLeaveFix && leaveConflicts.length > 0) {
    const affectedTaskIds = Array.from(
      new Set(leaveConflicts.flatMap((c) => c.taskIds))
    );
    const ops: AiOperation[] = affectedTaskIds.map((taskId) => ({
      op: "update_task",
      taskId,
      patch: { avoidMemberLeaves: true },
    }));
    const proposal = buildDiffProposal(
      project,
      ops,
      "啟用休假自動避讓（avoidMemberLeaves）並重新計算 CPM 排程"
    );
    return {
      reply: `已偵測到 ${leaveConflicts.length} 筆個人休假重疊衝突（影響任務：${affectedTaskIds.join(", ")}）。以下為自動避開成員休假後的 Diff 預覽，可直接在左側甘特圖檢視虛線殘影並決定是否套用：`,
      proposal,
      provider: "local",
      model: "local-cpm-advisor",
    };
  }

  const lines: string[] = [
    `已完成本機 CPM 與資源分析（專案期間 ${sched.projectStart} ~ ${sched.projectEnd}，共 ${sched.projectDurationWorkdays} 個工作天）：`,
    `• 關鍵路徑共有 ${criticalTasks.length} 項任務：${criticalTasks
      .slice(0, 5)
      .map((t) => t.title)
      .join("、")}${criticalTasks.length > 5 ? " 等" : ""}。`,
    `• 資源過載警示：${overConflicts.length} 筆；個人休假衝突：${leaveConflicts.length} 筆。`,
  ];

  if (leaveConflicts.length > 0) {
    lines.push(
      "💡 建議：可以輸入「自動避開成員休假並重算排程」，我會產出可預覽的 Diff 方案供你套用。"
    );
  }

  return {
    reply: lines.join("\n"),
    proposal: null,
    provider: "local",
    model: "local-cpm-advisor",
  };
}

const PROPOSE_TOOL_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "簡短中文說明此次排程變更的目的與預期影響。",
    },
    operations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          op: {
            type: "string",
            enum: [
              "update_task",
              "add_task",
              "delete_task",
              "add_dependency",
              "remove_dependency",
              "add_leave",
            ],
          },
          taskId: { type: "string" },
          patch: { type: "object" },
          task: { type: "object" },
          predecessorId: { type: "string" },
          type: { type: "string", enum: ["FS", "SS", "FF", "SF"] },
          lagWorkdays: { type: "number" },
          resourceId: { type: "string" },
          start: { type: "string" },
          end: { type: "string" },
          label: { type: "string" },
        },
        required: ["op"],
      },
    },
  },
  required: ["summary", "operations"],
};

function buildSystemContext(project: GanttProject): string {
  const sched = computeSchedule(project);
  const wl = sched.ok ? computeWorkload(project, sched) : null;
  const compactTasks = project.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    type: t.type,
    mode: t.scheduleMode,
    start: sched.computedTasks[t.id]?.start ?? t.start,
    end: sched.computedTasks[t.id]?.end ?? t.end,
    dur: t.durationWorkdays,
    float: sched.computedTasks[t.id]?.totalFloat ?? 0,
    critical: sched.computedTasks[t.id]?.isCritical ?? false,
    avoidMemberLeaves: Boolean(t.avoidMemberLeaves),
    deps: t.dependencies,
    assignments: t.assignments,
  }));

  return [
    "You are an expert project scheduling assistant inside only_gantt.",
    "Reply in Traditional Chinese (繁體中文) unless user asks in English.",
    "Only call `propose_schedule_changes` when the user asks to modify tasks, dates, dependencies, or leaves.",
    `Project metadata: ${JSON.stringify(project.project)}`,
    `Holidays: ${JSON.stringify(project.calendar.holidays)}`,
    `Working weekends (補班日): ${JSON.stringify(project.calendar.workingWeekends)}`,
    `Resources & leaves: ${JSON.stringify(project.resources)}`,
    `Tasks (computed): ${JSON.stringify(compactTasks)}`,
    `Conflicts: ${JSON.stringify((wl?.conflicts ?? []).slice(0, 20))}`,
  ].join("\n");
}

export async function runAiChat(params: {
  project: GanttProject;
  prompt: string;
  provider?: AiProvider;
  model?: string;
  config: AiStoredConfig;
}): Promise<AiChatResponse> {
  const provider = params.provider ?? params.config.defaultProvider ?? "local";
  if (provider === "local") {
    return runLocalHeuristicAdvisor(params.project, params.prompt);
  }

  const sysPrompt = buildSystemContext(params.project);

  if (provider === "openai") {
    const apiKey = params.config.openaiApiKey?.trim();
    if (!apiKey) {
      throw new Error("尚未設定 OpenAI API Key，請先於「AI 設定」填入或切換為本機試算模式。");
    }
    const baseUrl = (params.config.openaiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    const model = params.model || params.config.openaiModel || "gpt-4.1";

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: sysPrompt },
          { role: "user", content: params.prompt },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "propose_schedule_changes",
              description: "Propose structured schedule edits for user Diff Preview confirmation.",
              parameters: PROPOSE_TOOL_SCHEMA,
            },
          },
        ],
        tool_choice: "auto",
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`OpenAI API error (${res.status}): ${errTxt.slice(0, 300)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            function?: { name?: string; arguments?: string };
          }>;
        };
      }>;
    };
    const msg = json.choices?.[0]?.message;
    let proposal: AiDiffProposal | null = null;
    const toolCall = msg?.tool_calls?.find(
      (tc) => tc.function?.name === "propose_schedule_changes"
    );
    if (toolCall?.function?.arguments) {
      const args = JSON.parse(toolCall.function.arguments) as {
        summary?: string;
        operations?: AiOperation[];
      };
      if (Array.isArray(args.operations) && args.operations.length > 0) {
        proposal = buildDiffProposal(
          params.project,
          args.operations,
          args.summary || "AI 建議變更"
        );
      }
    }

    return {
      reply:
        msg?.content?.trim() ||
        (proposal ? proposal.summary : "已完成分析。"),
      proposal,
      provider: "openai",
      model,
    };
  }

  // Gemini
  const apiKey = params.config.geminiApiKey?.trim();
  if (!apiKey) {
    throw new Error("尚未設定 Gemini API Key，請先於「AI 設定」填入或切換為本機試算模式。");
  }
  const model = params.model || params.config.geminiModel || "gemini-2.5-pro";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sysPrompt }] },
      contents: [{ role: "user", parts: [{ text: params.prompt }] }],
      tools: [
        {
          functionDeclarations: [
            {
              name: "propose_schedule_changes",
              description: "Propose structured schedule edits for user Diff Preview confirmation.",
              parameters: PROPOSE_TOOL_SCHEMA,
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errTxt.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          functionCall?: {
            name?: string;
            args?: { summary?: string; operations?: AiOperation[] };
          };
        }>;
      };
    }>;
  };
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const textParts = parts.map((p) => p.text).filter(Boolean).join("\n").trim();
  const fc = parts.find(
    (p) => p.functionCall?.name === "propose_schedule_changes"
  )?.functionCall;

  let proposal: AiDiffProposal | null = null;
  if (fc?.args && Array.isArray(fc.args.operations) && fc.args.operations.length > 0) {
    proposal = buildDiffProposal(
      params.project,
      fc.args.operations,
      fc.args.summary || "Gemini 建議變更"
    );
  }

  return {
    reply: textParts || (proposal ? proposal.summary : "已完成分析。"),
    proposal,
    provider: "gemini",
    model,
  };
}
