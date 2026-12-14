import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { mockRealtime } from "./realtimeMock";
import { privateUploadFixture } from "./privateUploadFixture";

const uploadFixtures = new WeakMap<Page, Awaited<ReturnType<typeof privateUploadFixture>>>();
test.afterEach(async ({ page }) => {
  const fixture = uploadFixtures.get(page);
  if (!fixture) return;
  try { expect(fixture.errors).toEqual([]); } finally { await fixture.close(); }
});

const owner = "a1111111-1111-4111-8111-111111111111";
const peer = "b2222222-2222-4222-8222-222222222222";
const ownerPath = `${owner}/avatar.jpg`;

function sessionFor(id: string) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const user = { id, aud: "authenticated", role: "authenticated", email: id === owner ? "owner@example.test" : "peer@example.test", email_confirmed_at: "2026-01-01T00:00:00Z", factors: [], app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: "2026-01-01T00:00:00Z" };
  const payload = Buffer.from(JSON.stringify({ sub: id, role: "authenticated", exp: expires, aal: "aal2", amr: [{ method: "totp", timestamp: expires - 3600 }] })).toString("base64url");
  return { access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.test-signature`, refresh_token: "local-mock-token", expires_at: expires, expires_in: 3600, token_type: "bearer", user };
}

async function mockStorage(page: Page, denied = false, delayOwnerUpload = false) {
  let session = sessionFor(owner);
  const initialBytes = await readFile(new URL("../../public/brand/brand-plus-reference.jpg", import.meta.url));
  const images = new Map([[owner, initialBytes]]);
  const paths = new Map([[owner, ownerPath]]);
  const storageRequests: string[] = [];
  const metadata: Record<string, unknown>[] = [];
  const metadataOwners: string[] = [];
  const uploadOwners: string[] = [];
  const completedUploads: string[] = [];
  let statusBody: unknown = { locked: false, state: "none" };
  let statusHTTP = 200;
  let releaseOwnerUpload!: () => void;
  const ownerUploadGate = new Promise<void>((resolve) => { releaseOwnerUpload = resolve; });
  const wire = await privateUploadFixture(page, async ({ path: requestPath, headers, form }) => {
    const imageOwnerID = session.user.id;
    const path = `${imageOwnerID}/avatar.jpg`;
    storageRequests.push(requestPath);
    expect(requestPath).toBe(`/storage/v1/object/profile-images/${path}`);
    expect(headers.get("authorization")).toBe(`Bearer ${session.access_token}`);
    expect(headers.get("x-upsert")).toBe("true");
    uploadOwners.push(imageOwnerID);
    let hasJPEG = false;
    for (const value of form.values()) {
      if (typeof value === "string") continue;
      expect(value.type).toBe("image/jpeg");
      expect(value.size).toBeGreaterThan(2);
      images.set(imageOwnerID, Buffer.from(await value.arrayBuffer()));
      hasJPEG = true;
    }
    expect(hasJPEG, "The actual multipart request must include JPEG bytes").toBe(true);
    if (delayOwnerUpload && imageOwnerID === owner) await ownerUploadGate;
    completedUploads.push(imageOwnerID);
    return { Key: `profile-images/${path}`, Id: imageOwnerID };
  });
  uploadFixtures.set(page, wire);
  await page.addInitScript((fixture) => {
    localStorage.setItem("sb-profile-storage-test-auth-token", JSON.stringify(fixture));
  }, session);
  await mockRealtime(page);
  await page.route("https://profile-storage-test.invalid/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/rest/v1/rpc/current_account_mfa_recovery_status") return json(statusBody, statusHTTP);
    if (url.pathname === "/functions/v1/username-password-sign-in") {
      session = sessionFor(request.postDataJSON()?.username === "peer_test" ? peer : owner);
      return json({ access_token: session.access_token, refresh_token: session.refresh_token });
    }
    if (url.pathname === "/auth/v1/user") return json(session.user);
    if (url.pathname === "/auth/v1/logout") return json({});
    if (url.pathname.startsWith("/auth/v1/")) return json([]);
    if (url.pathname === "/rest/v1/profiles") {
      if (request.method() === "PATCH") {
        const updated = request.postDataJSON();
        metadata.push(updated);
        metadataOwners.push(session.user.id);
        paths.set(session.user.id, updated.avatar_path);
      }
      const profile = { id: session.user.id, username: session.user.id === owner ? "owner_test" : "peer_test", account_setup_version: 2, avatar_path: paths.get(session.user.id) ?? null };
      return json(request.headers().accept?.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    if (url.pathname === "/rest/v1/current_account_entitlements") {
      return json([{ account_id: session.user.id, entitlement_key: "todo_plus", status: "active", access_mode: "full", expires_at: null, web_read_only_until: null }]);
    }
    if (url.pathname.startsWith("/rest/v1/")) return json([]);
    if (url.pathname.startsWith("/storage/v1/")) {
      const imageOwnerID = session.user.id;
      const path = `${imageOwnerID}/avatar.jpg`;
      storageRequests.push(url.pathname);
      expect(url.pathname).toBe(`/storage/v1/object/profile-images/${path}`);
      expect(request.headers().authorization).toBe(`Bearer ${session.access_token}`);
      if (request.method() === "POST") throw new Error("Upload must use the actual multipart fixture, not a route-body snapshot.");
      if (denied) return json({ statusCode: "403", error: "Unauthorized", message: "Denied" }, 403);
      return route.fulfill({ status: 200, contentType: "image/jpeg", body: images.get(imageOwnerID)! });
    }
    throw new Error(`Unexpected mock endpoint: ${url.pathname}`);
  });
  return { metadata, metadataOwners, storageRequests, initialBytes, uploadOwners, completedUploads, releaseOwnerUpload,
    setStatus: (value: unknown, http = 200) => { statusBody = value; statusHTTP = http; } };
}

async function visibleAvatar(page: Page) {
  const image = page.locator(".profile-avatar img").first();
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  return image;
}

for (const deniedPrincipal of [false, true]) {
test(`${deniedPrincipal ? "a deleted-principal denial" : "a recovery lock"} revokes rendered avatar bytes and blocks further private downloads`, async ({ page }) => {
  const fixture = await mockStorage(page);
  await page.goto("/");
  const avatarURL = await (await visibleAvatar(page)).getAttribute("src");
  fixture.storageRequests.length = 0;
  fixture.setStatus(deniedPrincipal ? { code: "42501", message: "Authentication required" } :
    { locked: true, state: "enrolling", operation_id: "c3333333-3333-4333-8333-333333333333" }, deniedPrincipal ? 403 : 200);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("heading", { name: deniedPrincipal ? "Account security unavailable." : "recover in the app" })).toBeVisible();
  await expect(page.locator(".profile-avatar img")).toHaveCount(0);
  expect(await page.evaluate(async (url) => { try { await fetch(url!); return false; } catch { return true; } }, avatarURL)).toBe(true);
  expect(fixture.storageRequests).toEqual([]);
});
}

test("private JPEGs render consistently across Home, Account, and Profile and refresh after upload", async ({ page }) => {
  const fixture = await mockStorage(page);
  await page.goto("/");
  const homeAvatar = await visibleAvatar(page);
  const originalURL = await homeAvatar.getAttribute("src");
  await page.locator(".header-profile-link").click();
  await expect((await visibleAvatar(page))).toHaveAttribute("src", originalURL!);
  await page.locator(".account-summary-link").click();
  await expect((await visibleAvatar(page))).toHaveAttribute("src", originalURL!);
  await page.locator('input[type="file"]').setInputFiles({ name: "test-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
  await page.getByRole("button", { name: "Save profile image", exact: true }).click();
  await expect.poll(() => fixture.metadata.length).toBe(1);
  expect(fixture.metadata[0]).toEqual({ avatar_path: ownerPath, avatar_url: null });
  const updated = await visibleAvatar(page);
  await expect(updated).not.toHaveAttribute("src", originalURL!);
  await expect.poll(() => updated.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(512);
  const updatedURL = await updated.getAttribute("src");
  await page.getByRole("link", { name: "Back to Account", exact: true }).click();
  await expect((await visibleAvatar(page))).toHaveAttribute("src", updatedURL!);
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page.locator(".profile-avatar img")).toHaveCount(0);
  expect(await page.evaluate(async (url) => { try { await fetch(url!); return false; } catch { return true; } }, updatedURL)).toBe(true);
  // A new account without an image must never render the previous account's bytes.
  await page.getByLabel("Username").fill("peer_test");
  await page.getByRole("button", { name: "Move forward to sign-in options" }).click();
  await page.getByRole("button", { name: "Use password", exact: true }).click();
  await page.getByLabel("Password").fill("test-password");
    await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
  await page.locator(".sign-in-email-form").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "account", exact: true })).toBeVisible();
  await expect(page.locator(".profile-avatar img")).toHaveCount(0);
  expect(fixture.storageRequests.every((path) => !path.includes("/public/") && !path.includes("/sign/"))).toBe(true);
});

test("crop positioning and zoom are keyboard-operable and cancel restores focus without an upload", async ({ page, browserName }) => {
  const fixture = await mockStorage(page);
  await page.goto("/account/profile");
  await expect(page.locator(".profile-avatar-action")).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: "test-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
  const crop = page.getByRole("img", { name: "Profile image preview", exact: true });
  await expect(crop).toBeVisible();
  await expect(page.getByRole("application")).toHaveCount(0);
  const zoom = page.getByRole("slider", { name: "Zoom", exact: true });
  const horizontal = page.getByRole("slider", { name: "Horizontal position", exact: true });
  const vertical = page.getByRole("slider", { name: "Vertical position", exact: true });
  await expect(zoom).toBeFocused();
  const zoomNode = await zoom.elementHandle();
  const horizontalNode = await horizontal.elementHandle();
  const verticalNode = await vertical.elementHandle();
  for (const slider of [zoom, horizontal, vertical]) await expect(slider).toHaveAttribute("type", "range");
  await expect(page.getByRole("button", { name: "Save profile image", exact: true })).toBeEnabled();
  const image = crop.locator("img"); const originalURL = await image.getAttribute("src");
  await expect(zoom).toHaveAttribute("min", "0");
  await expect(zoom).toHaveAttribute("max", "200");
  await expect(zoom).toHaveValue("100");
  await expect(zoom).toHaveAttribute("aria-valuetext", "100%");
  await zoom.press("ArrowRight"); await expect(zoom).toHaveValue("105");
  await expect(zoom).toHaveAttribute("aria-valuetext", "105%");
  expect(await zoomNode!.evaluate(node => node.isConnected && node === document.activeElement), "A value update must keep the original Zoom control focused").toBe(true);
  await expect(zoom).toHaveAccessibleName("Zoom");
  const nextControl = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await zoom.press(nextControl); await expect(horizontal).toBeFocused();
  const before = await image.getAttribute("style");
  await horizontal.press("ArrowRight"); await expect(image).not.toHaveAttribute("style", before!);
  await expect(horizontal).toHaveValue("0.1");
  await expect(horizontal).toHaveAttribute("aria-valuetext", "10% right");
  expect(await horizontalNode!.evaluate(node => node.isConnected && node === document.activeElement), "Position updates must not remount or blur the control").toBe(true);
  await expect(horizontal).toHaveAccessibleName("Horizontal position");
  await horizontal.press(nextControl); await expect(vertical).toBeFocused();
  await vertical.press("ArrowRight"); await expect(vertical).toHaveAttribute("aria-valuetext", "10% down");
  expect(await verticalNode!.evaluate(node => node.isConnected && node === document.activeElement)).toBe(true);
  await expect(vertical).toHaveAccessibleName("Vertical position");
  for (const slider of [horizontal, vertical]) {
    for (const key of ["End", "Home"]) {
      await slider.focus(); await slider.press(key);
      const original = slider === horizontal ? horizontalNode : verticalNode;
      expect(await original!.evaluate(node => node.isConnected && node === document.activeElement), "Repeated/boundary updates must preserve the focused control").toBe(true);
      expect(await crop.evaluate(element => {
        const frame = element.getBoundingClientRect(), picture = element.querySelector("img")!.getBoundingClientRect();
        return picture.left <= frame.left + 1 && picture.top <= frame.top + 1 && picture.right >= frame.right - 1 && picture.bottom >= frame.bottom - 1;
      }), "Panning must never expose an empty crop edge").toBe(true);
    }
  }
  await vertical.press(nextControl);
  const cancel = page.getByRole("button", { name: "Cancel profile image", exact: true }).last();
  await expect(cancel).toBeFocused(); await cancel.press("Enter");
  await expect(crop).toHaveCount(0); await expect(page.locator(".profile-avatar-action")).toBeFocused();
  expect(fixture.metadata).toEqual([]); expect(fixture.uploadOwners).toEqual([]);
  expect(await page.evaluate(async url => { try { await fetch(url!); return false; } catch { return true; } }, originalURL)).toBe(true);
});

test("crop sliders fit narrow layouts and disable only fitted axes before zooming", async ({ page }) => {
  const fixture = await mockStorage(page);
  await page.goto("/account/profile");
  await page.locator('input[type="file"]').setInputFiles({ name: "test-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
  const preview = page.getByRole("img", { name: "Profile image preview", exact: true });
  const zoom = page.getByRole("slider", { name: "Zoom", exact: true });
  const horizontal = page.getByRole("slider", { name: "Horizontal position", exact: true });
  const vertical = page.getByRole("slider", { name: "Vertical position", exact: true });
  await expect(zoom).toBeFocused();
  const dimensions = await preview.locator("img").evaluate((image: HTMLImageElement) => ({ width: image.naturalWidth, height: image.naturalHeight }));
  expect(await horizontal.isDisabled()).toBe(dimensions.width <= dimensions.height);
  expect(await vertical.isDisabled()).toBe(dimensions.height <= dimensions.width);
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const slider of [zoom, horizontal, vertical]) {
      const box = await slider.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  await zoom.press("End");
  await expect(zoom).toHaveValue("200");
  await expect(zoom).toHaveAttribute("aria-valuetext", "200%");
  await expect(horizontal).toBeEnabled(); await expect(vertical).toBeEnabled();
  for (let step = 0; step < 20; step++) await zoom.press("ArrowLeft");
  await expect(zoom).toHaveValue("100");
  await expect(zoom).toHaveAttribute("aria-valuetext", "100%");
  const scale = await preview.locator("img").evaluate((image: HTMLImageElement) => ({ width: image.style.width, height: image.style.height }));
  expect(Math.min(Number.parseFloat(scale.width), Number.parseFloat(scale.height))).toBe(100);
  for (let step = 0; step < 10; step++) await zoom.press("ArrowLeft");
  await expect(zoom).toHaveValue("50");
  const reducedScale = await preview.locator("img").evaluate((image: HTMLImageElement) => ({ width: image.style.width, height: image.style.height }));
  expect(Math.min(Number.parseFloat(reducedScale.width), Number.parseFloat(reducedScale.height))).toBe(50);
  await zoom.press("Home");
  await expect(zoom).toHaveValue("0");
  await expect(zoom).toHaveAttribute("aria-valuetext", "0%");
  const fittedScale = await preview.locator("img").evaluate((image: HTMLImageElement) => ({ width: image.style.width, height: image.style.height }));
  expect(Math.min(Number.parseFloat(fittedScale.width), Number.parseFloat(fittedScale.height))).toBe(0);
  await expect(page.getByRole("button", { name: "Save profile image", exact: true })).toBeDisabled();
  await expect(horizontal).toBeDisabled(); await expect(vertical).toBeDisabled();
  for (let step = 0; step < 20; step++) await zoom.press("ArrowRight");
  await expect(zoom).toHaveValue("100");
  await expect(page.getByRole("button", { name: "Save profile image", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Cancel profile image", exact: true }).last().click();
  expect(fixture.uploadOwners).toEqual([]);
});

test("a zoomed-out image saves the exact padded preview as a private JPEG", async ({ page }) => {
  const fixture = await mockStorage(page);
  await page.goto("/account/profile");
  await page.locator('input[type="file"]').setInputFiles({ name: "test-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
  const zoom = page.getByRole("slider", { name: "Zoom", exact: true });
  await expect(zoom).toBeFocused();
  for (let step = 0; step < 10; step++) await zoom.press("ArrowLeft");
  await expect(zoom).toHaveValue("50");
  const expected = await page.getByRole("img", { name: "Profile image preview", exact: true }).evaluate(async element => {
    const picture = element.querySelector("img")!;
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d")!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 512, 512);
    context.drawImage(picture, Number.parseFloat(picture.style.left) * 5.12, Number.parseFloat(picture.style.top) * 5.12, Number.parseFloat(picture.style.width) * 5.12, Number.parseFloat(picture.style.height) * 5.12);
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(result => resolve(result!), "image/jpeg", .88));
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())), byte => byte.toString(16).padStart(2, "0")).join("");
  });
  await page.getByRole("button", { name: "Save profile image", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Adjust image", exact: true })).toHaveCount(0);
  const downloaded = await visibleAvatar(page);
  const actual = await downloaded.evaluate(async (image: HTMLImageElement) => {
    const bytes = await (await fetch(image.src)).arrayBuffer();
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
  });
  expect(actual === expected, "Uploaded JPEG must match the zoomed-out preview, including its neutral margins").toBe(true);
  expect(fixture.metadata).toEqual([{ avatar_path: ownerPath, avatar_url: null }]);
});

test("an undecodable image reports an error, restores the chooser and never uploads", async ({ page }) => {
  const fixture = await mockStorage(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/account/profile");
  await page.locator('input[type="file"]').setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
  await expect(page.getByRole("alert")).toHaveText("Your profile image could not be opened. Choose another image.");
  await expect(page.locator(".profile-image-editor")).toHaveCount(0);
  await expect(page.locator(".profile-avatar-action")).toBeFocused();
  expect(fixture.metadata).toEqual([]); expect(fixture.uploadOwners).toEqual([]); expect(errors).toEqual([]);
});

for (const failure of ["null", "throw"] as const) {
  test(`JPEG preparation ${failure} is reported without a stuck busy state or upload`, async ({ page }) => {
    await page.addInitScript(failure => {
      HTMLCanvasElement.prototype.toBlob = function (callback) {
        if (failure === "throw") throw new Error("Synthetic encoding failure");
        callback(null);
      };
    }, failure);
    const fixture = await mockStorage(page);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("/account/profile");
    await page.locator('input[type="file"]').setInputFiles({ name: "test-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
    await page.getByRole("button", { name: "Save profile image", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText("Your profile image could not be prepared. Choose another image.");
    await expect(page.locator(".profile-image-editor")).toHaveCount(0);
    await expect(page.locator(".profile-avatar-action")).toBeFocused();
    expect(fixture.metadata).toEqual([]); expect(fixture.uploadOwners).toEqual([]); expect(errors).toEqual([]);
  });
}

test("replacing an image during encoding discards the old result and duplicate Save", async ({ page }) => {
  await page.addInitScript(() => {
    const nativeEncode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      const state = window as Window & { imageEncodingCalls?: number; completeImageEncoding?: () => void };
      state.imageEncodingCalls = (state.imageEncodingCalls ?? 0) + 1;
      nativeEncode.call(this, blob => { state.completeImageEncoding = () => callback(blob); }, type, quality);
    };
  });
  const fixture = await mockStorage(page);
  await page.goto("/account/profile");
  const file = page.locator('input[type="file"]');
  await file.setInputFiles({ name: "old-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
  await page.getByRole("button", { name: "Save profile image", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as Window & { completeImageEncoding?: () => void }).completeImageEncoding))).toBe(true);
  await expect(page.getByRole("slider", { name: "Zoom", exact: true })).toBeDisabled();
  await page.locator(".profile-image-save-action").dispatchEvent("click");
  expect(await page.evaluate(() => (window as Window & { imageEncodingCalls?: number }).imageEncodingCalls)).toBe(1);
  await file.setInputFiles({ name: "new-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
  await expect(page.getByRole("slider", { name: "Zoom", exact: true })).toHaveValue("100");
  await expect(page.getByRole("button", { name: "Save profile image", exact: true })).toBeEnabled();
  await page.evaluate(() => {
    const state = window as Window & { completeImageEncoding?: () => void };
    const complete = state.completeImageEncoding;
    delete state.completeImageEncoding;
    complete?.();
  });
  await expect(page.getByRole("heading", { name: "Adjust image", exact: true })).toBeVisible();
  expect(fixture.metadata).toEqual([]); expect(fixture.uploadOwners).toEqual([]);
});

test("Storage denial keeps the account usable and displays no stale or public image", async ({ page }) => {
  const fixture = await mockStorage(page, true);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
  await expect(page.locator(".profile-avatar")).toHaveAttribute("title", "Profile image unavailable");
  await expect(page.locator(".profile-avatar img")).toHaveCount(0);
  expect(fixture.storageRequests).toHaveLength(1);
  await page.locator(".header-profile-link").click();
  await expect(page.getByRole("heading", { name: "Security", exact: true })).toBeVisible();
  await expect(page.locator(".profile-avatar img")).toHaveCount(0);
  expect(fixture.storageRequests).toHaveLength(1);
});

test("switching accounts during a pending upload allows the new account to save its own image", async ({ page }) => {
  const fixture = await mockStorage(page, false, true);
  try {
    await page.goto("/account/profile");
    await visibleAvatar(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "test-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
    await page.getByRole("button", { name: "Save profile image", exact: true }).click();
    await expect.poll(() => fixture.uploadOwners).toEqual([owner]);
    await expect(page.getByRole("slider", { name: "Zoom", exact: true })).toBeDisabled();
    await expect(page.getByRole("slider", { name: "Horizontal position", exact: true })).toBeDisabled();
    await expect(page.getByRole("slider", { name: "Vertical position", exact: true })).toBeDisabled();
    for (const cancel of await page.getByRole("button", { name: "Cancel profile image", exact: true }).all()) await expect(cancel).toBeDisabled();

    await page.getByRole("link", { name: "Back to Account", exact: true }).click();
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await page.getByLabel("Username").fill("peer_test");
    await page.getByRole("button", { name: "Move forward to sign-in options" }).click();
    await page.getByRole("button", { name: "Use password", exact: true }).click();
    await page.getByLabel("Password").fill("test-password");
    await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
    await page.locator(".sign-in-email-form").getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "account", exact: true })).toBeVisible();
    await page.locator(".account-summary-link").click();
    await expect(page.locator(".profile-avatar img")).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles({ name: "peer-avatar.jpg", mimeType: "image/jpeg", buffer: fixture.initialBytes });
    await page.getByRole("button", { name: "Save profile image", exact: true }).click();

    await expect.poll(() => fixture.uploadOwners).toEqual([owner, peer]);
    await expect.poll(() => fixture.metadataOwners).toEqual([peer]);
    expect(fixture.metadata[0]).toEqual({ avatar_path: `${peer}/avatar.jpg`, avatar_url: null });
    const peerAvatar = await visibleAvatar(page);
    const peerURL = await peerAvatar.getAttribute("src");
    fixture.releaseOwnerUpload();
    await expect.poll(() => fixture.completedUploads.includes(owner)).toBe(true);
    await expect(peerAvatar).toHaveAttribute("src", peerURL!);
    expect(fixture.metadataOwners).toEqual([peer]);
  } finally {
    fixture.releaseOwnerUpload();
  }
});
