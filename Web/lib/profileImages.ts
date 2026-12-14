import type { SupabaseClient } from "@supabase/supabase-js";

export const PROFILE_IMAGE_BUCKET = "profile-images";
export const PROFILE_FIELDS = "id, username, avatar_path, account_setup_version";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CACHE_LIFETIME_MS = 60_000;
const EMPTY_IMAGE: ProfileImageState = { status: "idle", url: null };

export type ProfileRecord = {
  id: string;
  username: string | null;
  avatar_path: string | null;
  account_setup_version: number | null;
};
export type ProfileImageState = {
  status: "idle" | "loading" | "ready" | "error";
  url: string | null;
};
export type ProfileImageScope = { accountID: string; generation: number };

export function canonicalProfileImagePath(ownerID: string): string | null {
  if (typeof ownerID !== "string") return null;
  const id = ownerID.toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
    ? `${id}/avatar.jpg`
    : null;
}

export function validateProfileImagePath(ownerID: string, path: unknown): string | null {
  const canonical = canonicalProfileImagePath(ownerID);
  return canonical && typeof path === "string" && path === canonical ? canonical : null;
}

export async function profileJPEG(image: Blob): Promise<Blob> {
  if (image.size < 3 || image.size > MAX_IMAGE_BYTES) {
    throw new Error("Choose a JPEG image smaller than 5 MB.");
  }
  const signature = new Uint8Array(await image.slice(0, 3).arrayBuffer());
  if (signature[0] !== 0xff || signature[1] !== 0xd8 || signature[2] !== 0xff) {
    throw new Error("The profile image is not a JPEG.");
  }
  return image.type === "image/jpeg" ? image : new Blob([image], { type: "image/jpeg" });
}

type CacheEntry = {
  state: ProfileImageState;
  expiresAt: number;
  controller: AbortController;
  promise: Promise<ProfileImageState> | null;
};
type CacheOptions = {
  download: (path: string, viewerID: string, signal: AbortSignal) => Promise<Blob>;
  createURL?: (image: Blob) => string;
  revokeURL?: (url: string) => void;
  now?: () => number;
  requestTimeoutMs?: number;
};

/** Private bytes exist only in memory for the currently signed-in account. */
export class PrivateProfileImageCache {
  private accountID: string | null = null;
  private generation = 0;
  private revision = 0;
  private entries = new Map<string, CacheEntry>();
  private listeners = new Set<() => void>();
  private options: CacheOptions;

  constructor(options: CacheOptions) {
    this.options = options;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.revision;
  getServerSnapshot = () => 0;

  setAccount(accountID: string | null) {
    const next = accountID && canonicalProfileImagePath(accountID) ? accountID.toLowerCase() : null;
    if (next === this.accountID) return;
    this.accountID = next;
    this.generation += 1;
    this.invalidate();
  }

  captureScope(): ProfileImageScope | null {
    return this.accountID ? { accountID: this.accountID, generation: this.generation } : null;
  }

  isCurrent(scope: ProfileImageScope | null): boolean {
    return Boolean(scope && scope.accountID === this.accountID && scope.generation === this.generation);
  }

  read(viewerID: string, ownerID: string, path: unknown): ProfileImageState {
    const key = validateProfileImagePath(ownerID, path);
    if (!key || viewerID.toLowerCase() !== this.accountID) return EMPTY_IMAGE;
    return this.entries.get(key)?.state ?? EMPTY_IMAGE;
  }

  invalidate(ownerID?: string) {
    const key = ownerID ? canonicalProfileImagePath(ownerID) : null;
    for (const [path, entry] of this.entries) {
      if (ownerID && path !== key) continue;
      this.disposeEntry(entry);
      this.entries.delete(path);
    }
    this.emit();
  }

  load(viewerID: string, ownerID: string, path: unknown): Promise<ProfileImageState> {
    const key = validateProfileImagePath(ownerID, path);
    const scope = this.captureScope();
    if (!key || !scope || viewerID.toLowerCase() !== scope.accountID) return Promise.resolve(EMPTY_IMAGE);
    const existing = this.entries.get(key);
    if (existing?.state.status === "loading") return existing.promise ?? Promise.resolve(existing.state);
    if (existing && existing.expiresAt > this.now()) return Promise.resolve(existing.state);
    if (existing) this.disposeEntry(existing);
    // Bound session memory without retaining downloaded images on disk.
    if (!existing && this.entries.size >= 128) {
      const oldest = this.entries.entries().next().value as [string, CacheEntry] | undefined;
      if (oldest) { this.disposeEntry(oldest[1]); this.entries.delete(oldest[0]); }
    }
    const entry: CacheEntry = {
      state: { status: "loading", url: null },
      expiresAt: 0,
      controller: new AbortController(),
      promise: null,
    };
    this.entries.set(key, entry);
    entry.promise = this.download(key, scope, entry);
    this.emit();
    return entry.promise;
  }

  private async download(path: string, scope: ProfileImageScope, entry: CacheEntry): Promise<ProfileImageState> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const isCurrent = () => this.isCurrent(scope) && this.entries.get(path) === entry;
    try {
      const bytes = await Promise.race([
        this.options.download(path, scope.accountID, entry.controller.signal),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            entry.controller.abort();
            reject(new Error("The profile image request timed out."));
          }, this.options.requestTimeoutMs ?? 8_000);
        }),
      ]);
      const image = await profileJPEG(bytes);
      if (!isCurrent()) return EMPTY_IMAGE;
      if (entry.controller.signal.aborted) throw new Error("The image request was cancelled.");
      const url = (this.options.createURL ?? URL.createObjectURL)(image);
      entry.state = { status: "ready", url };
    } catch {
      if (!isCurrent()) return EMPTY_IMAGE;
      // Denials, missing objects, expired sessions, and invalid bytes never fall
      // back to public or signed URLs. No network error payload is logged.
      entry.state = { status: "error", url: null };
    } finally {
      clearTimeout(timeout);
    }
    if (!isCurrent()) return EMPTY_IMAGE;
    entry.expiresAt = this.now() + CACHE_LIFETIME_MS;
    this.emit();
    return entry.state;
  }

  private now() { return (this.options.now ?? Date.now)(); }
  private disposeEntry(entry: CacheEntry) {
    entry.controller.abort();
    if (entry.state.url) (this.options.revokeURL ?? URL.revokeObjectURL)(entry.state.url);
  }
  private emit() {
    this.revision += 1;
    for (const listener of this.listeners) listener();
  }
}

export function createPrivateProfileImageCache(client: SupabaseClient | null) {
  return new PrivateProfileImageCache({
    download: async (path, viewerID, signal) => {
      if (!client) throw new Error("Storage is unavailable.");
      await requireProfileImageSession(client, viewerID, () => !signal.aborted);
      const { data, error } = await client.storage.from(PROFILE_IMAGE_BUCKET).download(
        path,
        { cacheNonce: `${Date.now()}` },
        { cache: "no-store", signal },
      );
      if (error || !data) throw new Error("The profile image could not be loaded.");
      return data;
    },
  });
}

async function requireProfileImageSession(client: SupabaseClient, accountID: string, isCurrent: () => boolean) {
  if (!isCurrent()) throw new Error("The signed-in account changed. Try again.");
  const { data, error } = await client.auth.getSession();
  if (error || data.session?.user.id.toLowerCase() !== accountID.toLowerCase() || !isCurrent()) {
    throw new Error("The signed-in account changed. Try again.");
  }
}

/** Input is the normalized JPEG produced by the existing browser cropper. */
export async function savePrivateProfileImage(
  client: SupabaseClient,
  accountID: string,
  image: Blob,
  isCurrent: () => boolean,
): Promise<ProfileRecord> {
  const path = canonicalProfileImagePath(accountID);
  if (!path || image.type !== "image/jpeg") throw new Error("Choose and crop a JPEG profile image.");
  const jpeg = await profileJPEG(image);
  await requireProfileImageSession(client, accountID, isCurrent);
  const { error: uploadError } = await client.storage.from(PROFILE_IMAGE_BUCKET).upload(path, jpeg, {
    cacheControl: "0",
    contentType: "image/jpeg",
    upsert: true,
  });
  if (uploadError) throw new Error("Your profile image could not be uploaded. Try again.");
  await requireProfileImageSession(client, accountID, isCurrent);
  const { data, error } = await client.from("profiles")
    .update({ avatar_path: path, avatar_url: null })
    .eq("id", accountID.toLowerCase())
    .select(PROFILE_FIELDS)
    .single<ProfileRecord>();
  if (error || !data) {
    throw new Error("The image uploaded, but your profile could not be updated. Try saving again.");
  }
  await requireProfileImageSession(client, accountID, isCurrent);
  if (data.id.toLowerCase() !== accountID.toLowerCase() || validateProfileImagePath(data.id, data.avatar_path) !== path) {
    throw new Error("Your profile image could not be confirmed. Refresh your account and try again.");
  }
  return data;
}
