import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { normalizeTodoSchedule } from "../lib/todoSchedule.ts";
import type { TodoEditorDraft } from "../lib/types.ts";

const draft: TodoEditorDraft = { task: "fixture", notes: "", due_at: "2030-01-31T15:00:00.000Z",
  due_time_zone: "America/Chicago", is_recurring: true, recurrence_unit: "months",
  recurrence_interval: 1, recurrence_mode: "finite", recurrence_count: 3,
  reminder_intent: "due", collab_id: null, tags: [], nanoDos: [], complete_when_all_nanodos_done: false };

test("recurrence saves an absolute anchor and original IANA zone without generating local occurrences", () => {
  assert.deepEqual(normalizeTodoSchedule(draft), { due_at: draft.due_at, due_time_zone: draft.due_time_zone,
    is_recurring: true, recurrence_unit: "months", recurrence_interval: 1, recurrence_mode: "finite",
    recurrence_count: 3, recurrence_anchor_at: draft.due_at, recurrence_end_at: null });
  for (const unit of ["seconds", "minutes", "hours", "days", "weeks", "months", "years"]) {
    assert.equal(normalizeTodoSchedule({ ...draft, recurrence_unit: unit }).recurrence_unit, unit);
  }
});

test("removing due or recurrence clears its entire metadata; continuous has no finite count", () => {
  for (const patch of [{ due_at: null }, { is_recurring: false }]) {
    const result = normalizeTodoSchedule({ ...draft, ...patch });
    assert.equal(result.is_recurring, false);
    for (const key of ["recurrence_unit", "recurrence_interval", "recurrence_mode", "recurrence_count", "recurrence_anchor_at", "recurrence_end_at"] as const) assert.equal(result[key], null);
  }
  assert.equal(normalizeTodoSchedule({ ...draft, recurrence_mode: "continuous" }).recurrence_count, null);
});

test("invalid recurrence, dates and zones fail before persistence", () => {
  for (const recurrence_interval of [0, -1, 1.5, NaN, Infinity]) assert.throws(() => normalizeTodoSchedule({ ...draft, recurrence_interval }));
  for (const recurrence_count of [0, -1, 1.5]) assert.throws(() => normalizeTodoSchedule({ ...draft, recurrence_count }));
  assert.throws(() => normalizeTodoSchedule({ ...draft, recurrence_unit: "fortnights" }));
  assert.throws(() => normalizeTodoSchedule({ ...draft, due_time_zone: "Invalid/Zone" }));
  assert.throws(() => normalizeTodoSchedule({ ...draft, due_at: "invalid" }));
});

test("local input handles leap dates, month ends, DST gaps/overlaps and half-hour zones", () => {
  const helper = new URL("../lib/todoSchedule.ts", import.meta.url).href;
  const cases = [
    ["America/Chicago", "2030-03-10T02:30", null],
    ["America/Chicago", "2030-03-10T03:30", "2030-03-10T08:30:00.000Z"],
    ["America/Chicago", "2030-11-03T01:30", "2030-11-03T06:30:00.000Z"],
    ["Asia/Kolkata", "2032-02-29T09:15", "2032-02-29T03:45:00.000Z"],
    ["UTC", "2030-02-29T09:00", null],
    ["UTC", "2030-04-31T09:00", null],
    ["UTC", "2030-01-31", "2030-01-31T09:00:00.000Z"],
  ];
  for (const [zone, value, expected] of cases) {
    const output = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e",
      `import { toDueDateISO } from ${JSON.stringify(helper)}; process.stdout.write(JSON.stringify(toDueDateISO(${JSON.stringify(value)})));`],
    { env: { ...process.env, TZ: zone! }, encoding: "utf8" });
    assert.equal(JSON.parse(output), expected, `${zone}: ${value}`);
  }
});
