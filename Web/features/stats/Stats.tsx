"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { AccountSetupCard } from "@/features/auth/AccountSetupCard";
import { SignInCard } from "@/features/auth/SignInCard";
import { useAuth } from "@/features/auth/AuthProvider";
import { LoadingCard, StateCard } from "@/components/StateCard";
import {
  hasWebDataAccess,
  isTodoOverdue,
  isTodoTimeSensitive,
  loadEntitlements,
  loadRemoteSnapshot,
} from "@/features/todos/data";
import type { RemoteSnapshot, Todo } from "@/lib/types";
import { subscribeToWebRefresh } from "@/lib/webRefresh";

type StatsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "blocked" }
  | { status: "ready"; accountID: string; snapshot: RemoteSnapshot }
  | { status: "error"; message: string };

export function Stats() {
  const { user, session, isLoading: authLoading, isConfigured, isResolved, webAccessState } = useAuth();
  const refreshAccountID = isResolved && ["granted", "readOnly"].includes(webAccessState) ? user?.id : null;
  const [state, setState] = useState<StatsState>({ status: "idle" });
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!refreshAccountID) return;
    // These tables are published in both the local and hosted Realtime setup.
    return subscribeToWebRefresh(() => setRetryKey((value) => value + 1), ["todos", "nanodos", "tags"]);
  }, [refreshAccountID]);

  useEffect(() => {
    let isCurrent = true;
    let refreshTimer: number | undefined;

    if (!isConfigured || authLoading || !user || !isResolved) {
      return () => {
        isCurrent = false;
      };
    }

    void (async () => {
      try {
        const entitlements = await loadEntitlements();
        if (!hasWebDataAccess(entitlements)) {
          if (isCurrent) setState({ status: "blocked" });
          return;
        }

        const snapshot = await loadRemoteSnapshot({ includeAllRows: true });
        if (isCurrent) setState({ status: "ready", accountID: user.id, snapshot });
      } catch (error) {
        if (!isCurrent) return;
        setState({
          status: "error",
          message: error instanceof Error ? error.message : "Stats could not be loaded.",
        });
      } finally {
        // Some relationships are not in the Realtime publication. Recheck
        // while Stats is visible, after the preceding snapshot has settled.
        if (isCurrent) {
          refreshTimer = window.setTimeout(() => {
            if (document.visibilityState === "visible" && navigator.onLine) {
              setRetryKey((value) => value + 1);
            }
          }, 30_000);
        }
      }
    })();

    return () => {
      isCurrent = false;
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
    };
  }, [authLoading, isConfigured, isResolved, retryKey, session?.access_token, user]);

  if (!isConfigured) {
    return <div className="state-layout"><StateCard eyebrow="Local setup" title="Connect Supabase to open Stats"><p>Add the browser-safe Supabase values to <code>Web/.env.local</code> and restart the local server.</p></StateCard></div>;
  }
  if (authLoading) {
    return <div className="state-layout"><LoadingCard /></div>;
  }
  if (!user) return <div className="auth-layout"><SignInCard /></div>;
  if (!isResolved) {
    return <div className="auth-layout"><AccountSetupCard /></div>;
  }
  if (state.status === "idle" || state.status === "loading") {
    return <div className="state-layout"><LoadingCard /></div>;
  }
  if (state.status === "blocked") {
    return <div className="state-layout"><StateCard title="toDō+ required" tone="warning" /></div>;
  }
  if (state.status === "error") {
    return <div className="state-layout"><StateCard eyebrow="Sync" title="Stats could not be loaded" tone="error"><p>{state.message}</p><button className="primary-button" type="button" onClick={() => setRetryKey((value) => value + 1)}>Try again</button></StateCard></div>;
  }

  if (state.accountID !== user.id) return <div className="state-layout"><LoadingCard /></div>;

  return <ReadyStats snapshot={state.snapshot} accountID={user.id} />;
}

function ReadyStats({ snapshot, accountID }: { snapshot: RemoteSnapshot; accountID: string }) {
  const owned = useMemo(() => accountStatsSnapshot(snapshot, accountID), [snapshot, accountID]);
  const stats = useMemo(() => buildStats(owned, accountID), [owned, accountID]);

  return (
    <section className="stats-shell" aria-labelledby="stats-title">
      <h1 className="sr-only" id="stats-title">stats</h1>
      <StatsHero stats={stats} />
      <section className="stats-focus-section" aria-labelledby="stats-focus-title">
        <h2 className="sr-only" id="stats-focus-title">Current focus</h2>
        <div className="stats-focus-grid">
          <StatsFocusTile label="Due Today" value={String(stats.dueToday)} icon="calendar" tone="green" />
          <StatsFocusTile label="Time-Sensitive" value={String(stats.timeSensitive)} icon="clock" tone="red" />
          <StatsFocusTile label="Scheduled" value={stats.dueCoverage} icon="calendar" tone="blue" />
          <StatsFocusTile label="Recurring" value={String(stats.recurring)} icon="repeat" tone="yellow" />
        </div>
      </section>

      <StatsActivity todos={owned.todos} />

      <div className="stats-board-grid">
        <StatsBoardCard title="Momentum" icon="bar-chart" tone="green">
          <StatsProgressRow label="Completion Rate" value={`${stats.completionRate}%`} progress={stats.completionRate} tone="green" />
          <StatsProgressRow label="NanoDo Completion" value={`${stats.nanoCompletionRate}%`} progress={stats.nanoCompletionRate} tone="green" />
          <div className="stats-compact-grid">
            <StatsCompactMetric label="Created This Week" value={stats.createdThisWeek} />
            <StatsCompactMetric label="Done This Week" value={stats.completedThisWeek} />
            <StatsCompactMetric label="Done 30 Days" value={stats.completedThisMonth} />
          </div>
        </StatsBoardCard>

        <StatsBoardCard title="Workload Shape" icon="task-list" tone="blue">
          <StatsDetailRow label="Open NanoDos" value={stats.openNanoDos} />
          <StatsDetailRow label="Average NanoDos" value={stats.averageNanoDos} />
          <StatsDetailRow label="Oldest Active" value={stats.oldestActive} />
        </StatsBoardCard>

        <StatsBoardCard title="Organization" icon="tag" tone="yellow">
          <StatsDetailRow label="Top Tag" value={stats.topTag} />
          <StatsDetailRow label="Archived" value={stats.archived} />
          <StatsDetailRow label="Trash" value={stats.trashed} />
          <StatsDetailRow label="Total toDōs" value={stats.total} />
        </StatsBoardCard>

        <StatsBoardCard title="Completion Trends" icon="bar-chart" tone="green">
          <div className="stats-compact-grid stats-compact-grid-two">
            <StatsCompactMetric label="Done Last 7 Days" value={stats.completedLastSevenDays} />
            <StatsCompactMetric label="Daily Average" value={stats.completedDailyAverage} />
          </div>
          <StatsProgressRow label="Overall Completion" value={`${stats.completionRate}%`} progress={stats.completionRate} tone="green" />
        </StatsBoardCard>

        <StatsBoardCard title="Planning Accuracy" icon="calendar" tone="blue">
          <StatsProgressRow label="On-Time Due Completion" value={`${stats.onTimeRate}%`} progress={stats.onTimeRate} tone="blue" />
          <StatsDetailRow label="Completed Before Due" value={stats.onTimeCompleted} />
          <StatsDetailRow label="Completed After Due" value={stats.lateCompleted} />
          <StatsDetailRow label="No-Due Completions" value={stats.noDueCompleted} />
        </StatsBoardCard>

        <StatsBoardCard title="Pressure Signals" icon="alert" tone="red">
          <StatsProgressRow label="Focus Pressure" value={stats.pressureLabel} progress={stats.pressureScore} tone="red" />
          <StatsDetailRow label="Stale 7 Days" value={stats.staleSeven} />
          <StatsDetailRow label="Stale 14 Days" value={stats.staleFourteen} />
          <StatsDetailRow label="Overdue Recurring" value={stats.overdueRecurring} />
        </StatsBoardCard>
      </div>

      <p className="stats-platform-note">Stats reflects toDōs owned by your synced account.</p>
    </section>
  );
}

type StatsModel = {
  active: number;
  completed: number;
  overdue: number;
  dueToday: number;
  timeSensitive: number;
  recurring: number;
  dueCoverage: string;
  completionRate: number;
  nanoCompletionRate: number;
  createdThisWeek: number;
  completedThisWeek: number;
  completedThisMonth: number;
  openNanoDos: number;
  averageNanoDos: string;
  oldestActive: string;
  topTag: string;
  archived: number;
  trashed: number;
  total: number;
  completedLastSevenDays: number;
  completedDailyAverage: string;
  onTimeRate: number;
  onTimeCompleted: number;
  lateCompleted: number;
  noDueCompleted: number;
  pressureScore: number;
  pressureLabel: string;
  staleSeven: number;
  staleFourteen: number;
  overdueRecurring: number;
};

function accountStatsSnapshot(snapshot: RemoteSnapshot, accountID: string): RemoteSnapshot {
  const owner = accountID.toLowerCase();
  const todos = snapshot.todos.filter((todo) => todo.user_id.toLowerCase() === owner);
  const todoIDs = new Set(todos.map((todo) => todo.id));
  return {
    ...snapshot,
    todos,
    tags: snapshot.tags.filter((tag) => tag.user_id.toLowerCase() === owner),
    todoTags: snapshot.todoTags.filter((link) => todoIDs.has(link.todo_id)),
  };
}

function buildStats(snapshot: RemoteSnapshot, accountID: string): StatsModel {
  const now = new Date();
  const active = snapshot.todos.filter((todo) => lifecycle(todo) === "active");
  const completed = snapshot.todos.filter(isDoneTodo);
  const activeIDs = new Set(active.map((todo) => todo.id));
  const dueToday = active.filter((todo) => todo.due_at && isSameDay(new Date(todo.due_at), now)).length;
  const overdue = active.filter((todo) => isTodoOverdue(todo, now.getTime())).length;
  const timeSensitive = active.filter(isTodoTimeSensitive).length;
  const recurring = active.filter(isRecurringTodo);
  const scheduled = active.filter((todo) => Boolean(todo.due_at)).length;
  const nanoDos = snapshot.nanoDos.filter((item) => item.user_id.toLowerCase() === accountID.toLowerCase());
  const completedNanoDos = nanoDos.filter((nanoDo) => nanoDo.is_done).length;
  const dueCompletions = completed.flatMap((todo) => {
    const date = completionDate(todo);
    return date && todo.due_at ? [Date.parse(date) <= Date.parse(todo.due_at)] : [];
  });
  const onTimeCompleted = dueCompletions.filter(Boolean).length;
  const lateCompleted = dueCompletions.length - onTimeCompleted;
  const completedThisWeek = completed.filter((todo) => isWithinDays(completionDate(todo), 7, now)).length;
  const completedThisMonth = completed.filter((todo) => isWithinDays(completionDate(todo), 30, now)).length;
  const staleSeven = active.filter((todo) => isOlderThan(todo, 7, now)).length;
  const staleFourteen = active.filter((todo) => isOlderThan(todo, 14, now)).length;
  const overdueRecurring = recurring.filter((todo) => isTodoOverdue(todo, now.getTime())).length;
  const pressureScore = Math.min(100, overdue * 4 + timeSensitive * 3 + dueToday * 2 + active.length);

  return {
    active: active.length,
    completed: completed.length,
    overdue,
    dueToday,
    timeSensitive,
    recurring: recurring.length,
    dueCoverage: `${percent(scheduled, active.length)}%`,
    completionRate: percent(completed.length, snapshot.todos.filter((todo) => lifecycle(todo) !== "trashed").length),
    nanoCompletionRate: percent(completedNanoDos, nanoDos.length),
    createdThisWeek: snapshot.todos.filter((todo) => isWithinDays(todo.created_at, 7, now)).length,
    completedThisWeek,
    completedThisMonth,
    openNanoDos: nanoDos.filter((nanoDo) => !nanoDo.is_done).length,
    averageNanoDos: active.length ? (snapshot.nanoDos.filter((item) => activeIDs.has(item.todo_id)).length / active.length).toFixed(1) : "0.0",
    oldestActive: oldestActiveLabel(active),
    topTag: topTagLabel(snapshot),
    archived: snapshot.todos.filter((todo) => todo.lifecycle_state === "archived").length,
    trashed: snapshot.todos.filter((todo) => todo.lifecycle_state === "trashed").length,
    total: snapshot.todos.length,
    completedLastSevenDays: completedThisWeek,
    completedDailyAverage: (completedThisWeek / 7).toFixed(1),
    onTimeRate: percent(onTimeCompleted, dueCompletions.length),
    onTimeCompleted,
    lateCompleted,
    noDueCompleted: completed.filter((todo) => !todo.due_at).length,
    pressureScore,
    pressureLabel: `${pressureScore}/100`,
    staleSeven,
    staleFourteen,
    overdueRecurring,
  };
}

function StatsHero({ stats }: { stats: StatsModel }) {
  return (
    <section className="stats-hero" aria-labelledby="stats-hero-title">
      <div className="stats-hero-heading">
        <span className="stats-hero-icon"><Icon name="bar-chart" size={21} /></span>
        <div>
          <h2 id="stats-hero-title">Measure what matters</h2>
        </div>
      </div>
      <div className="stats-hero-metrics">
        <StatsHeroMetric label="Active" value={stats.active} tone="blue" />
        <StatsHeroMetric label="Done" value={stats.completed} tone="green" />
        <StatsHeroMetric label="Overdue" value={stats.overdue} tone="red" />
      </div>
    </section>
  );
}

function StatsHeroMetric({ label, value, tone }: { label: string; value: number; tone: StatTone }) {
  return <div className={`stats-hero-metric stats-tone-${tone}`}><strong>{value}</strong><span>{label}</span></div>;
}

function StatsFocusTile({ label, value, icon, tone }: { label: string; value: string; icon: IconName; tone: StatTone }) {
  return (
    <article className={`stats-focus-tile stats-tone-${tone}`}>
      <span className="stats-focus-icon"><Icon name={icon} size={17} /></span>
      <span className="stats-focus-label">{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

type StatTone = "blue" | "green" | "red" | "yellow";

function StatsActivity({ todos }: { todos: Todo[] }) {
  const days = useMemo(() => activityDays(todos, new Date(), 84), [todos]);
  return (
    <section className="stats-activity" aria-labelledby="stats-activity-title">
      <div className="stats-section-heading">
        <div><p className="eyebrow">Activity</p><h2 id="stats-activity-title">Completion rhythm</h2></div>
        <span>Last 12 weeks</span>
      </div>
      <div className="stats-activity-grid" aria-label="Completion rhythm over the last 12 weeks">
        {days.map((day) => <span className={`stats-activity-cell stats-activity-level-${Math.min(day.count, 4)}`} key={day.key} title={`${day.count} completed on ${day.label}`} aria-label={`${day.count} completed on ${day.label}`} />)}
      </div>
      <div className="stats-activity-legend"><span>Less</span><i /><i /><i /><i /><i className="stats-activity-level-4" /><span>More</span></div>
    </section>
  );
}

function StatsBoardCard({ title, icon, tone, children }: { title: string; icon: IconName; tone: StatTone; children: ReactNode }) {
  return (
    <section className={`stats-board-card stats-tone-${tone}`}>
      <div className="stats-board-card-heading"><span className="stats-board-icon"><Icon name={icon} size={18} /></span><h2>{title}</h2></div>
      <div className="stats-board-card-content">{children}</div>
    </section>
  );
}

function StatsProgressRow({ label, value, progress, tone }: { label: string; value: string; progress: number; tone: StatTone }) {
  return <div className="stats-progress-row"><div><span>{label}</span><strong>{value}</strong></div><span className={`stats-progress-track stats-tone-${tone}`}><span style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} /></span></div>;
}

function StatsCompactMetric({ label, value }: { label: string; value: number | string }) {
  return <div className="stats-compact-metric"><strong>{value}</strong><span>{label}</span></div>;
}

function StatsDetailRow({ label, value }: { label: string; value: number | string }) {
  return <div className="stats-detail-row"><span>{label}</span><strong>{value}</strong></div>;
}

function isDoneTodo(todo: Todo) {
  return lifecycle(todo) === "done";
}

function lifecycle(todo: Todo) {
  return todo.lifecycle_state ?? (todo.is_done ? "done" : "active");
}

function isRecurringTodo(todo: Todo) {
  if (!todo.due_at || !todo.recurrence_unit || (todo.recurrence_interval ?? 0) <= 0) return false;
  return todo.recurrence_mode === "continuous" || (todo.recurrence_mode === "finite" && (todo.recurrence_count ?? 0) > 0);
}

function completionDate(todo: Todo) {
  return todo.completed_at ?? todo.updated_at ?? todo.created_at;
}

function percent(numerator: number, denominator: number) {
  return denominator ? Math.round((numerator / denominator) * 100) : 0;
}

function isSameDay(left: Date, right: Date) {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth() && left.getDate() === right.getDate();
}

function isWithinDays(value: string | null, days: number, now: Date) {
  if (!value) return false;
  return Date.parse(value) >= daysAgo(days, now);
}

function isOlderThan(todo: Todo, days: number, now: Date) {
  const reference = todo.updated_at ?? todo.created_at;
  return Boolean(reference && Date.parse(reference) < daysAgo(days, now));
}

function daysAgo(days: number, now: Date) {
  const date = new Date(now);
  return date.setDate(date.getDate() - days);
}

function oldestActiveLabel(todos: Todo[]) {
  const oldest = [...todos].sort((left, right) => new Date(left.created_at ?? 0).getTime() - new Date(right.created_at ?? 0).getTime())[0];
  return oldest?.created_at ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(oldest.created_at)) : "None";
}

function topTagLabel(snapshot: RemoteSnapshot) {
  const counts = new Map<string, number>();
  const tags = new Map(snapshot.tags.map((tag) => [tag.id, tag.name]));
  const keptTodos = new Set(snapshot.todos.filter((todo) => lifecycle(todo) !== "trashed").map((todo) => todo.id));
  for (const relation of snapshot.todoTags) {
    const name = tags.get(relation.tag_id);
    if (name && keptTodos.has(relation.todo_id)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : 1))[0];
  return top ? `#${top[0]} · ${top[1]}` : "No tag activity";
}

function activityDays(todos: Todo[], now: Date, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (count - index - 1));
    const dayEnd = new Date(date);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const completedCount = todos.filter((todo) => {
      const completed = completionDate(todo);
      if (!isDoneTodo(todo) || !completed) return false;
      const completedAt = Date.parse(completed);
      return completedAt >= date.getTime() && completedAt < dayEnd.getTime();
    }).length;
    return {
      key: date.toISOString(),
      count: completedCount,
      label: new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date),
    };
  });
}
