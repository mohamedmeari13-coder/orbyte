import { Router } from "express";
import { z } from "zod";
import { contactSchema } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { route } from "../../lib/http";
import { nextNumber } from "../../lib/numbering";

export function supportRoutes(svc: Services) {
  const r = Router();
  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/support",
      summary: "Contact the store (opens a support ticket)",
      tags: ["Support"],
      limit: "forms",
      body: z.object({ contact: contactSchema, subject: z.string().trim().min(3).max(150), message: z.string().trim().min(10).max(4000), orderNumber: z.string().max(20).optional(), website: z.string().max(0).optional() }),
      status: 201,
    },
    async ({ req, body }) => {
      const customer = req.ctx.customer ? { id: req.ctx.customer.customerId } : await svc.db.customer.findUnique({ where: { email: body.contact.email.toLowerCase() }, select: { id: true } });
      const order = body.orderNumber ? await svc.db.order.findUnique({ where: { number: body.orderNumber }, select: { id: true, customerId: true } }) : null;
      const ticket = await svc.db.$transaction(async (tx) =>
        tx.supportTicket.create({
          data: {
            number: await nextNumber(tx, "ticket"),
            customerId: customer?.id ?? null,
            name: body.contact.name,
            email: body.contact.email.toLowerCase(),
            phone: body.contact.phone,
            subject: body.subject,
            channel: "WEB",
            orderId: order && order.customerId === customer?.id ? order.id : null,
            messages: { create: { authorType: "CUSTOMER", authorName: body.contact.name, body: body.message } },
          },
        }),
      );
      return { number: ticket.number };
    },
  );
  return r;
}
