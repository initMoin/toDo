import { createServer } from "node:http";
import type { Page } from "@playwright/test";

type Upload = { path: string; headers: Headers; form: FormData };

/** Receive actual SDK multipart bytes; WebKit's route snapshot omits file bodies. */
export async function privateUploadFixture(page: Page, receive: (upload: Upload) => Promise<unknown>) {
  const errors: string[] = [];
  const appOrigin = "http://127.0.0.1:3001";
  const server = createServer(async (request, response) => {
    const path = request.url ?? "";
    if (request.headers.origin !== appOrigin || !/^\/storage\/v1\/object\/profile-images\/[a-f0-9-]{36}\/avatar\.jpg$/.test(path)) {
      response.writeHead(403); response.end(); return;
    }
    const cors = { "Access-Control-Allow-Origin": appOrigin, "Vary": "Origin", "Cache-Control": "no-store" };
    if (request.method === "OPTIONS") {
      response.writeHead(204, { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "authorization,apikey,x-client-info,x-upsert,cache-control,content-type,x-supabase-api-version" });
      response.end(); return;
    }
    if (request.method !== "POST") { response.writeHead(405, cors); response.end(); return; }
    try {
      const chunks: Buffer[] = [];
      let length = 0;
      for await (const chunk of request) {
        const bytes = Buffer.from(chunk); length += bytes.length;
        if (length > 6 * 1024 * 1024) throw new Error("Fixture upload exceeded its bound.");
        chunks.push(bytes);
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(",") : value);
      const form = await new Request("http://127.0.0.1" + path, { method: "POST", headers, body: new Uint8Array(Buffer.concat(chunks)) }).formData();
      const body = await receive({ path, headers, form });
      response.writeHead(200, { ...cors, "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    } catch {
      errors.push("Private upload fixture rejected an invalid request; no credentials or bytes logged.");
      if (!response.headersSent) response.writeHead(500, { ...cors, "Content-Type": "application/json" });
      response.end(JSON.stringify({ message: "Local upload fixture rejected the request." }));
    }
  });
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Local upload fixture unavailable.");
  const wireOrigin = `http://127.0.0.1:${address.port}`;
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (["http:", "https:"].includes(url.protocol) && ![appOrigin, wireOrigin, "https://profile-storage-test.invalid"].includes(url.origin)) {
      await route.abort("blockedbyclient");
      throw new Error("Image fixture refused an external request.");
    }
    return route.continue();
  });
  await page.addInitScript(({ wireOrigin }) => {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (url.origin === "https://profile-storage-test.invalid" && method === "POST" && url.pathname.startsWith("/storage/v1/object/profile-images/")) {
        // Forward the SDK's original FormData unchanged, not a captured/decoded
        // route body or substituted JPEG. Admission already checked its real URL.
        if (input instanceof Request || !(init?.body instanceof FormData)) throw new Error("Unexpected synthetic upload transport.");
        return nativeFetch(wireOrigin + url.pathname, { ...init, redirect: "error" });
      }
      return nativeFetch(input, init);
    };
  }, { wireOrigin });
  return {
    errors,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    },
  };
}
