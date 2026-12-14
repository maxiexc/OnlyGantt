import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeSchedule,
  computeWorkload,
  type GanttProject,
  type ScheduleResult,
  type WorkloadReport,
} from "@onlygantt/core";
import * as api from "../api/client.js";

export type SyncStatus = "synced" | "saving" | "hot_reloaded" | "error";

export function useProjectWorkspace(onNotify: (msg: string) => void) {
  const [projects, setProjects] = useState<api.ProjectListItem[]>([]);
  const [activeFileName, setActiveFileName] = useState<string>("");
  const [project, setProject] = useState<GanttProject | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [loading, setLoading] = useState<boolean>(true);
  const [undoStack, setUndoStack] = useState<GanttProject[]>([]);
  const [redoStack, setRedoStack] = useState<GanttProject[]>([]);

  const activeFileRef = useRef<string>("");
  activeFileRef.current = activeFileName;

  const schedule: ScheduleResult | null = useMemo(
    () => (project ? computeSchedule(project) : null),
    [project]
  );

  const workload: WorkloadReport | null = useMemo(
    () => (project && schedule?.ok ? computeWorkload(project, schedule) : null),
    [project, schedule]
  );

  const refreshList = useCallback(async () => {
    const list = await api.listProjects();
    setProjects(list);
    return list;
  }, []);

  const openProject = useCallback(
    async (fileName: string, clearHistory = true) => {
      setLoading(true);
      try {
        const bundle = await api.fetchProject(fileName);
        setActiveFileName(bundle.fileName);
        setProject(bundle.project);
        setSyncStatus("synced");
        if (clearHistory) {
          setUndoStack([]);
          setRedoStack([]);
        }
      } catch (err) {
        setSyncStatus("error");
        onNotify(err instanceof Error ? err.message : "無法載入專案");
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  // Initial load
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await refreshList();
        if (!alive) return;
        if (list.length > 0) {
          await openProject(list[0].fileName, true);
        } else {
          setLoading(false);
        }
      } catch (err) {
        if (alive) {
          setLoading(false);
          onNotify(err instanceof Error ? err.message : "無法連線到工作區伺服器");
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [refreshList, openProject, onNotify]);

  // SSE File Watcher subscription
  useEffect(() => {
    const unsub = api.subscribeWorkspaceEvents(async (evt) => {
      await refreshList().catch(() => undefined);
      if (evt.fileName === activeFileRef.current && evt.event !== "unlink") {
        try {
          const bundle = await api.fetchProject(evt.fileName);
          setProject(bundle.project);
          setSyncStatus("hot_reloaded");
          onNotify(`已熱重載外部修改：${evt.fileName}`);
        } catch (err) {
          onNotify(
            `外部修改驗證失敗：${err instanceof Error ? err.message : evt.fileName}`
          );
        }
      }
    });
    return unsub;
  }, [refreshList, onNotify]);

  const commitProject = useCallback(
    async (
      updater: (prev: GanttProject) => GanttProject,
      options: { recordUndo?: boolean } = {}
    ) => {
      const recordUndo = options.recordUndo ?? true;
      const file = activeFileRef.current;
      if (!project || !file) return false;

      const next = updater(structuredClone(project));
      const localSched = computeSchedule(next);
      if (!localSched.ok) {
        onNotify(localSched.errors[0]?.message || "排程驗證失敗");
        return false;
      }

      const prevSnapshot = structuredClone(project);
      if (recordUndo) {
        setUndoStack((s) => [...s.slice(-39), prevSnapshot]);
        setRedoStack([]);
      }

      setProject(next);
      setSyncStatus("saving");
      try {
        const saved = await api.saveProject(file, next);
        setProject(saved.project);
        setSyncStatus("synced");
        await refreshList().catch(() => undefined);
        return true;
      } catch (err) {
        // Revert optimistic update if server validation fails
        setProject(prevSnapshot);
        setSyncStatus("error");
        onNotify(err instanceof Error ? err.message : "儲存失敗");
        return false;
      }
    },
    [project, onNotify, refreshList]
  );

  const undo = useCallback(async () => {
    if (undoStack.length === 0 || !project || !activeFileRef.current) return;
    const prev = undoStack[undoStack.length - 1];
    const currentSnapshot = structuredClone(project);
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, currentSnapshot]);
    setProject(prev);
    setSyncStatus("saving");
    try {
      const saved = await api.saveProject(activeFileRef.current, prev);
      setProject(saved.project);
      setSyncStatus("synced");
    } catch (err) {
      setSyncStatus("error");
      onNotify(err instanceof Error ? err.message : "復原儲存失敗");
    }
  }, [undoStack, project, onNotify]);

  const redo = useCallback(async () => {
    if (redoStack.length === 0 || !project || !activeFileRef.current) return;
    const next = redoStack[redoStack.length - 1];
    const currentSnapshot = structuredClone(project);
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, currentSnapshot]);
    setProject(next);
    setSyncStatus("saving");
    try {
      const saved = await api.saveProject(activeFileRef.current, next);
      setProject(saved.project);
      setSyncStatus("synced");
    } catch (err) {
      setSyncStatus("error");
      onNotify(err instanceof Error ? err.message : "重做儲存失敗");
    }
  }, [redoStack, project, onNotify]);

  const createAndOpen = useCallback(
    async (payload: {
      fileName: string;
      name?: string;
      startDate?: string;
      project?: GanttProject;
    }) => {
      const created = await api.createProject(payload);
      await refreshList();
      setActiveFileName(created.fileName);
      setProject(created.project);
      setUndoStack([]);
      setRedoStack([]);
      setSyncStatus("synced");
      return created;
    },
    [refreshList]
  );

  const duplicateCurrent = useCallback(
    async (targetFileName: string, newName?: string) => {
      if (!activeFileRef.current) return;
      const dup = await api.duplicateProject(
        activeFileRef.current,
        targetFileName,
        newName
      );
      await refreshList();
      setActiveFileName(dup.fileName);
      setProject(dup.project);
      setUndoStack([]);
      setRedoStack([]);
      setSyncStatus("synced");
    },
    [refreshList]
  );

  return {
    projects,
    activeFileName,
    project,
    schedule,
    workload,
    syncStatus,
    loading,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    openProject,
    commitProject,
    undo,
    redo,
    createAndOpen,
    duplicateCurrent,
    refreshList,
  };
}
