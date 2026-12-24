import type { Request, Response } from "express";
import { isLocale, isPermission, type Permission } from "@orbyte/shared";
import type { UserKind } from "../generated/prisma/enums";
import type { Services } from "./context";
import { clearCookie, cookieOptions, COOKIES, readCookies } from "./cookies";
import { randomToken, sha256 } from "./crypto";

export const CUSTOMER_SESSION_DAYS = 30;
export const STAFF_SESSION_HOURS = 12;
export const STAFF_IDLE_MINUTES = 120;

export async function createSession(svc: Services, req: Request, res: Response, userId: string, kind: UserKind): Promise<string> {
  const token = randomToken(32);
  const now = svc.now();
  const lifetime = kind === "STAFF" ? STAFF_SESSION_HOURS * 3600_000 : CUSTOMER_SESSION_DAYS * 86_400_000;
  const session = await svc.db.session.create({
    data: {
      tokenHash: sha256(token),
      userId,
      kind,
      expiresAt: new Date(now.getTime() + lifetime),
      ip: req.ctx.ip,
      userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300),
      // A staff member who just typed their password counts as confirmed for sensitive actions.
      elevatedUntil: kind === "STAFF" ? new Date(now.getTime() + 10 * 60_000) : null,
    },
  });
  res.cookie(kind === "STAFF" ? COOKIES.staff : COOKIES.customer, token, cookieOptions(svc.env, lifetime, kind === "STAFF" ? "strict" : "lax"));
  return session.id;
}

export async function endSession(svc: Services, req: Request, res: Response, kind: UserKind) {
  const id = kind === "STAFF" ? req.ctx.staffSessionId : req.ctx.customerSessionId;
  if (id) await svc.db.session.update({ where: { id }, data: { revokedAt: svc.now() } }).catch(() => undefined);
  clearCookie(res, svc.env, kind === "STAFF" ? COOKIES.staff : COOKIES.customer);
}

/** The staff member behind a session token, or null. Used by HTTP requests and the WebSocket. */
export async function staffFromToken(svc: Services, token: string | undefined) {
  if (!token) return null;
  const now = svc.now();
  const s = await svc.db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { employee: { include: { role: { include: { permissions: true } } } } } } },
  });
  if (!s || s.kind !== "STAFF" || s.revokedAt || s.expiresAt <= now) return null;
  if (now.getTime() - s.lastSeenAt.getTime() > STAFF_IDLE_MINUTES * 60_000) return null;
  const emp = s.user.employee;
  if (!s.user.isActive || s.user.kind !== "STAFF" || !emp) return null;
  const permissions = new Set<Permission>(emp.role.permissions.map((p) => p.permissionKey).filter(isPermission));
  return {
    session: s,
    staff: {
      id: s.user.id,
      email: s.user.email,
      name: s.user.name,
      locale: s.user.locale,
      employeeId: emp.id,
      branchId: emp.branchId,
      roleKey: emp.role.key,
      permissions,
      totpEnabled: Boolean(s.user.totpEnabledAt),
    },
  };
}

/** Loads the customer and staff behind the request's cookies into req.ctx. */
export async function loadSessions(svc: Services, req: Request, res: Response) {
  const cookies = readCookies(req);
  const guest = cookies[COOKIES.guest];
  req.ctx.guestToken = guest && /^[\w-]{20,80}$/.test(guest) ? guest : undefined;
  const now = svc.now();

  const customerToken = cookies[COOKIES.customer];
  if (customerToken) {
    const s = await svc.db.session.findUnique({ where: { tokenHash: sha256(customerToken) }, include: { user: { include: { customer: true } } } });
    if (s && s.kind === "CUSTOMER" && !s.revokedAt && s.expiresAt > now && s.user.isActive && s.user.customer) {
      req.ctx.customer = { id: s.user.id, email: s.user.email, name: s.user.name, locale: s.user.locale, customerId: s.user.customer.id };
      req.ctx.customerSessionId = s.id;
      if (isLocale(s.user.locale) && !req.headers["x-locale"]) req.ctx.locale = s.user.locale;
      // Sliding expiry, written at most every 10 minutes.
      if (now.getTime() - s.lastSeenAt.getTime() > 10 * 60_000) {
        const lifetime = CUSTOMER_SESSION_DAYS * 86_400_000;
        await svc.db.session.update({ where: { id: s.id }, data: { lastSeenAt: now, expiresAt: new Date(now.getTime() + lifetime) } });
        res.cookie(COOKIES.customer, customerToken, cookieOptions(svc.env, lifetime));
      }
    } else {
      clearCookie(res, svc.env, COOKIES.customer);
    }
  }

  const staffToken = cookies[COOKIES.staff];
  if (staffToken) {
    const found = await staffFromToken(svc, staffToken);
    if (found) {
      req.ctx.staff = found.staff;
      req.ctx.staffSessionId = found.session.id;
      req.ctx.staffElevatedUntil = found.session.elevatedUntil;
      if (now.getTime() - found.session.lastSeenAt.getTime() > 60_000) {
        await svc.db.session.update({ where: { id: found.session.id }, data: { lastSeenAt: now } });
      }
    } else {
      clearCookie(res, svc.env, COOKIES.staff);
    }
  }
}

/** The visitor's anonymous id, created on first use. */
export function ensureGuestToken(svc: Services, req: Request, res: Response): string {
  if (req.ctx.guestToken) return req.ctx.guestToken;
  const token = randomToken(24);
  req.ctx.guestToken = token;
  res.cookie(COOKIES.guest, token, cookieOptions(svc.env, 365 * 86_400_000));
  return token;
}
