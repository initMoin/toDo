import type { RemoteSnapshot, Todo } from "./types.ts";

type ConfirmedTodoGraph = Pick<RemoteSnapshot, "nanoDos" | "tags" | "todoTags"> & { todo: Todo };

/** Presentation of an already-confirmed save, not a merge/conflict policy for remote writes. */
export function mergeConfirmedTodo(snapshot: RemoteSnapshot, saved: ConfirmedTodoGraph): RemoteSnapshot {
  const tagIDs = new Set(saved.tags.map(tag => tag.id));
  return {
    ...snapshot,
    todos: [saved.todo, ...snapshot.todos.filter(todo => todo.id !== saved.todo.id)],
    nanoDos: [...saved.nanoDos, ...snapshot.nanoDos.filter(nano => nano.todo_id !== saved.todo.id)],
    tags: [...saved.tags, ...snapshot.tags.filter(tag => !tagIDs.has(tag.id))],
    todoTags: [...saved.todoTags, ...snapshot.todoTags.filter(link => link.todo_id !== saved.todo.id)],
  };
}
