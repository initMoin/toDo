import assert from "node:assert/strict";
import test from "node:test";
import { mergeConfirmedTodo } from "../lib/mergeConfirmedTodo.ts";
import type { RemoteSnapshot, Todo } from "../lib/types.ts";

const todo = { id: "saved", user_id: "owner", task: "moin.shift() confirmed" } as Todo;
const empty = (): RemoteSnapshot => ({ todos: [], nanoDos: [], tags: [], todoTags: [], collabs: [] });
const saved = () => ({ todo, nanoDos: [{ id: "nano", todo_id: todo.id, user_id: "owner", task: "moin.shift() child", is_done: false, tag_id: null, due_at: null, created_at: null, updated_at: null }], tags: [{ id: "tag", user_id: "owner", name: "moin.shift()" }], todoTags: [{ todo_id: todo.id, tag_id: "tag" }] });

test("confirmed save presentation is idempotent when refresh already contains its complete graph", () => {
  const first = mergeConfirmedTodo(empty(), saved());
  assert.deepEqual(mergeConfirmedTodo(first, saved()), first);
  assert.equal(first.todos.length, 1);
  assert.equal(first.nanoDos.length, 1);
  assert.equal(first.todoTags.length, 1);
});

test("a confirmed graph replaces its partial refreshed relations while preserving unrelated data", () => {
  const graph = saved();
  const other = { ...todo, id: "other" };
  const snapshot = { ...empty(), todos: [todo, other], nanoDos: [{ ...graph.nanoDos[0], id: "old" }, { ...graph.nanoDos[0], id: "unrelated", todo_id: "other" }], tags: [{ ...graph.tags[0], name: "old" }, { ...graph.tags[0], id: "other-tag" }], todoTags: [{ todo_id: todo.id, tag_id: "old-tag" }, { todo_id: "other", tag_id: "other-tag" }], collabs: [{ id: "collab", name: "moin.shift()" }] };
  const result = mergeConfirmedTodo(snapshot, graph);
  assert.deepEqual(result.todos, [todo, other]);
  assert.deepEqual(result.nanoDos.map(item => item.id), ["nano", "unrelated"]);
  assert.deepEqual(result.todoTags, [graph.todoTags[0], snapshot.todoTags[1]]);
  assert.deepEqual(result.tags, [graph.tags[0], snapshot.tags[1]]);
  assert.equal(result.collabs, snapshot.collabs);
  assert.equal(snapshot.nanoDos[0].id, "old", "input must not be mutated");
});

test("an attribute-free confirmed save clears only that task's stale relations", () => {
  const snapshot = mergeConfirmedTodo(empty(), saved());
  const result = mergeConfirmedTodo(snapshot, { todo, nanoDos: [], tags: [], todoTags: [] });
  assert.equal(result.todos.length, 1);
  assert.deepEqual(result.nanoDos, []);
  assert.deepEqual(result.todoTags, []);
  assert.deepEqual(result.tags, snapshot.tags, "shared tag definitions are not deleted");
});
