import type { Page } from "@playwright/test";

/** Match the installed Phoenix JSON array protocol; never connect externally. */
export async function mockRealtime(page: Page, onJoin?: (topic: string) => void) {
  await page.routeWebSocket("**/realtime/v1/websocket**", (socket) => {
    socket.onMessage((message) => {
      const wire = JSON.parse(String(message));
      const [joinRef, ref, topic, event] = Array.isArray(wire)
        ? wire
        : [wire.join_ref ?? null, wire.ref, wire.topic, wire.event];
      if (event === "phx_join") onJoin?.(topic);
      if (!["phx_join", "heartbeat", "phx_leave"].includes(event)) return;
      const payload = { status: "ok", response: {} };
      socket.send(JSON.stringify(Array.isArray(wire)
        ? [joinRef, ref, topic, "phx_reply", payload]
        : { join_ref: joinRef, ref, topic, event: "phx_reply", payload }));
    });
  });
}
