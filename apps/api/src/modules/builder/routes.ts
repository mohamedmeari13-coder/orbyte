import { Router } from "express";
import { z } from "zod";
import { BUILD_SLOTS, type BuildSlot } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { route } from "../../lib/http";
import { ensureGuestToken } from "../../lib/sessions";
import { addToCart } from "../checkout/cart";
import { HttpError } from "../../lib/errors";
import { buildSchema, checkBuildInput, loadBuild, partsFor, saveBuild, type BuildInput } from "./service";

export function builderRoutes(svc: Services) {
  const r = Router();

  route(r, svc, { method: "post", path: "/api/v1/builder/check", summary: "Check a build: compatibility, power and price", tags: ["PC builder"], limit: "builder", body: z.object({ build: buildSchema }) }, async ({ req, body }) =>
    checkBuildInput(svc, body.build as BuildInput, req.ctx.locale),
  );

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/builder/parts/:slot", summary: "Parts for a slot, each with what it would cause in the build", tags: ["PC builder"], limit: "builder", params: z.object({ slot: z.enum(BUILD_SLOTS) }), body: z.object({ build: buildSchema, filters: z.record(z.string(), z.string().max(200)).default({}), page: z.number().int().min(1).max(50).default(1) }) },
    async ({ req, params, body }) => partsFor(svc, params.slot as BuildSlot, body.build as BuildInput, req.ctx.locale, body.filters, body.page),
  );

  route(r, svc, { method: "post", path: "/api/v1/builder/builds", summary: "Save a build and get a link to share it", tags: ["PC builder"], body: z.object({ name: z.string().trim().max(80).default(""), build: buildSchema }), status: 201 }, async ({ req, res, body }) =>
    saveBuild(svc, { name: body.name, build: body.build as BuildInput }, { customerId: req.ctx.customer?.customerId, guestToken: req.ctx.customer ? undefined : ensureGuestToken(svc, req, res) }, req.ctx.locale),
  );

  route(r, svc, { method: "get", path: "/api/v1/builder/builds/:code", summary: "A saved or shared build", tags: ["PC builder"], params: z.object({ code: z.string().regex(/^[A-Z0-9]{6,12}$/) }) }, async ({ req, params }) => loadBuild(svc, params.code, req.ctx.locale));

  route(r, svc, { method: "post", path: "/api/v1/builder/cart", summary: "Put every part of a compatible build in the cart", tags: ["PC builder"], body: z.object({ build: buildSchema, name: z.string().max(80).default("") }) }, async ({ req, res, body }) => {
    const check = await checkBuildInput(svc, body.build as BuildInput, req.ctx.locale);
    if (!check.compatible) throw new HttpError(409, "incompatible", "Fix the compatibility errors before adding the build to the cart", check.issues.filter((i) => i.severity === "error"));
    const saved = await saveBuild(svc, { name: body.name, build: body.build as BuildInput }, { customerId: req.ctx.customer?.customerId, guestToken: req.ctx.customer ? undefined : ensureGuestToken(svc, req, res) }, req.ctx.locale);
    for (const item of check.items) await addToCart(svc, req, res, { variantId: item.variantId, quantity: item.quantity, buildId: saved.id });
    return { added: check.items.length, shareCode: saved.shareCode };
  });

  return r;
}
