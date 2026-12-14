import type { TodoEditorDraft } from "./types.ts";

const units = new Set(["seconds", "minutes", "hours", "days", "weeks", "months", "years"]);

/** Preserve an absolute due instant; recurrence is anchored to it, as on Apple. */
export function normalizeTodoSchedule(draft: TodoEditorDraft) {
  const due = draft.due_at ? new Date(draft.due_at) : null;
  if (due && !Number.isFinite(due.getTime())) throw new Error("Choose a valid due date.");
  const recurring = Boolean(due && draft.is_recurring);
  const unit = recurring ? draft.recurrence_unit ?? "days" : null;
  const mode = recurring ? draft.recurrence_mode ?? "continuous" : null;
  if (unit && !units.has(unit)) throw new Error("Choose a valid repeat unit.");
  if (mode && !["finite", "continuous"].includes(mode)) throw new Error("Choose a valid repeat mode.");
  const positiveInteger = (value: number | null, label: string) => {
    const count = value ?? 1;
    if (!Number.isSafeInteger(count) || count < 1) throw new Error(`${label} must be a positive whole number.`);
    return count;
  };
  const zone = due ? draft.due_time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
  if (zone) {
    try { new Intl.DateTimeFormat("en", { timeZone: zone }); }
    catch { throw new Error("Choose a valid due time zone."); }
  }
  return {
    due_at: due?.toISOString() ?? null,
    due_time_zone: zone,
    is_recurring: recurring,
    recurrence_unit: unit,
    recurrence_interval: recurring ? positiveInteger(draft.recurrence_interval, "Repeat interval") : null,
    recurrence_mode: mode,
    recurrence_count: mode === "finite" ? positiveInteger(draft.recurrence_count, "Repeat count") : null,
    recurrence_anchor_at: recurring ? due!.toISOString() : null,
    recurrence_end_at: null,
  };
}

export function toLocalDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Reject invalid calendar dates and DST gaps rather than silently shifting time. */
export function toDueDateISO(value: string, defaultTime = "09:00"): string | null {
  const input = value.includes("T") ? value : `${value}T${defaultTime}`;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return null;
  const parsed = new Date(input);
  return Number.isFinite(parsed.getTime()) && toLocalDateTimeInput(parsed.toISOString()) === input
    ? parsed.toISOString() : null;
}
