import type { Request } from "express";
import { Router } from "express";
import { z } from "zod";
import { emailSchema, isPermission, isSettingKey, localizedText, passwordSchema, PERMISSION_GROUPS, PERMISSION_LABELS, pickText, requiredLocalizedText, SETTING_KEYS, type LocalizedText, type SettingKey } from "@orbyte/shared";
import type { Services } from "../../lib/context";
import { nextValue } from "../../lib/numbering";
import { audit } from "../../lib/audit";
import { decrypt, encrypt, hashPassword, sha256, verifyPassword } from "../../lib/crypto";
import { badRequest, conflict, HttpError, notFound } from "../../lib/errors";
import { idParams, ok, route } from "../../lib/http";
import { createSession, endSession } from "../../lib/sessions";
import { getSetting, saveSetting } from "../../lib/settings";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp";
import { clearCatalogCache } from "../catalog/service";
import { clearHomeCache } from "../catalog/home";

export function staffView(req: Request) {
  const s = req.ctx.staff;
  if (!s) return null;
  return { id: s.id, employeeId: s.employeeId, email: s.email, name: s.name, locale: s.locale, branchId: s.branchId, role: s.roleKey, permissions: [...s.permissions], totpEnabled: s.totpEnabled, elevatedUntil: req.ctx.staffElevatedUntil ?? null };
}

const T = ["Admin: staff & settings"];

/** Staff sign-in, two-step codes, staff members and roles, branches, settings and the audit log. */
export function staffRoutes(svc: Services) {
  const r = Router();
  const db = svc.db;

  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/auth/login", summary: "Staff sign-in (password, then the 6-digit code when two-step is on)", tags: T, limit: "login", body: z.object({ email: z.string().max(200), password: z.string().max(200), code: z.string().regex(/^\d{6}$/).optional() }) },
    async ({ req, res, body }) => {
      const user = await db.user.findUnique({ where: { email: body.email.trim().toLowerCase() }, include: { employee: true } });
      const now = svc.now();
      if (user?.lockedUntil && user.lockedUntil > now) throw new HttpError(429, "locked", "Too many attempts. Try again in 15 minutes.");
      const valid = await verifyPassword(body.password, user?.kind === "STAFF" ? user.passwordHash : null);
      const fail = async () => {
        if (user) {
          const failed = user.failedLogins + 1;
          await db.user.update({ where: { id: user.id }, data: { failedLogins: failed, lockedUntil: failed >= 6 ? new Date(now.getTime() + 15 * 60_000) : null } });
        }
      };
      if (!user || !valid || user.kind !== "STAFF" || !user.isActive || !user.employee) {
        await fail();
        throw new HttpError(401, "bad_credentials", "Wrong email or password");
      }
      if (user.totpEnabledAt && user.totpSecret) {
        if (!body.code) throw new HttpError(401, "code_required", "Enter the 6-digit code from your authenticator app");
        if (!verifyTotp(decrypt(svc.env.appSecret, user.totpSecret), body.code, now.getTime())) {
          await fail();
          throw new HttpError(401, "code_invalid", "That code is not right");
        }
      }
      await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now } });
      if (req.ctx.staffSessionId) await endSession(svc, req, res, "STAFF");
      await createSession(svc, req, res, user.id, "STAFF");
      await audit(svc, req, { action: "staff.login", entity: "User", entityId: user.id, actorId: user.id });
      return ok;
    },
  );

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/logout", summary: "Staff sign-out", tags: T }, async ({ req, res }) => {
    await endSession(svc, req, res, "STAFF");
    return ok;
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/auth/me", summary: "The signed-in staff member", tags: T }, ({ req }) => ({ staff: staffView(req) }));

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/confirm", summary: "Confirm the password before a sensitive action (valid 10 minutes)", tags: T, access: "staff", limit: "login", body: z.object({ password: z.string().min(1).max(200) }) }, async ({ req, body }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
    if (!(await verifyPassword(body.password, u.passwordHash))) throw badRequest("wrong_password", "That password is not right");
    const until = new Date(svc.now().getTime() + 10 * 60_000);
    await db.session.update({ where: { id: req.ctx.staffSessionId! }, data: { elevatedUntil: until } });
    return { elevatedUntil: until };
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/password", summary: "Change own password", tags: T, access: "staff", limit: "login", body: z.object({ current: z.string().min(1).max(200), password: passwordSchema }) }, async ({ req, body }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
    if (!(await verifyPassword(body.current, u.passwordHash))) throw badRequest("wrong_password", "Your current password is not right");
    await db.$transaction([
      db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(body.password) } }),
      db.session.updateMany({ where: { userId: u.id, revokedAt: null, NOT: { id: req.ctx.staffSessionId } }, data: { revokedAt: svc.now() } }),
    ]);
    await audit(svc, req, { action: "staff.password", entity: "User", entityId: u.id });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/totp/setup", summary: "Start two-step setup: returns the secret to scan", tags: T, access: "staff", sensitive: true }, async ({ req }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
    if (u.totpEnabledAt) throw conflict("already_enabled", "Two-step sign-in is already on");
    const secret = newTotpSecret();
    await db.user.update({ where: { id: u.id }, data: { totpSecret: encrypt(svc.env.appSecret, secret) } });
    const store = await getSetting(db, "store");
    return { secret, url: otpauthUrl(secret, u.email, `${pickText(store.name as LocalizedText, "en")} admin`) };
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/totp/enable", summary: "Finish two-step setup with a code", tags: T, access: "staff", limit: "login", body: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ req, body }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
    if (!u.totpSecret || u.totpEnabledAt) throw conflict("no_setup", "Start the setup first");
    if (!verifyTotp(decrypt(svc.env.appSecret, u.totpSecret), body.code, svc.now().getTime())) throw badRequest("code_invalid", "That code is not right");
    await db.user.update({ where: { id: u.id }, data: { totpEnabledAt: svc.now() } });
    await audit(svc, req, { action: "staff.totp.enable", entity: "User", entityId: u.id });
    return ok;
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/auth/totp/disable", summary: "Turn off two-step sign-in", tags: T, access: "staff", sensitive: true, limit: "login", body: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ req, body }) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: req.ctx.staff!.id } });
    if (!u.totpSecret || !u.totpEnabledAt) return ok;
    if (!verifyTotp(decrypt(svc.env.appSecret, u.totpSecret), body.code, svc.now().getTime())) throw badRequest("code_invalid", "That code is not right");
    await db.user.update({ where: { id: u.id }, data: { totpEnabledAt: null, totpSecret: null } });
    await audit(svc, req, { action: "staff.totp.disable", entity: "User", entityId: u.id });
    return ok;
  });

  // ── Staff members ──
  const employeeView = (e: { id: string; employeeCode: string; jobTitle: string | null; branchId: string | null; posPinHash: string | null; user: { id: string; name: string; email: string; phone: string | null; isActive: boolean; totpEnabledAt: Date | null; lastLoginAt: Date | null }; role: { id: string; key: string; name: unknown } }) => ({
    id: e.id,
    userId: e.user.id,
    name: e.user.name,
    email: e.user.email,
    phone: e.user.phone,
    isActive: e.user.isActive,
    employeeCode: e.employeeCode,
    jobTitle: e.jobTitle,
    branchId: e.branchId,
    role: { id: e.role.id, key: e.role.key, name: e.role.name },
    hasPosPin: Boolean(e.posPinHash),
    totpEnabled: Boolean(e.user.totpEnabledAt),
    lastLoginAt: e.user.lastLoginAt,
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/staff", summary: "Staff members", tags: T, access: "staff", permission: "staff.manage" }, async () => {
    const rows = await db.employee.findMany({ include: { user: true, role: true }, orderBy: { createdAt: "asc" } });
    return rows.map(employeeView);
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/staff/directory", summary: "Names of active staff (technicians, cashiers) for assigning work", tags: T, access: "staff" }, async () => {
    const rows = await db.employee.findMany({ where: { user: { isActive: true } }, include: { user: { select: { name: true } }, role: { select: { key: true } } }, orderBy: { user: { name: "asc" } } });
    return rows.map((e) => ({ id: e.id, name: e.user.name, role: e.role.key, branchId: e.branchId }));
  });

  const staffBody = z.object({
    name: z.string().trim().min(2).max(100),
    email: emailSchema,
    phone: z.string().max(20).optional(),
    roleId: z.string().max(40),
    branchId: z.string().max(40).nullable().optional(),
    jobTitle: z.string().max(80).optional(),
    password: passwordSchema,
    posPin: z.string().regex(/^\d{4,6}$/).optional(),
  });

  route(r, svc, { method: "post", path: "/api/v1/admin/staff", summary: "Add a staff member with a temporary password", tags: T, access: "staff", permission: "staff.manage", sensitive: true, body: staffBody, status: 201 }, async ({ req, body }) => {
    const role = await db.role.findUnique({ where: { id: body.roleId } });
    if (!role) throw badRequest("role_invalid", "Choose a role");
    if (role.key === "owner" && req.ctx.staff!.roleKey !== "owner") throw new HttpError(403, "forbidden", "Only an owner can add another owner");
    if (await db.user.findUnique({ where: { email: body.email.toLowerCase() } })) throw conflict("email_taken", "This email is already used by an account");
    // The next free employee code (codes of people who left are never reused).
    let employeeCode: string;
    do employeeCode = `E${String((await nextValue(db, "employee")) + 1).padStart(3, "0")}`;
    while (await db.employee.findUnique({ where: { employeeCode } }));
    const e = await db.employee.create({
      data: {
        employeeCode,
        jobTitle: body.jobTitle,
        ...(body.branchId ? { branch: { connect: { id: body.branchId } } } : {}),
        role: { connect: { id: role.id } },
        posPinHash: body.posPin ? await hashPassword(body.posPin) : null,
        user: { create: { kind: "STAFF" as const, name: body.name, email: body.email.toLowerCase(), phone: body.phone, passwordHash: await hashPassword(body.password) } },
      },
    });
    await audit(svc, req, { action: "staff.create", entity: "Employee", entityId: e.id, summary: `${body.email} as ${role.key}` });
    return { id: e.id };
  });

  route(
    r,
    svc,
    { method: "patch", path: "/api/v1/admin/staff/:id", summary: "Change a staff member's role, branch, PIN or access", tags: T, access: "staff", permission: "staff.manage", sensitive: true, params: idParams, body: staffBody.omit({ password: true, email: true }).partial().extend({ isActive: z.boolean().optional(), password: passwordSchema.optional() }) },
    async ({ req, params, body }) => {
      const e = await db.employee.findUnique({ where: { id: params.id }, include: { role: true, user: true } });
      if (!e) throw notFound();
      const newRole = body.roleId ? await db.role.findUnique({ where: { id: body.roleId } }) : e.role;
      if (!newRole) throw badRequest("role_invalid", "Choose a role");
      const removesOwner = e.role.key === "owner" && (newRole.key !== "owner" || body.isActive === false);
      if (removesOwner && (await db.employee.count({ where: { role: { key: "owner" }, user: { isActive: true }, NOT: { id: e.id } } })) === 0) throw conflict("last_owner", "The store must keep at least one active owner");
      if ((newRole.key === "owner" || e.role.key === "owner") && req.ctx.staff!.roleKey !== "owner") throw new HttpError(403, "forbidden", "Only an owner can change an owner");
      await db.$transaction(async (tx) => {
        await tx.employee.update({ where: { id: e.id }, data: { roleId: newRole.id, branchId: body.branchId === undefined ? undefined : body.branchId, jobTitle: body.jobTitle, posPinHash: body.posPin ? await hashPassword(body.posPin) : undefined } });
        await tx.user.update({ where: { id: e.userId }, data: { name: body.name, phone: body.phone, isActive: body.isActive, passwordHash: body.password ? await hashPassword(body.password) : undefined } });
        if (body.isActive === false || body.password || body.roleId) await tx.session.updateMany({ where: { userId: e.userId, revokedAt: null }, data: { revokedAt: svc.now() } });
      });
      await audit(svc, req, { action: "staff.update", entity: "Employee", entityId: e.id, summary: `${e.user.email}: ${Object.keys(body).filter((k) => k !== "password" && k !== "posPin").join(", ")}` });
      return ok;
    },
  );

  // ── Roles ──
  route(r, svc, { method: "get", path: "/api/v1/admin/roles", summary: "Roles and the permission catalogue", tags: T, access: "staff", permission: ["roles.manage", "staff.manage"] }, async ({ req }) => {
    const roles = await db.role.findMany({ include: { permissions: true, _count: { select: { employees: true } } }, orderBy: { createdAt: "asc" } });
    return {
      roles: roles.map((x) => ({ id: x.id, key: x.key, name: x.name, isSystem: x.isSystem, permissions: x.permissions.map((p) => p.permissionKey), staff: x._count.employees })),
      groups: Object.entries(PERMISSION_GROUPS).map(([group, keys]) => ({ group, permissions: keys.map((k) => ({ key: k, label: pickText(PERMISSION_LABELS[k], req.ctx.locale) })) })),
    };
  });

  const roleBody = z.object({ name: requiredLocalizedText(60), permissions: z.array(z.string().refine(isPermission, "Unknown permission")).max(120) });
  route(r, svc, { method: "post", path: "/api/v1/admin/roles", summary: "Create a role", tags: T, access: "staff", permission: "roles.manage", sensitive: true, body: roleBody.extend({ key: z.string().regex(/^[a-z][a-z0-9_]{2,30}$/) }), status: 201 }, async ({ req, body }) => {
    const role = await db.role.create({ data: { key: body.key, name: body.name as never, permissions: { create: body.permissions.map((p) => ({ permissionKey: p })) } } });
    await audit(svc, req, { action: "role.create", entity: "Role", entityId: role.id, summary: body.key, after: body });
    return { id: role.id };
  });

  route(r, svc, { method: "put", path: "/api/v1/admin/roles/:id", summary: "Change a role's name and permissions", tags: T, access: "staff", permission: "roles.manage", sensitive: true, params: idParams, body: roleBody }, async ({ req, params, body }) => {
    const role = await db.role.findUnique({ where: { id: params.id }, include: { permissions: true } });
    if (!role) throw notFound();
    if (role.key === "owner") throw conflict("owner_role", "The owner role always has every permission");
    await db.$transaction([db.rolePermission.deleteMany({ where: { roleId: role.id } }), db.rolePermission.createMany({ data: body.permissions.map((p) => ({ roleId: role.id, permissionKey: p })) }), db.role.update({ where: { id: role.id }, data: { name: body.name as never } })]);
    await audit(svc, req, { action: "role.update", entity: "Role", entityId: role.id, summary: role.key, before: role.permissions.map((p) => p.permissionKey), after: body.permissions });
    return ok;
  });

  // ── Branches, warehouses, registers, delivery zones ──
  const branchBody = z.object({
    code: z.string().regex(/^[A-Z0-9-]{2,12}$/),
    name: requiredLocalizedText(80),
    address: localizedText(200),
    city: z.string().trim().min(2).max(80),
    phone: z.string().max(20).nullable().optional(),
    email: z.string().email().nullable().optional(),
    hours: z.record(z.string(), z.string().max(40)).default({}),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    isPickupPoint: z.boolean().default(true),
    hasRepairDesk: z.boolean().default(true),
    isActive: z.boolean().default(true),
    position: z.number().int().default(0),
  });
  route(r, svc, { method: "get", path: "/api/v1/admin/branches", summary: "Branches with their stock locations and tills", tags: T, access: "staff" }, async () =>
    db.branch.findMany({ orderBy: { position: "asc" }, include: { warehouses: true, registers: true } }),
  );
  route(r, svc, { method: "post", path: "/api/v1/admin/branches", summary: "Add a branch (with its shop-floor stock location)", tags: T, access: "staff", permission: "branches.manage", body: branchBody, status: 201 }, async ({ req, body }) => {
    const b = await db.branch.create({ data: { ...body, address: body.address as never, name: body.name as never, warehouses: { create: { code: `${body.code}-FLOOR`, name: `${body.city} store`, kind: "STORE" } } } });
    await audit(svc, req, { action: "branch.create", entity: "Branch", entityId: b.id, summary: body.code });
    clearCatalogCache();
    return { id: b.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/branches/:id", summary: "Edit a branch", tags: T, access: "staff", permission: "branches.manage", params: idParams, body: branchBody }, async ({ req, params, body }) => {
    await db.branch.update({ where: { id: params.id }, data: { ...body, address: body.address as never, name: body.name as never } });
    await audit(svc, req, { action: "branch.update", entity: "Branch", entityId: params.id, summary: body.code });
    return ok;
  });
  route(
    r,
    svc,
    { method: "post", path: "/api/v1/admin/warehouses", summary: "Add a stock location", tags: T, access: "staff", permission: "branches.manage", body: z.object({ code: z.string().regex(/^[A-Z0-9-]{2,20}$/), name: z.string().max(80), kind: z.enum(["STORE", "WAREHOUSE", "REPAIR"]), branchId: z.string().max(40).nullable(), sellsOnline: z.boolean(), priority: z.number().int().min(0).max(100) }), status: 201 },
    async ({ req, body }) => {
      const w = await db.warehouse.create({ data: body });
      await audit(svc, req, { action: "warehouse.create", entity: "Warehouse", entityId: w.id, summary: body.code });
      return { id: w.id };
    },
  );
  route(r, svc, { method: "patch", path: "/api/v1/admin/warehouses/:id", summary: "Edit a stock location", tags: T, access: "staff", permission: "branches.manage", params: idParams, body: z.object({ name: z.string().max(80), sellsOnline: z.boolean(), priority: z.number().int().min(0).max(100), isActive: z.boolean() }).partial() }, async ({ req, params, body }) => {
    await db.warehouse.update({ where: { id: params.id }, data: body });
    await audit(svc, req, { action: "warehouse.update", entity: "Warehouse", entityId: params.id, after: body });
    return ok;
  });
  route(r, svc, { method: "post", path: "/api/v1/admin/registers", summary: "Add a till to a branch", tags: T, access: "staff", permission: "branches.manage", body: z.object({ branchId: z.string().max(40), warehouseId: z.string().max(40), name: z.string().max(60), code: z.string().regex(/^[A-Z0-9-]{2,20}$/) }), status: 201 }, async ({ req, body }) => {
    const reg = await db.register.create({ data: body });
    await audit(svc, req, { action: "register.create", entity: "Register", entityId: reg.id, summary: body.code });
    return { id: reg.id };
  });

  const zoneBody = z.object({ name: requiredLocalizedText(80), cities: z.array(z.string().trim().min(2).max(60)).max(400), isFallback: z.boolean().default(false), priceMinor: z.number().int().min(0).max(100_000), freeOverMinor: z.number().int().min(0).nullable(), etaDaysMin: z.number().int().min(0).max(30), etaDaysMax: z.number().int().min(0).max(60), isActive: z.boolean().default(true), position: z.number().int().default(0) });
  route(r, svc, { method: "get", path: "/api/v1/admin/delivery-zones", summary: "Delivery zones", tags: T, access: "staff", permission: "settings.manage" }, async () => db.deliveryZone.findMany({ orderBy: { position: "asc" } }));
  route(r, svc, { method: "post", path: "/api/v1/admin/delivery-zones", summary: "Add a delivery zone", tags: T, access: "staff", permission: "settings.manage", body: zoneBody, status: 201 }, async ({ req, body }) => {
    if (body.isFallback) await db.deliveryZone.updateMany({ data: { isFallback: false } });
    const z1 = await db.deliveryZone.create({ data: { ...body, name: body.name as never } });
    await audit(svc, req, { action: "zone.create", entity: "DeliveryZone", entityId: z1.id });
    return { id: z1.id };
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/delivery-zones/:id", summary: "Edit a delivery zone", tags: T, access: "staff", permission: "settings.manage", params: idParams, body: zoneBody }, async ({ req, params, body }) => {
    if (body.isFallback) await db.deliveryZone.updateMany({ where: { NOT: { id: params.id } }, data: { isFallback: false } });
    await db.deliveryZone.update({ where: { id: params.id }, data: { ...body, name: body.name as never } });
    await audit(svc, req, { action: "zone.update", entity: "DeliveryZone", entityId: params.id });
    return ok;
  });

  // ── Settings ──
  route(r, svc, { method: "get", path: "/api/v1/admin/settings", summary: "Every store setting", tags: T, access: "staff", permission: ["settings.manage", "theme.manage"] }, async () => {
    const out: Record<string, unknown> = {};
    for (const key of SETTING_KEYS) out[key] = await getSetting(db, key);
    return out;
  });
  route(r, svc, { method: "put", path: "/api/v1/admin/settings/:key", summary: "Save one group of settings", tags: T, access: "staff", permission: ["settings.manage", "theme.manage"], params: z.object({ key: z.string().refine(isSettingKey) }), body: z.record(z.string(), z.unknown()) }, async ({ req, params, body }) => {
    const key = params.key as SettingKey;
    const perms = req.ctx.staff!.permissions;
    if (key === "theme" ? !perms.has("theme.manage") && !perms.has("settings.manage") : !perms.has("settings.manage")) throw new HttpError(403, "forbidden");
    if ((key === "tax" || key === "invoices") && (!req.ctx.staffElevatedUntil || req.ctx.staffElevatedUntil < svc.now())) throw new HttpError(403, "confirm_password", "Confirm your password to change tax or invoice settings");
    const before = await getSetting(db, key);
    const saved = await saveSetting(db, key, body, req.ctx.staff!.id);
    clearHomeCache();
    clearCatalogCache();
    await audit(svc, req, { action: "settings.update", entity: "Setting", entityId: key, before, after: saved });
    return saved;
  });

  // ── Audit log and system status ──
  route(
    r,
    svc,
    { method: "get", path: "/api/v1/admin/audit", summary: "Who did what in the admin", tags: T, access: "staff", permission: "audit.view", query: z.object({ entity: z.string().max(40).optional(), actorId: z.string().max(40).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) }) },
    async ({ query }) => {
      const where = { entity: query.entity, actorId: query.actorId };
      const [total, rows] = await Promise.all([db.auditLog.count({ where }), db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (query.page - 1) * 50, take: 50 })]);
      const actors = await db.user.findMany({ where: { id: { in: [...new Set(rows.map((x) => x.actorId).filter((x): x is string => Boolean(x)))] } }, select: { id: true, name: true } });
      return { total, rows: rows.map((x) => ({ ...x, actor: actors.find((a) => a.id === x.actorId)?.name ?? null })) };
    },
  );

  route(r, svc, { method: "get", path: "/api/v1/admin/system", summary: "Connected services: payments, messages, invoices, storage, jobs", tags: T, access: "staff", permission: "settings.manage" }, async () => {
    const [outbox, failedEvents] = await Promise.all([db.outboxMessage.groupBy({ by: ["status", "channel"], _count: { _all: true } }), db.paymentEvent.count({ where: { error: { not: null } } })]);
    return {
      payments: { environment: svc.payments.environment, providers: svc.payments.status() },
      messages: { email: Boolean(svc.env.SMTP_URL), sms: Boolean(svc.env.TWILIO_ACCOUNT_SID && svc.env.TWILIO_AUTH_TOKEN && svc.env.TWILIO_FROM), whatsapp: Boolean(svc.env.WHATSAPP_TOKEN && svc.env.WHATSAPP_PHONE_NUMBER_ID), outbox: outbox.map((o) => ({ status: o.status, channel: o.channel, count: o._count._all })) },
      invoices: { morning: Boolean(svc.env.MORNING_API_KEY && svc.env.MORNING_API_SECRET), environment: svc.env.MORNING_ENV },
      storage: svc.storage.driver,
      jobs: svc.jobs.kind,
      realtime: svc.env.REDIS_URL ? "redis" : "memory",
      paymentEventErrors: failedEvents,
      sandboxWarning: svc.payments.available().some((p) => p.code === "sandbox"),
      keyFingerprint: sha256(svc.env.appSecret).slice(0, 8),
    };
  });

  route(r, svc, { method: "get", path: "/api/v1/admin/outbox", summary: "Messages sent and waiting (email, SMS, WhatsApp)", tags: T, access: "staff", permission: ["settings.manage", "customers.view"], query: z.object({ status: z.string().max(20).optional() }) }, async ({ query }) =>
    db.outboxMessage.findMany({ where: { status: query.status }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, channel: true, to: true, template: true, status: true, subject: true, error: true, attempts: true, createdAt: true, sentAt: true } }),
  );

  return r;
}
