export type IsoDate = string; // YYYY-MM-DD

export type DependencyType = "FS" | "SS" | "FF" | "SF";
export type TaskType = "summary" | "task" | "milestone";
export type ScheduleMode = "auto" | "manual";
export type ConstraintType = "ASAP" | "SNET" | "FNLT" | "MSO";
export type TaskStatus = "not_started" | "in_progress" | "done" | "blocked";
export type TaskPriority = "low" | "medium" | "high" | "critical";

export interface CalendarException {
  date: IsoDate;
  name: string;
  source: "ics" | "manual" | "builtin";
  sourceId?: string;
}

export interface IcsSource {
  id: string;
  name: string;
  kind: "file" | "url";
  location?: string;
  mode?: "holiday_calendar" | "personal_calendar";
  enabled: boolean;
  lastSyncedAt?: string;
}

export interface ProjectCalendar {
  timezone?: string;
  workWeek: number[]; // 0 = Sun ... 6 = Sat
  holidays: CalendarException[];
  workingWeekends: CalendarException[];
  icsSources: IcsSource[];
}

export interface PersonalLeave {
  id: string;
  start: IsoDate;
  end: IsoDate;
  label: string;
  source: "manual" | "ics";
}

export interface ResourceMember {
  id: string;
  name: string;
  role?: string;
  defaultCapacityPct: number;
  personalLeaves: PersonalLeave[];
}

export interface TaskDependency {
  predecessorId: string;
  type: DependencyType;
  lagWorkdays: number;
}

export interface TaskAssignment {
  resourceId: string;
  allocationPct: number;
}

export interface TaskConstraint {
  type: ConstraintType;
  date?: IsoDate;
}

export interface TaskLink {
  label: string;
  url: string;
}

export interface GanttTask {
  id: string;
  parentId?: string | null;
  wbs?: string;
  title: string;
  type: TaskType;
  scheduleMode: ScheduleMode;
  start?: IsoDate;
  end?: IsoDate;
  durationWorkdays: number;
  constraint?: TaskConstraint;
  progress: number;
  status: TaskStatus;
  priority: TaskPriority;
  dependencies: TaskDependency[];
  assignments: TaskAssignment[];
  avoidMemberLeaves?: boolean;
  tags?: string[];
  color?: string;
  links?: TaskLink[];
  notesMarkdown?: string;
}

export interface BaselineSnapshot {
  taskId: string;
  start: IsoDate;
  end: IsoDate;
}

export interface Baseline {
  id: string;
  name: string;
  createdAt: string;
  snapshots: BaselineSnapshot[];
}

export interface ViewConfig {
  zoom?: "day" | "week" | "month";
  highlightCriticalPath?: boolean;
  onlyCriticalPath?: boolean;
  activeBaselineId?: string | null;
  embedBarLabels?: boolean;
  language?: "zh-TW" | "en-US";
  theme?: "light" | "dark";
  collapsedTaskIds?: string[];
}

export interface ProjectMetadata {
  id: string;
  name: string;
  description?: string;
  startDate: IsoDate;
  defaultCapacityPct?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface GanttProject {
  schemaVersion: "1.0";
  project: ProjectMetadata;
  calendar: ProjectCalendar;
  resources: ResourceMember[];
  tasks: GanttTask[];
  baselines: Baseline[];
  viewConfig: ViewConfig;
}

export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

export interface ComputedTask {
  taskId: string;
  start: IsoDate;
  end: IsoDate;
  durationWorkdays: number;
  progress: number;
  earlyStart: IsoDate;
  earlyFinish: IsoDate;
  lateStart: IsoDate;
  lateFinish: IsoDate;
  totalFloat: number;
  freeFloat: number;
  isCritical: boolean;
  constraintViolation?: string;
}

export interface ScheduleError {
  code:
    | "CYCLE_DETECTED"
    | "MISSING_PREDECESSOR"
    | "INVALID_DATE"
    | "CONSTRAINT_CONFLICT";
  message: string;
  taskIds: string[];
}

export interface ScheduleResult {
  ok: boolean;
  computedTasks: Record<string, ComputedTask>;
  criticalTaskIds: string[];
  projectStart: IsoDate;
  projectEnd: IsoDate;
  projectDurationWorkdays: number;
  errors: ScheduleError[];
  warnings: ScheduleError[];
}

export interface WorkloadCell {
  date: IsoDate;
  allocationPct: number;
  capacityPct: number;
  isWorkingDay: boolean;
  isOverallocated: boolean;
  leaveLabels: string[];
  isLeaveConflict: boolean;
  taskIds: string[];
}

export interface WorkloadConflict {
  resourceId: string;
  resourceName: string;
  date: IsoDate;
  kind: "overallocation" | "leave_conflict";
  allocationPct: number;
  capacityPct: number;
  leaveLabels: string[];
  taskIds: string[];
}

export interface WorkloadReport {
  rangeStart: IsoDate;
  rangeEnd: IsoDate;
  byResource: Record<string, Record<IsoDate, WorkloadCell>>;
  conflicts: WorkloadConflict[];
}

export interface ParsedIcsEvent {
  uid: string;
  summary: string;
  start: IsoDate;
  end: IsoDate; // Inclusive YYYY-MM-DD
  isAllDay: boolean;
  classification: "holiday" | "working_weekend" | "leave" | "other";
}

export interface ValidationIssue {
  path: string;
  message: string;
  code: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}
