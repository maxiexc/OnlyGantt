import type {
  GanttProject,
  GanttTask,
  IsoDate,
  ScheduleResult,
  WorkloadReport,
} from "@onlygantt/core";
import type { AiDiffProposal } from "../api/client.js";
import { MESSAGES, type AppLanguage } from "../i18n/messages.js";
import { AiCopilotTab } from "./AiCopilotTab.js";
import { ResourcesTab } from "./ResourcesTab.js";
import { TaskDetailsTab } from "./TaskDetailsTab.js";

export type RightTabKey = "ai" | "details" | "resources";

interface RightTabsPaneProps {
  width: number;
  activeTab: RightTabKey;
  language: AppLanguage;
  activeFileName: string;
  project: GanttProject;
  schedule: ScheduleResult;
  workload: WorkloadReport | null;
  selectedTask: GanttTask | null;
  pendingProposal: AiDiffProposal | null;
  showDiffGhost: boolean;
  onToggleDiffGhost: (val: boolean) => void;
  onProposalGenerated: (proposal: AiDiffProposal | null) => void;
  onApplyProposal: (proposal: AiDiffProposal) => void;
  onDismissProposal: () => void;
  onOpenAiSettings: () => void;
  onTabChange: (tab: RightTabKey) => void;
  onUpdateTask: (taskId: string, updater: (t: GanttTask) => GanttTask) => void;
  onAddResource: (name: string, role: string) => void;
  onAddLeave: (
    resourceId: string,
    start: IsoDate,
    end: IsoDate,
    label: string
  ) => void;
  onDeleteLeave: (resourceId: string, leaveId: string) => void;
}

export function RightTabsPane(props: RightTabsPaneProps) {
  const {
    width,
    activeTab,
    language,
    activeFileName,
    project,
    schedule,
    workload,
    selectedTask,
  } = props;
  const t = MESSAGES[language];
  const conflictCount = workload?.conflicts.length ?? 0;

  return (
    <aside className="right-pane" style={{ width }}>
      <div className="tab-strip">
        <button
          type="button"
          className={`tab-btn ${activeTab === "ai" ? "active" : ""}`}
          onClick={() => props.onTabChange("ai")}
        >
          {t.tabAi}
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "details" ? "active" : ""}`}
          onClick={() => props.onTabChange("details")}
        >
          {t.tabDetails}
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "resources" ? "active" : ""}`}
          onClick={() => props.onTabChange("resources")}
        >
          {t.tabResources}
          {conflictCount > 0 && (
            <span
              className="tabular-nums"
              style={{
                padding: "1px 6px",
                borderRadius: 999,
                background: "var(--error)",
                color: "var(--primary-fg)",
                fontSize: 11,
              }}
            >
              {conflictCount}
            </span>
          )}
        </button>
      </div>

      <div className="tab-body scroll-thin">
        {activeTab === "ai" && (
          <AiCopilotTab
            activeFileName={activeFileName}
            project={project}
            schedule={schedule}
            workload={workload}
            pendingProposal={props.pendingProposal}
            showDiffGhost={props.showDiffGhost}
            onToggleDiffGhost={props.onToggleDiffGhost}
            onProposalGenerated={props.onProposalGenerated}
            onApplyProposal={props.onApplyProposal}
            onDismissProposal={props.onDismissProposal}
            onOpenAiSettings={props.onOpenAiSettings}
          />
        )}
        {activeTab === "details" && (
          <TaskDetailsTab
            project={project}
            task={selectedTask}
            computed={
              selectedTask ? schedule.computedTasks[selectedTask.id] || null : null
            }
            onUpdateTask={props.onUpdateTask}
          />
        )}
        {activeTab === "resources" && (
          <ResourcesTab
            project={project}
            workload={workload}
            onAddResource={props.onAddResource}
            onAddLeave={props.onAddLeave}
            onDeleteLeave={props.onDeleteLeave}
          />
        )}
      </div>
    </aside>
  );
}
