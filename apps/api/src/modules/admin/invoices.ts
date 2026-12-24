import { Router } from "express";
import type { Services } from "../../lib/context";
import { HttpError } from "../../lib/errors";
import { invoiceHtml } from "../invoices/print";

/** A printable copy of any invoice or credit note, for staff. */
export function invoiceAdminRoutes(svc: Services) {
  const r = Router();
  r.get("/api/v1/admin/invoices/:id/print", async (req, res, next) => {
    try {
      const staff = req.ctx.staff;
      if (!staff) throw new HttpError(401, "staff_unauthorized", "Sign in to continue");
      if (!staff.permissions.has("payments.view") && !staff.permissions.has("orders.view") && !staff.permissions.has("pos.sell")) throw new HttpError(403, "forbidden");
      const html = await invoiceHtml(svc, String(req.params.id));
      res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
      res.type("html").send(html);
    } catch (err) {
      next(err);
    }
  });
  return r;
}
