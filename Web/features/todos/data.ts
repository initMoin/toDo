import { supabase } from "@/lib/supabase";
import { normalizeTodoSchedule } from "@/lib/todoSchedule";
import { validateProfileImagePath } from "@/lib/profileImages";
import { beginTaskSyncCheck } from "@/lib/webRefresh";
import type {
  Collab,
  CollabInvitation,
  CollabInvitationDetails,
  CollabAccess,
  CollabMemberProfile,
  Entitlement,
  NanoDo,
  RemoteSnapshot,
  Tag,
  Todo,
  TodoEditorDraft,
  TodoPresentation,
  TodoTag,
} from "@/lib/types";
export { hasWebDataAccess, hasWebPlusAccess, resolveWebEntitlementState } from "@/lib/webEntitlements";
export type { WebEntitlementState } from "@/lib/webEntitlements";

const TODO_COLUMNS = [
  "id",
  "user_id",
  "collab_id",
  "task",
  "notes",
  "is_done",
  "due_at",
  "due_time_zone",
  "completed_at",
  "lifecycle_state",
  "reminder_intent",
  "is_recurring",
  "recurrence_unit",
  "recurrence_interval",
  "recurrence_mode",
  "recurrence_count",
  "recurrence_anchor_at",
  "recurrence_end_at",
  "complete_when_all_nanodos_done",
  "sort_position",
  "trashed_at",
  "created_at",
  "updated_at",
].join(",");

export type TodoCompletionPatch = Pick<Todo, "is_done" | "completed_at" | "lifecycle_state">;

export type TodoSaveResult = {
  todo: Todo;
  nanoDos: NanoDo[];
  tags: Tag[];
  todoTags: TodoTag[];
  collabName: string | null;
};

export class TodoSaveError extends Error {
  readonly parentSaved = true;

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TodoSaveError";
  }
}

export function todoCompletionPatch(
  isDone: boolean,
  completedAt = new Date().toISOString(),
): TodoCompletionPatch {
  return {
    is_done: isDone,
    completed_at: isDone ? completedAt : null,
    lifecycle_state: isDone ? "done" : "active",
  };
}

export async function loadEntitlements(): Promise<Entitlement[]> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { data, error } = await supabase
    .from("current_account_entitlements")
    .select(
      "account_id,entitlement_key,status,access_mode,expires_at,web_read_only_until,source_kind,source_product_id,updated_at",
    )
    .order("updated_at", { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []) as Entitlement[];
}


type SnapshotPage = { data: unknown[] | null; error: unknown };
type SnapshotQuery = PromiseLike<SnapshotPage> & {
  range(from: number, to: number): PromiseLike<SnapshotPage>;
};

async function readSnapshotRows(query: SnapshotQuery, includeAllRows: boolean): Promise<SnapshotPage> {
  if (!includeAllRows) return query;

  const pageSize = 1000;
  const data: unknown[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await query.range(offset, offset + pageSize - 1);
    if (page.error) return page;
    const rows = page.data ?? [];
    data.push(...rows);
    if (rows.length < pageSize) return { data, error: null };
  }
}

export async function loadRemoteSnapshot({ includeAllRows = false } = {}): Promise<RemoteSnapshot> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const finishSyncCheck = beginTaskSyncCheck();
  let succeeded = false;
  try {
    const [todosResult, nanoDosResult, tagsResult, todoTagsResult] =
      await Promise.all([
        readSnapshotRows(supabase
          .from("todos")
          .select(TODO_COLUMNS)
          .order("sort_position", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false })
          .order("id"), includeAllRows),
        readSnapshotRows(supabase
          .from("nanodos")
          .select("id,todo_id,user_id,task,is_done,tag_id,due_at,created_at,updated_at")
          .order("created_at", { ascending: true })
          .order("id"), includeAllRows),
        readSnapshotRows(supabase
          .from("tags")
          .select("id,user_id,name,is_default,created_at,updated_at")
          .order("name", { ascending: true })
          .order("id"), includeAllRows),
        readSnapshotRows(supabase
          .from("todo_tags")
          .select("todo_id,tag_id,created_at")
          .order("todo_id")
          .order("tag_id"), includeAllRows),
      ]);

    const requiredResults = [
      todosResult,
      nanoDosResult,
      tagsResult,
      todoTagsResult,
    ];
    const firstError = requiredResults.find((result) => result.error)?.error;
    if (firstError) {
      throw firstError;
    }

    let collabs: Collab[] = [];
    const collabsResult = await supabase
      .from("collabs")
      .select("id,name,owner_user_id")
      .order("name", { ascending: true });
    if (!collabsResult.error) {
      collabs = (collabsResult.data ?? []) as Collab[];
    }

    succeeded = true;
    return {
      todos: (todosResult.data ?? []) as unknown as Todo[],
      nanoDos: (nanoDosResult.data ?? []) as NanoDo[],
      tags: (tagsResult.data ?? []) as Tag[],
      todoTags: (todoTagsResult.data ?? []) as TodoTag[],
      collabs,
    };
  } finally {
    finishSyncCheck(succeeded);
  }
}

export async function loadCollabs(): Promise<Collab[]> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { data, error } = await supabase
    .from("collabs")
    .select("id,name,owner_user_id")
    .order("name", { ascending: true });

  if (error) {
    throw error;
  }

  return (data ?? []) as Collab[];
}

export async function createCollab(name: string, ownerUserID: string): Promise<Collab> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const normalizedName = name.trim();
  if (!normalizedName) {
    throw new Error("Give this Collab a name.");
  }

  const collabID = crypto.randomUUID();
  const { error } = await supabase
    .from("collabs")
    .insert({ id: collabID, name: normalizedName, owner_user_id: ownerUserID });
  if (error) throw error;
  const { data, error: readError } = await supabase
    .from("collabs")
    .select("id,name,owner_user_id")
    .eq("id", collabID)
    .eq("owner_user_id", ownerUserID)
    .single();

  if (readError || !data) {
    throw new Error("The Collab was created but could not be reloaded. Reload this view before trying again.");
  }

  return data as Collab;
}

export async function updateCollab(collabID: string, name: string): Promise<Collab> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Give this Collab a name.");
  const { data, error } = await supabase
    .from("collabs")
    .update({ name: normalizedName })
    .eq("id", collabID)
    .select("id,name,owner_user_id")
    .single();
  if (error) throw error;
  if (!data) throw new Error("The Collab could not be renamed.");
  return data as Collab;
}

export async function deleteCollab(collabID: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { error } = await supabase.from("collabs").delete().eq("id", collabID);
  if (error) throw error;
}

export async function loadCollabMembers(collabID: string): Promise<CollabMemberProfile[]> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { data, error } = await supabase.rpc("collab_user_profiles_for_collab", {
    target_collab_id: collabID,
    result_limit: 100,
    result_offset: 0,
  });
  if (error) throw error;
  return ((data ?? []) as CollabMemberProfile[]).map((member) => ({
    user_id: member.user_id,
    username: member.username,
    display_name: member.display_name,
    avatar_path: validateProfileImagePath(member.user_id, member.avatar_path),
    role: member.role,
    collab_id: member.collab_id,
    collab_name: member.collab_name,
  }));
}

export async function loadCollabInvitations(): Promise<CollabInvitation[]> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { data, error } = await supabase
    .from("collab_invitations")
    .select("id,collab_id,inviter_user_id,invitee_email,invitee_user_id,role,status,created_at,updated_at,expires_at,responded_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as CollabInvitation[];
}

export async function loadCollabInvitationDetails(invitationID: string): Promise<CollabInvitationDetails> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { data, error } = await supabase.rpc("collab_invitation_details", {
    target_invitation_id: invitationID,
  });
  if (error) throw error;
  const detail = Array.isArray(data) ? data[0] : data;
  if (!detail) throw new Error("Invitation not found.");
  return detail as CollabInvitationDetails;
}

export async function loadCollaborationAccess(): Promise<CollabAccess> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { data, error } = await supabase.rpc("current_collaboration_access");
  if (error) throw error;
  const access = Array.isArray(data) ? data[0] : data;
  if (!access) throw new Error("Collaboration access could not be loaded.");
  return access as CollabAccess;
}

export async function sendCollabInvitation(collabID: string, email: string): Promise<CollabInvitation> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { data, error } = await supabase.rpc("send_collab_invitation", {
    target_collab_id: collabID,
    target_email: email.trim().toLowerCase(),
  });
  if (error) throw error;
  if (!data) throw new Error("The invitation could not be sent.");
  return data as CollabInvitation;
}

export async function acceptCollabInvitation(invitationID: string): Promise<CollabInvitation> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { data, error } = await supabase.rpc("accept_collab_invitation", { target_invitation_id: invitationID });
  if (error) throw error;
  if (!data) throw new Error("The invitation could not be accepted.");
  return data as CollabInvitation;
}

export async function declineCollabInvitation(invitationID: string): Promise<CollabInvitation> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { data, error } = await supabase.rpc("decline_collab_invitation", { target_invitation_id: invitationID });
  if (error) throw error;
  if (!data) throw new Error("The invitation could not be declined.");
  return data as CollabInvitation;
}

export async function cancelCollabInvitation(invitationID: string): Promise<CollabInvitation> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { data, error } = await supabase.rpc("cancel_collab_invitation", { target_invitation_id: invitationID });
  if (error) throw error;
  if (!data) throw new Error("The invitation could not be cancelled.");
  return data as CollabInvitation;
}

export async function removeCollabUser(collabID: string, userID: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { error } = await supabase.rpc("remove_collab_user", {
    target_collab_id: collabID,
    target_user_id: userID,
  });
  if (error) throw error;
}

export async function leaveCollab(collabID: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }
  const { error } = await supabase
    .from("collab_users")
    .delete()
    .eq("collab_id", collabID);
  if (error) throw error;
}

export async function updateTodoCompletion(todoId: string, isDone: boolean): Promise<Todo> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { data, error } = await supabase
    .from("todos")
    .update(todoCompletionPatch(isDone))
    .eq("id", todoId)
    .select(TODO_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  if (!data) {
    throw new Error("The toDō could not be updated.");
  }

  return data as unknown as Todo;
}

export type TodoLifecycleState = "active" | "done" | "archived" | "trashed";

export async function updateTodoLifecycle(todoId: string, lifecycleState: TodoLifecycleState): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const isDone = lifecycleState === "done";
  const { error } = await supabase
    .from("todos")
    .update({
      is_done: isDone,
      completed_at: isDone ? new Date().toISOString() : null,
      lifecycle_state: lifecycleState,
      trashed_at: lifecycleState === "trashed" ? new Date().toISOString() : null,
    })
    .eq("id", todoId);

  if (error) throw error;
}

export async function deleteTodoPermanently(todoId: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { error } = await supabase.from("todos").delete().eq("id", todoId);
  if (error) throw error;
}

export async function deleteTodosForUser(userID: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { error } = await supabase.from("todos").delete().eq("user_id", userID);
  if (error) throw error;
}

export async function createTag(name: string, userID: string): Promise<Tag> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Give this tag a name.");

  const tagID = crypto.randomUUID();
  const { error } = await supabase
    .from("tags")
    .insert({ id: tagID, name: normalizedName, user_id: userID, is_default: false });
  if (error) throw error;
  const { data, error: readError } = await supabase
    .from("tags")
    .select("id,user_id,name,is_default,created_at,updated_at")
    .eq("id", tagID)
    .eq("user_id", userID)
    .single();

  if (readError || !data) throw new Error("The tag was created but could not be reloaded. Reload this view before trying again.");
  return data as Tag;
}

export async function deleteTag(tagID: string): Promise<void> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const { error } = await supabase.from("tags").delete().eq("id", tagID);
  if (error) throw error;
}

export async function createTodo(
  draft: TodoEditorDraft | string,
  userID: string,
): Promise<TodoSaveResult> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const normalizedDraft = typeof draft === "string"
    ? defaultTodoDraft(draft)
    : normalizeTodoDraft(draft);
  const todoID = crypto.randomUUID();

  // The SELECT policy resolves access through the persisted row. A separate
  // read gives it visibility of the insert without changing authorization.
  const { error } = await supabase
    .from("todos")
    .insert({
      id: todoID,
      user_id: userID,
      task: normalizedDraft.task,
      notes: normalizedDraft.notes,
      is_done: false,
      lifecycle_state: "active",
      reminder_intent: normalizedDraft.reminder_intent,
      ...normalizeTodoSchedule(normalizedDraft),
      complete_when_all_nanodos_done: normalizedDraft.complete_when_all_nanodos_done,
      collab_id: normalizedDraft.collab_id,
    });

  if (error) {
    throw error;
  }

  const { data, error: readError } = await supabase.from("todos")
    .select(TODO_COLUMNS)
    .eq("id", todoID)
    .eq("user_id", userID)
    .single();
  if (readError || !data) {
    throw asPartialTodoSaveError(readError ?? new Error("The saved toDō could not be reloaded."));
  }

  try {
    return await saveTodoRelations(data as unknown as Todo, normalizedDraft);
  } catch (relationError) {
    throw asPartialTodoSaveError(relationError);
  }
}

export async function updateTodoDetails(
  todoID: string,
  draft: TodoEditorDraft,
): Promise<TodoSaveResult> {
  if (!supabase) {
    throw new Error("Supabase is not configured for this local Web build.");
  }

  const normalizedDraft = normalizeTodoDraft(draft);
  const { data, error } = await supabase
    .from("todos")
    .update({
      task: normalizedDraft.task,
      notes: normalizedDraft.notes,
      reminder_intent: normalizedDraft.reminder_intent,
      ...normalizeTodoSchedule(normalizedDraft),
      complete_when_all_nanodos_done: normalizedDraft.complete_when_all_nanodos_done,
      collab_id: normalizedDraft.collab_id,
    })
    .eq("id", todoID)
    .select(TODO_COLUMNS)
    .single();

  if (error) throw error;
  if (!data) throw new Error("The toDō could not be updated.");

  try {
    return await saveTodoRelations(data as unknown as Todo, normalizedDraft);
  } catch (relationError) {
    throw asPartialTodoSaveError(relationError);
  }
}

function asPartialTodoSaveError(error: unknown): TodoSaveError {
  if (error instanceof TodoSaveError) return error;
  const detail = error instanceof Error ? error.message : "The detail records could not be saved.";
  return new TodoSaveError(
    `The toDō text was saved, but its details could not finish syncing (${detail}). Reload this view before trying again.`,
    { cause: error },
  );
}

async function saveTodoRelations(todo: Todo, draft: TodoEditorDraft): Promise<TodoSaveResult> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");

  const tags = await resolveTags(draft.tags, todo.user_id);
  const { error: deleteTagError } = await supabase.from("todo_tags").delete().eq("todo_id", todo.id);
  if (deleteTagError) throw deleteTagError;

  const todoTags = tags.length
    ? tags.map((tag) => ({ todo_id: todo.id, tag_id: tag.id }))
    : [];
  if (todoTags.length) {
    const { error } = await supabase.from("todo_tags").insert(todoTags);
    if (error) throw error;
  }

  const { error: deleteNanoDoError } = await supabase.from("nanodos").delete().eq("todo_id", todo.id);
  if (deleteNanoDoError) throw deleteNanoDoError;

  const nanoDoDrafts = draft.nanoDos.filter((nanoDo) => nanoDo.task.trim());
  const { data: nanoDos, error: nanoDoError } = nanoDoDrafts.length
    ? await supabase
      .from("nanodos")
      .insert(nanoDoDrafts.map((nanoDo) => ({
        todo_id: todo.id,
        user_id: todo.user_id,
        task: nanoDo.task.trim(),
        is_done: nanoDo.is_done,
        due_at: nanoDo.due_at,
      })))
      .select("id,todo_id,user_id,task,is_done,tag_id,due_at,created_at,updated_at")
    : { data: [], error: null };
  if (nanoDoError) throw nanoDoError;

  let collabName: string | null = null;
  if (todo.collab_id) {
    const collabResult = await supabase
      .from("collabs")
      .select("name")
      .eq("id", todo.collab_id)
      .maybeSingle();
    if (!collabResult.error) collabName = collabResult.data?.name ?? "Collab";
  }

  return {
    todo,
    nanoDos: (nanoDos ?? []) as NanoDo[],
    tags,
    todoTags,
    collabName,
  };
}

async function resolveTags(names: string[], userID: string): Promise<Tag[]> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");

  const normalizedNames = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
  if (!normalizedNames.length) return [];

  const { data: existing, error } = await supabase
    .from("tags")
    .select("id,user_id,name,is_default,created_at,updated_at");
  if (error) throw error;

  const tags = (existing ?? []) as Tag[];
  const resolved: Tag[] = [];
  for (const name of normalizedNames) {
    const existingTag = tags.find((tag) => tag.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (existingTag) {
      resolved.push(existingTag);
      continue;
    }
    resolved.push(await createTag(name, userID));
  }
  return resolved;
}

function defaultTodoDraft(task: string): TodoEditorDraft {
  return {
    task,
    notes: "",
    due_at: null,
    reminder_intent: "soft",
    is_recurring: false,
    recurrence_unit: null,
    recurrence_interval: null,
    recurrence_mode: null,
    recurrence_count: null,
    collab_id: null,
    tags: [],
    nanoDos: [],
    complete_when_all_nanodos_done: false,
  };
}

function normalizeTodoDraft(draft: TodoEditorDraft): TodoEditorDraft {
  const task = draft.task.trim();
  if (!task) throw new Error("Give this toDō a task.");

  return {
    ...draft,
    task,
    notes: draft.notes.trim(),
    reminder_intent: draft.due_at ? draft.reminder_intent : "soft",
    ...normalizeTodoSchedule(draft),
    tags: [...new Set(draft.tags.map((tag) => tag.trim()).filter(Boolean))],
    nanoDos: draft.nanoDos.map((nanoDo) => ({
      ...nanoDo,
      task: nanoDo.task.trim(),
      due_at: nanoDo.due_at || null,
    })),
  };
}

export function isVisibleActiveTodo(todo: Todo) {
  return (
    !todo.is_done &&
    !["archived", "trashed"].includes(todo.lifecycle_state ?? "active")
  );
}

export function isTodoOverdue(todo: Pick<Todo, "due_at">, now = Date.now()) {
  return Boolean(todo.due_at && new Date(todo.due_at).getTime() < now);
}

export function isTodoDueSoon(
  todo: Pick<Todo, "due_at">,
  now = Date.now(),
  horizonDays = 7,
) {
  if (!todo.due_at || isTodoOverdue(todo, now)) return false;
  const dueAt = new Date(todo.due_at).getTime();
  return dueAt <= now + horizonDays * 24 * 60 * 60 * 1000;
}

export function isTodoTimeSensitive(todo: Pick<Todo, "reminder_intent">) {
  return todo.reminder_intent === "timeSensitive" || todo.reminder_intent === "time_sensitive";
}

export function presentTodo(
  todo: Todo,
  snapshot: RemoteSnapshot,
): TodoPresentation {
  const tagIDs = new Set(
    snapshot.todoTags
      .filter((relation) => relation.todo_id === todo.id)
      .map((relation) => relation.tag_id),
  );

  return {
    ...todo,
    nanoDos: snapshot.nanoDos.filter((nanoDo) => nanoDo.todo_id === todo.id),
    tags: snapshot.tags.filter((tag) => tagIDs.has(tag.id)),
    collabName:
      snapshot.collabs.find((collab) => collab.id === todo.collab_id)?.name ??
      (todo.collab_id ? "Collab" : null),
  };
}
