import { Router } from "express";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { route } from "../../lib/http";
import { buildSchema, type BuildInput } from "../builder/service";
import { answer } from "./service";

export function assistantRoutes(svc: Services) {
  const r = Router();
  route(
    r,
    svc,
    {
      method: "post",
      path: "/api/v1/assistant",
      summary: "Ask the shopping assistant (answers from the store's catalogue only)",
      tags: ["Assistant"],
      limit: "assistant",
      body: z.object({ message: z.string().trim().min(1).max(300), history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(2000) })).max(12).default([]), build: buildSchema.optional() }),
    },
    async ({ req, body }) => answer(svc, { message: body.message, history: body.history, build: body.build as BuildInput | undefined, locale: req.ctx.locale }),
  );
  return r;
}
