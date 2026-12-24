import {
  BUILD_SLOTS,
  candidateIssues,
  checkBuild,
  issueText,
  MULTI_SLOTS,
  pickText,
  SLOT_KIND,
  SLOT_LABELS,
  type Build,
  type BuildPart,
  type BuildSlot,
  type Issue,
  type Locale,
  type LocalizedText,
} from "@orbyte/shared";
import { z } from "zod";
import type { Services } from "../../lib/context";
import { friendlyCode } from "../../lib/crypto";
import { HttpError } from "../../lib/errors";
import { findProductIds, filtersFromQuery } from "../catalog/listing";
import { livePrices } from "../catalog/pricing";
import { mergeSpecs } from "../catalog/serialize";
import { loadCards } from "../catalog/service";
import { availability } from "../inventory/service";

/**
 * The custom PC builder. A build is a set of variant ids per slot. Parts are checked with the shared
 * compatibility engine using only the specifications stored for each part; the API never guesses
 * missing data, it says what could not be checked.
 */
export const buildSchema = z.object(
  Object.fromEntries(BUILD_SLOTS.map((s) => [s, MULTI_SLOTS.has(s) ? z.array(z.object({ variantId: z.string().max(40), quantity: z.number().int().min(1).max(8).default(1) })).max(8).optional() : z.object({ variantId: z.string().max(40), quantity: z.number().int().min(1).max(4).default(1) }).optional()])) as unknown as Record<
    BuildSlot,
    z.ZodOptional<z.ZodType<{ variantId: string; quantity: number } | { variantId: string; quantity: number }[]>>
  >,
);
export type BuildInput = Partial<Record<BuildSlot, { variantId: string; quantity: number } | { variantId: string; quantity: number }[]>>;

function entries(input: BuildInput): { slot: BuildSlot; variantId: string; quantity: number }[] {
  const out: { slot: BuildSlot; variantId: string; quantity: number }[] = [];
  for (const slot of BUILD_SLOTS) {
    const v = input[slot];
    if (!v) continue;
    for (const item of Array.isArray(v) ? v : [v]) out.push({ slot, variantId: item.variantId, quantity: item.quantity ?? 1 });
  }
  return out;
}

/** Loads parts as the engine sees them: name, live price and merged specifications. */
async function loadParts(svc: Services, variantIds: string[], locale: Locale) {
  const variants = await svc.db.productVariant.findMany({
    where: { id: { in: variantIds }, isActive: true, product: { status: "ACTIVE" } },
    include: { product: { include: { specs: { select: { key: true, value: true, variantId: true } }, category: { select: { kind: true } }, brand: { select: { name: true } } } } },
  });
  const prices = await livePrices(svc.db, variantIds, svc.now());
  return new Map(
    variants.map((v) => [
      v.id,
      {
        part: { id: v.id, name: `${v.product.brand.name} ${pickText(v.product.name as LocalizedText, locale)}`.trim(), priceMinor: prices.get(v.id)?.priceMinor ?? v.priceMinor, specs: mergeSpecs(v.product.specs, v.id) } satisfies BuildPart,
        kind: v.product.category.kind,
        productId: v.productId,
        slug: v.product.slug,
      },
    ]),
  );
}

async function toBuild(svc: Services, input: BuildInput, locale: Locale) {
  const list = entries(input);
  const parts = await loadParts(svc, list.map((e) => e.variantId), locale);
  const build: Build = {};
  const unknown: string[] = [];
  for (const e of list) {
    const p = parts.get(e.variantId);
    if (!p) {
      unknown.push(e.variantId);
      continue;
    }
    const part = { ...p.part, quantity: e.quantity };
    if (e.slot === "storage") (build.storage ??= []).push(part);
    else if (e.slot === "accessory") (build.accessory ??= []).push(part);
    else build[e.slot] = part;
  }
  return { build, list, parts, unknown };
}

const describe = (issues: Issue[], locale: Locale) => issues.map((i) => ({ ...i, text: issueText(i, locale) }));

export async function checkBuildInput(svc: Services, input: BuildInput, locale: Locale) {
  const { build, list, parts, unknown } = await toBuild(svc, input, locale);
  const check = checkBuild(build);
  const stock = await availability(svc.db, list.map((e) => e.variantId));
  const cards = await loadCards(svc, [...new Set(list.map((e) => parts.get(e.variantId)?.productId).filter((x): x is string => Boolean(x)))], locale);
  return {
    ...check,
    totalMinor: list.reduce((n, e) => n + (parts.get(e.variantId)?.part.priceMinor ?? 0) * e.quantity, 0),
    issues: describe(check.issues, locale),
    unknown,
    items: list
      .filter((e) => parts.has(e.variantId))
      .map((e) => ({
        slot: e.slot,
        slotLabel: pickText(SLOT_LABELS[e.slot], locale),
        variantId: e.variantId,
        quantity: e.quantity,
        priceMinor: parts.get(e.variantId)!.part.priceMinor,
        available: stock.get(e.variantId)?.available ?? 0,
        product: cards.find((c) => c.id === parts.get(e.variantId)!.productId) ?? null,
      })),
  };
}

/** Parts that could go in a slot, each with what choosing it would cause. */
export async function partsFor(svc: Services, slot: BuildSlot, input: BuildInput, locale: Locale, query: Record<string, unknown>, page = 1) {
  if (slot === "accessory") throw new HttpError(400, "bad_slot", "Accessories are added from their own pages");
  const kind = SLOT_KIND[slot];
  const { build } = await toBuild(svc, input, locale);
  const found = await findProductIds(svc.db, { kinds: [kind], ...filtersFromQuery(query), sort: (query.sort as never) ?? "price_asc", page, pageSize: 40, now: svc.now() });
  const cards = await loadCards(svc, found.ids, locale);
  const variantIds = cards.map((c) => c.defaultVariantId).filter((v): v is string => Boolean(v));
  const parts = await loadParts(svc, variantIds, locale);
  const rows = cards.map((card) => {
    const p = card.defaultVariantId ? parts.get(card.defaultVariantId) : undefined;
    const issues = p ? candidateIssues(build, slot, p.part) : [];
    return { product: card, variantId: card.defaultVariantId, issues: describe(issues, locale), compatible: !issues.some((i) => i.severity === "error") };
  });
  rows.sort((a, b) => Number(b.compatible) - Number(a.compatible));
  return { slot, slotLabel: pickText(SLOT_LABELS[slot], locale), total: found.total, parts: rows };
}

export async function saveBuild(svc: Services, input: { name: string; build: BuildInput }, owner: { customerId?: string; guestToken?: string }, locale: Locale) {
  const check = await checkBuildInput(svc, input.build, locale);
  if (check.items.length === 0) throw new HttpError(400, "empty_build", "Choose at least one part");
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const saved = await svc.db.pcBuild.create({
        data: {
          shareCode: friendlyCode(8),
          name: input.name.slice(0, 80) || "My build",
          customerId: owner.customerId ?? null,
          guestToken: owner.customerId ? null : (owner.guestToken ?? null),
          totalMinor: check.totalMinor,
          loadW: check.loadW,
          compatible: check.compatible,
          items: { create: check.items.map((i, n) => ({ slot: i.slot, variantId: i.variantId, quantity: i.quantity, position: n })) },
        },
      });
      return { shareCode: saved.shareCode, id: saved.id };
    } catch (err) {
      if (attempt === 4) throw err;
    }
  }
  throw new HttpError(500, "save_failed", "Could not save the build");
}

export async function loadBuild(svc: Services, shareCode: string, locale: Locale) {
  const b = await svc.db.pcBuild.findUnique({ where: { shareCode }, include: { items: { orderBy: { position: "asc" } } } });
  if (!b) throw new HttpError(404, "not_found", "Build not found");
  const input: BuildInput = {};
  for (const it of b.items) {
    const slot = it.slot as BuildSlot;
    if (MULTI_SLOTS.has(slot)) ((input[slot] ??= []) as { variantId: string; quantity: number }[]).push({ variantId: it.variantId, quantity: it.quantity });
    else input[slot] = { variantId: it.variantId, quantity: it.quantity };
  }
  return { id: b.id, name: b.name, shareCode: b.shareCode, createdAt: b.createdAt.toISOString(), build: input, check: await checkBuildInput(svc, input, locale) };
}
