import type { AdmissionScope } from "@/lib/accountAdmission";
import { accountAdmission, supabase } from "@/lib/supabase";

type TaskSyncStatus = "active" | "syncing" | "synced" | "failed";
const taskSyncChecks = new WeakMap<AdmissionScope, { status: TaskSyncStatus }>();
const taskSyncListeners = new Set<() => void>();

export function getTaskSyncStatus(): TaskSyncStatus {
  const scope = accountAdmission.capture();
  return (scope && taskSyncChecks.get(scope)?.status) || "active";
}

export function subscribeToTaskSyncStatus(listener: () => void) {
  taskSyncListeners.add(listener);
  return () => { taskSyncListeners.delete(listener); };
}

export function beginTaskSyncCheck() {
  const scope = accountAdmission.capture();
  const check: { status: TaskSyncStatus } = { status: "syncing" };
  if (scope) {
    taskSyncChecks.set(scope, check);
    taskSyncListeners.forEach((listener) => listener());
  }
  return (succeeded: boolean) => {
    if (!scope || !accountAdmission.isCurrent(scope) || taskSyncChecks.get(scope) !== check) return;
    check.status = succeeded ? "synced" : "failed";
    taskSyncListeners.forEach((listener) => listener());
  };
}

export function subscribeToWebRefresh(onRefresh: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  let refreshTimer: number | null = null;
  const queueRefresh = () => {
    if (refreshTimer !== null) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null;
      if (document.visibilityState !== "hidden") onRefresh();
    }, 120);
  };

  const refreshWhenActive = () => {
    if (document.visibilityState === "hidden") return;
    queueRefresh();
  };

  window.addEventListener("focus", refreshWhenActive);
  window.addEventListener("online", refreshWhenActive);
  document.addEventListener("visibilitychange", refreshWhenActive);
  window.addEventListener("pageshow", refreshWhenActive);

  const realtimeChannel = supabase
    ? supabase
      .channel(`todo-web-refresh-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "todos" }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "nanodos" }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "tags" }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "todo_tags" }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "collabs" }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "collab_users" }, queueRefresh)
      .subscribe()
    : null;

  return () => {
    window.removeEventListener("focus", refreshWhenActive);
    window.removeEventListener("online", refreshWhenActive);
    document.removeEventListener("visibilitychange", refreshWhenActive);
    window.removeEventListener("pageshow", refreshWhenActive);
    if (refreshTimer !== null) window.clearTimeout(refreshTimer);
    if (realtimeChannel) void supabase?.removeChannel(realtimeChannel);
  };
}
