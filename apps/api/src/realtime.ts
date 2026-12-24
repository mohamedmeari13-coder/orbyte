import type { IncomingMessage, Server } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import type { Services } from "./lib/context";
import { COOKIES } from "./lib/cookies";
import { staffFromToken } from "./lib/sessions";

/**
 * Live updates for staff screens over a WebSocket at /api/v1/admin/live. Only signed-in staff may
 * connect (the staff session cookie is checked, and the Origin must be the store's own), and each
 * connection receives only the events its permissions allow.
 */
function cookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function attachRealtime(svc: Services, server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const allowed = new Set([new URL(svc.env.PUBLIC_WEB_URL).origin, new URL(svc.env.API_PUBLIC_URL).origin]);
  server.on("upgrade", async (req, socket, head) => {
    try {
      if (!req.url?.startsWith("/api/v1/admin/live")) return socket.destroy();
      if (req.headers.origin && !allowed.has(req.headers.origin)) return socket.destroy();
      const found = await staffFromToken(svc, cookie(req, COOKIES.staff));
      if (!found) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        return socket.destroy();
      }
      wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
        const perms = found.staff.permissions;
        const unsubscribe = svc.events.subscribe((event) => {
          const ok =
            event.type.startsWith("stock") ? perms.has("inventory.view") || perms.has("pos.sell") : event.type.startsWith("order") ? perms.has("orders.view") : event.type === "pos.sale" ? perms.has("pos.reports") || perms.has("dashboard.view") : perms.has("repairs.view");
          if (ok && ws.readyState === ws.OPEN) ws.send(JSON.stringify(event));
        });
        const ping = setInterval(() => ws.readyState === ws.OPEN && ws.ping(), 30_000);
        ws.on("close", () => {
          clearInterval(ping);
          unsubscribe();
        });
        ws.send(JSON.stringify({ type: "hello" }));
      });
    } catch {
      socket.destroy();
    }
  });
  return wss;
}
