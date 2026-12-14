import Ajv2020Import from "ajv/dist/2020.js";
import addFormatsImport from "ajv-formats";
import { isValidIsoDate } from "./date-utils.js";
import { computeSchedule } from "./scheduler.js";
import type { GanttProject, ValidationIssue, ValidationResult } from "./types.js";

type AjvValidateFn = ((data: unknown) => boolean) & {
  errors?: Array<{ instancePath?: string; message?: string; keyword?: string }>;
};

export function validateWithJsonSchema(
  data: unknown,
  schema: Record<string, unknown>
): ValidationResult {
  const AjvCtor = (Ajv2020Import as unknown as {
    default?: new (opts: Record<string, unknown>) => {
      compile: (s: Record<string, unknown>) => AjvValidateFn;
    };
  }).default ??
    (Ajv2020Import as unknown as new (opts: Record<string, unknown>) => {
      compile: (s: Record<string, unknown>) => AjvValidateFn;
    });

  const addFormats =
    (addFormatsImport as unknown as { default?: (ajv: unknown) => void }).default ??
    (addFormatsImport as unknown as (ajv: unknown) => void);

  const ajv = new AjvCtor({ allErrors: true, strict: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  const ok = validate(data);

  if (ok) {
    return { valid: true, issues: [] };
  }

  const issues: ValidationIssue[] = (validate.errors ?? []).map((err) => ({
    path: err.instancePath || "/",
    message: err.message || "Schema validation error",
    code: `SCHEMA_${(err.keyword || "ERROR").toUpperCase()}`,
  }));
  return { valid: false, issues };
}

/**
 * Performs structural and semantic validation on a GanttProject object:
 * - Duplicate resource/task IDs
 * - ISO date validity & start <= end ranges
 * - Missing parentId, predecessorId, or resourceId references
 * - Dependency cycle checks via computeSchedule
 */
export function validateProject(project: GanttProject): ValidationResult {
  const issues: ValidationIssue[] = [];

  if (project.schemaVersion !== "1.0") {
    issues.push({
      path: "/schemaVersion",
      message: `Unsupported schemaVersion "${String(project.schemaVersion)}". Expected "1.0".`,
      code: "UNSUPPORTED_SCHEMA_VERSION",
    });
  }

  if (!isValidIsoDate(project.project.startDate)) {
    issues.push({
      path: "/project/startDate",
      message: `Invalid ISO date "${project.project.startDate}".`,
      code: "INVALID_DATE",
    });
  }

  const resourceIds = new Set<string>();
  project.resources.forEach((res, idx) => {
    if (resourceIds.has(res.id)) {
      issues.push({
        path: `/resources/${idx}/id`,
        message: `Duplicate resource id "${res.id}".`,
        code: "DUPLICATE_RESOURCE_ID",
      });
    }
    resourceIds.add(res.id);
    res.personalLeaves.forEach((lv, lIdx) => {
      if (!isValidIsoDate(lv.start) || !isValidIsoDate(lv.end) || lv.end < lv.start) {
        issues.push({
          path: `/resources/${idx}/personalLeaves/${lIdx}`,
          message: `Invalid leave range ${lv.start} ~ ${lv.end}.`,
          code: "INVALID_LEAVE_RANGE",
        });
      }
    });
  });

  const taskIds = new Set<string>();
  project.tasks.forEach((t, idx) => {
    if (taskIds.has(t.id)) {
      issues.push({
        path: `/tasks/${idx}/id`,
        message: `Duplicate task id "${t.id}".`,
        code: "DUPLICATE_TASK_ID",
      });
    }
    taskIds.add(t.id);
    if (t.start && !isValidIsoDate(t.start)) {
      issues.push({
        path: `/tasks/${idx}/start`,
        message: `Invalid start date "${t.start}".`,
        code: "INVALID_DATE",
      });
    }
    if (t.end && !isValidIsoDate(t.end)) {
      issues.push({
        path: `/tasks/${idx}/end`,
        message: `Invalid end date "${t.end}".`,
        code: "INVALID_DATE",
      });
    }
    if (t.start && t.end && t.end < t.start) {
      issues.push({
        path: `/tasks/${idx}/end`,
        message: `Task end date (${t.end}) is earlier than start date (${t.start}).`,
        code: "INVALID_DATE_RANGE",
      });
    }
  });

  project.tasks.forEach((t, idx) => {
    if (t.parentId && !taskIds.has(t.parentId)) {
      issues.push({
        path: `/tasks/${idx}/parentId`,
        message: `Missing parentId "${t.parentId}".`,
        code: "MISSING_PARENT",
      });
    }
    t.dependencies.forEach((dep, dIdx) => {
      if (!taskIds.has(dep.predecessorId)) {
        issues.push({
          path: `/tasks/${idx}/dependencies/${dIdx}/predecessorId`,
          message: `Missing predecessorId "${dep.predecessorId}".`,
          code: "MISSING_PREDECESSOR",
        });
      }
      if (dep.predecessorId === t.id) {
        issues.push({
          path: `/tasks/${idx}/dependencies/${dIdx}/predecessorId`,
          message: `Task "${t.id}" cannot depend on itself.`,
          code: "SELF_DEPENDENCY",
        });
      }
    });
    t.assignments.forEach((a, aIdx) => {
      if (!resourceIds.has(a.resourceId)) {
        issues.push({
          path: `/tasks/${idx}/assignments/${aIdx}/resourceId`,
          message: `Missing resourceId "${a.resourceId}".`,
          code: "MISSING_RESOURCE",
        });
      }
    });
  });

  if (issues.length === 0) {
    const schedule = computeSchedule(project);
    for (const err of schedule.errors) {
      issues.push({
        path: "/tasks",
        message: err.message,
        code: err.code,
      });
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
