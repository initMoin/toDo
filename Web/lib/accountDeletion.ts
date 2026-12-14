type DeletionClient = {
  auth: { getSession: () => Promise<{ data: { session: { user: { id: string } } | null }; error: unknown }> };
  functions: { invoke: (name: string, options: { body: object }) => Promise<{ data: unknown; error: unknown }> };
};

export function accountDeletionConfirmed(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const result = value as Record<string, unknown>;
  return result.deleted === true && result.error == null && result.pending !== true;
}

/** No automatic destructive retries. Only an explicit server result completes. */
export async function deleteWebAccount(
  client: DeletionClient,
  ownerID: string,
  isCurrent: () => boolean,
): Promise<boolean> {
  if (!isCurrent()) return false;
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (!isCurrent()) return false;
  if (sessionError || sessionData.session?.user.id.toLowerCase() !== ownerID.toLowerCase()) {
    throw new Error("Sign in to this account before deleting it.");
  }
  let result: { data: unknown; error: unknown };
  try { result = await client.functions.invoke("delete-account", { body: {} }); }
  catch {
    if (!isCurrent()) return false;
    throw new Error("Account deletion could not be confirmed. Check before trying again.");
  }
  if (!isCurrent()) return false;
  if (result.error || !accountDeletionConfirmed(result.data)) {
    throw new Error("Account deletion could not be confirmed. Check before trying again.");
  }
  return true;
}
