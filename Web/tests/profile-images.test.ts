import assert from "node:assert/strict";
import test from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  canonicalProfileImagePath,
  createPrivateProfileImageCache,
  PrivateProfileImageCache,
  profileJPEG,
  savePrivateProfileImage,
  validateProfileImagePath,
} from "../lib/profileImages.ts";

const owner = "a1111111-1111-4111-8111-111111111111";
const peer = "b2222222-2222-4222-8222-222222222222";
const ownerPath = `${owner}/avatar.jpg`;
const peerPath = `${peer}/avatar.jpg`;
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9])], { type: "image/jpeg" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function imageCache(download: (path: string, viewerID: string, signal: AbortSignal) => Promise<Blob>, now?: () => number) {
  const revoked: string[] = [];
  let created = 0;
  const cache = new PrivateProfileImageCache({
    download, now,
    createURL: () => `blob:test-${++created}`,
    revokeURL: (url) => { revoked.push(url); },
  });
  cache.setAccount(owner);
  return { cache, revoked, created: () => created };
}

test("only the owner's exact lowercase UUID/avatar.jpg path is accepted", () => {
  assert.equal(canonicalProfileImagePath(owner.toUpperCase()), ownerPath);
  assert.equal(validateProfileImagePath(owner, ownerPath), ownerPath);
  assert.equal(validateProfileImagePath(peer, peerPath), peerPath);
  for (const path of [null, undefined, "", peerPath, ownerPath.toUpperCase(), `${owner}/../avatar.jpg`, `${owner}/avatar.png`, `${ownerPath}?v=1`, `/${ownerPath}`, `https://example.com/${ownerPath}`]) {
    assert.equal(validateProfileImagePath(owner, path), null);
  }
  assert.equal(canonicalProfileImagePath("not-a-uuid"), null);
});

test("Home, Account, and Profile share one downloaded image until it is invalidated", async () => {
  let downloads = 0;
  const { cache, revoked } = imageCache(async () => { downloads += 1; return jpeg(); });
  await Promise.all([cache.load(owner, owner, ownerPath), cache.load(owner, owner, ownerPath), cache.load(owner, owner, ownerPath)]);
  assert.equal(downloads, 1);
  assert.deepEqual(cache.read(owner, owner, ownerPath), { status: "ready", url: "blob:test-1" });
  cache.invalidate(owner);
  assert.deepEqual(revoked, ["blob:test-1"]);
  assert.equal(cache.read(owner, owner, ownerPath).url, null);
  await cache.load(owner, owner, ownerPath);
  assert.equal(downloads, 2);
  assert.equal(cache.read(owner, owner, ownerPath).url, "blob:test-2");
  cache.setAccount(null);
});

test("invalid owner paths and anonymous or mismatched viewers never start downloads", async () => {
  let downloads = 0;
  const { cache } = imageCache(async () => { downloads += 1; return jpeg(); });
  await cache.load(owner, owner, peerPath);
  await cache.load(peer, owner, ownerPath);
  cache.setAccount(null);
  await cache.load(owner, owner, ownerPath);
  assert.equal(downloads, 0);
});

test("collaborator bytes use the viewer's authenticated session and the member's path", async () => {
  const calls: { path: string; viewerID: string }[] = [];
  const { cache } = imageCache(async (path, viewerID) => { calls.push({ path, viewerID }); return jpeg(); });
  await cache.load(owner, peer, peerPath);
  assert.deepEqual(calls, [{ path: peerPath, viewerID: owner }]);
  assert.equal(cache.read(owner, peer, peerPath).status, "ready");
  cache.setAccount(null);
});

test("sign-out/account switching revokes URLs, aborts requests, and ignores late responses", async () => {
  const pending = deferred<Blob>();
  let signal: AbortSignal | null = null;
  const { cache, revoked, created } = imageCache(async (path, _viewer, nextSignal) => {
    if (path === peerPath) { signal = nextSignal; return pending.promise; }
    return jpeg();
  });
  await cache.load(owner, owner, ownerPath);
  const oldScope = cache.captureScope();
  const oldRequest = cache.load(owner, peer, peerPath);
  cache.setAccount(peer);
  assert.deepEqual(revoked, ["blob:test-1"]);
  assert.equal((signal as AbortSignal | null)?.aborted, true);
  assert.equal(cache.read(peer, owner, ownerPath).url, null);
  cache.setAccount(owner);
  assert.equal(cache.isCurrent(oldScope), false);
  pending.resolve(jpeg());
  await oldRequest;
  assert.equal(created(), 1);
  assert.equal(cache.read(owner, peer, peerPath).url, null);
  cache.setAccount(null);
});

test("a replaced image cannot be overwritten by an older in-flight download", async () => {
  const pending = deferred<Blob>();
  let calls = 0;
  const { cache, created } = imageCache(async () => ++calls === 1 ? pending.promise : jpeg());
  const oldRequest = cache.load(owner, owner, ownerPath);
  cache.invalidate(owner);
  await cache.load(owner, owner, ownerPath);
  pending.resolve(jpeg());
  await oldRequest;
  assert.equal(created(), 1);
  assert.equal(cache.read(owner, owner, ownerPath).url, "blob:test-1");
  cache.setAccount(null);
});

test("expired collaborator access drops old bytes when the next download is denied", async () => {
  let now = 0;
  let calls = 0;
  const { cache, revoked } = imageCache(async () => {
    if (++calls > 1) throw new Error("Access denied");
    return jpeg();
  }, () => now);
  await cache.load(owner, peer, peerPath);
  now = 60_001;
  await cache.load(owner, peer, peerPath);
  assert.deepEqual(revoked, ["blob:test-1"]);
  assert.deepEqual(cache.read(owner, peer, peerPath), { status: "error", url: null });
});

test("non-JPEG and oversized Storage responses never become renderable object URLs", async () => {
  const { cache, created } = imageCache(async () => new Blob(["<svg>not an avatar</svg>"], { type: "image/jpeg" }));
  await cache.load(owner, owner, ownerPath);
  assert.equal(cache.read(owner, owner, ownerPath).status, "error");
  assert.equal(created(), 0);
  await assert.rejects(profileJPEG(new Blob([new Uint8Array(5 * 1024 * 1024 + 1)])), /smaller than 5 MB/);
});

test("a stalled request times out and cannot publish bytes that arrive afterward", async () => {
  const pending = deferred<Blob>();
  let created = 0;
  const cache = new PrivateProfileImageCache({
    download: async () => pending.promise,
    requestTimeoutMs: 5,
    createURL: () => { created += 1; return "blob:late"; },
  });
  cache.setAccount(owner);
  await cache.load(owner, owner, ownerPath);
  assert.deepEqual(cache.read(owner, owner, ownerPath), { status: "error", url: null });
  pending.resolve(jpeg());
  await Promise.resolve();
  assert.equal(created, 0);
  cache.setAccount(null);
});

test("the installed SDK downloads through private Storage with the session bearer and no-store", async () => {
  let requests = 0;
  const client = createClient("https://storage-test.example", "sb_publishable_test", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      requests += 1;
      const url = new URL(String(input));
      assert.equal(url.pathname, `/storage/v1/object/profile-images/${peerPath}`);
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-session-token");
      assert.equal(init?.cache, "no-store");
      assert.ok(url.searchParams.has("cacheNonce"));
      return new Response(jpeg(), { status: 200 });
    } },
  });
  client.auth.getSession = async () => ({ data: { session: { user: { id: owner }, access_token: "test-session-token" } }, error: null }) as Awaited<ReturnType<typeof client.auth.getSession>>;
  const cache = createPrivateProfileImageCache(client);
  cache.setAccount(owner);
  await cache.load(owner, peer, peerPath);
  assert.equal(requests, 1);
  assert.equal(cache.read(owner, peer, peerPath).status, "ready");
  assert.match(cache.read(owner, peer, peerPath).url ?? "", /^blob:/);
  cache.setAccount(null);
});

test("the installed SDK's denied and missing-object responses fail closed", async () => {
  for (const status of [403, 404]) {
    let requests = 0;
    const client = createClient("https://storage-test.example", "sb_publishable_test", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: async () => {
        requests += 1;
        return new Response(JSON.stringify({ statusCode: `${status}`, error: "Unavailable", message: "Unavailable" }), { status, headers: { "content-type": "application/json" } });
      } },
    });
    client.auth.getSession = async () => ({ data: { session: { user: { id: owner }, access_token: "test-session-token" } }, error: null }) as Awaited<ReturnType<typeof client.auth.getSession>>;
    const cache = createPrivateProfileImageCache(client);
    cache.setAccount(owner);
    await cache.load(owner, peer, peerPath);
    assert.equal(requests, 1);
    assert.deepEqual(cache.read(owner, peer, peerPath), { status: "error", url: null });
    cache.setAccount(null);
  }
});

type ClientOptions = { uploadError?: boolean; metadataError?: boolean; afterUpload?: () => void; afterMetadata?: () => void; accountID?: string };
function uploadClient(options: ClientOptions = {}) {
  const calls: { bucket?: string; path?: string; upload?: unknown; metadata?: unknown; id?: string; selection?: string } = {};
  const profile = { id: owner, username: "test_user", avatar_path: ownerPath, account_setup_version: 2 };
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: options.accountID ?? owner } } }, error: null }) },
    storage: { from: (bucket: string) => ({ upload: async (path: string, _image: Blob, upload: unknown) => {
      Object.assign(calls, { bucket, path, upload });
      options.afterUpload?.();
      return { error: options.uploadError ? { message: "Rejected" } : null };
    } }) },
    from: (table: string) => {
      assert.equal(table, "profiles");
      return { update: (metadata: unknown) => {
        calls.metadata = metadata;
        return { eq: (column: string, id: string) => {
          assert.equal(column, "id"); calls.id = id;
          return { select: (selection: string) => {
            calls.selection = selection;
            return { single: async () => {
              options.afterMetadata?.();
              return { data: options.metadataError ? null : profile, error: options.metadataError ? { message: "Rejected" } : null };
            } };
          } };
        } };
      } };
    },
  } as unknown as SupabaseClient;
  return { client, calls, profile };
}

test("JPEG upsert writes only canonical path metadata and clears avatar_url", async () => {
  const { client, calls, profile } = uploadClient();
  assert.deepEqual(await savePrivateProfileImage(client, owner.toUpperCase(), jpeg(), () => true), profile);
  assert.equal(calls.bucket, "profile-images");
  assert.equal(calls.path, ownerPath);
  assert.equal(calls.id, owner);
  assert.deepEqual(calls.upload, { cacheControl: "0", contentType: "image/jpeg", upsert: true });
  assert.deepEqual(calls.metadata, { avatar_path: ownerPath, avatar_url: null });
  assert.doesNotMatch(calls.selection ?? "", /avatar_url/);
});

test("failed uploads never update profiles, while metadata failures explain partial success", async () => {
  const upload = uploadClient({ uploadError: true });
  await assert.rejects(savePrivateProfileImage(upload.client, owner, jpeg(), () => true), /could not be uploaded/);
  assert.equal(upload.calls.metadata, undefined);
  const metadata = uploadClient({ metadataError: true });
  await assert.rejects(savePrivateProfileImage(metadata.client, owner, jpeg(), () => true), /image uploaded, but your profile could not be updated/);
});

test("switching accounts during upload prevents a stale profile metadata update", async () => {
  let current = true;
  const { client, calls } = uploadClient({ afterUpload: () => { current = false; } });
  await assert.rejects(savePrivateProfileImage(client, owner, jpeg(), () => current), /account changed/);
  assert.equal(calls.metadata, undefined);
});

test("switching accounts while profile metadata is saving discards the old response", async () => {
  let current = true;
  const { client } = uploadClient({ afterMetadata: () => { current = false; } });
  await assert.rejects(savePrivateProfileImage(client, owner, jpeg(), () => current), /account changed/);
});

test("a mismatched session or invalid input cannot upload to another owner's folder", async () => {
  const { client, calls } = uploadClient({ accountID: peer });
  await assert.rejects(savePrivateProfileImage(client, owner, jpeg(), () => true), /account changed/);
  await assert.rejects(savePrivateProfileImage(client, "invalid", jpeg(), () => true), /Choose and crop/);
  await assert.rejects(savePrivateProfileImage(client, owner, new Blob(["png"], { type: "image/png" }), () => true), /Choose and crop/);
  assert.equal(calls.path, undefined);
});
