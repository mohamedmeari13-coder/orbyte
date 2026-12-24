import { Router } from "express";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { HttpError } from "../../lib/errors";
import { ok, route } from "../../lib/http";
import { decideQuote, publicView } from "./service";

const lookup = z.object({ code: z.string().trim().regex(/^[A-Za-z0-9]{8}$/), phone: z.string().trim().regex(/^\d{4}$/) });

export function repairPublicRoutes(svc: Services) {
  const r = Router();
  route(r, svc, { method: "get", path: "/api/v1/repairs/track", summary: "Follow a repair with its code and the last 4 digits of the phone number", tags: ["Repairs"], limit: "tracking", query: lookup }, async ({ req, query }) =>
    publicView(svc, query.code, query.phone, req.ctx.locale),
  );
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/repairs/decision", summary: "Approve or decline a repair quote with the link from the message", tags: ["Repairs"], limit: "tracking", body: lookup.extend({ token: z.string().max(80), approve: z.boolean() }) },
    async ({ req, body }) => {
      await publicView(svc, body.code, body.phone, req.ctx.locale);
      const t = await svc.db.repairTicket.findUnique({ where: { publicCode: body.code.toUpperCase() }, select: { id: true } });
      if (!t) throw new HttpError(404, "not_found", "Repair not found");
      await decideQuote(svc, t.id, body.approve, { token: body.token, channel: "ONLINE" });
      return ok;
    },
  );
  return r;
}
