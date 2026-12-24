import type { Locale, Permission } from "@orbyte/shared";
import type { AppEnv } from "../config/env";
import type { Db } from "./db";
import type { EventBus } from "./events";
import type { Jobs } from "./queue";
import type { Logger } from "./logger";
import type { RateLimiter } from "./rate-limit";
import type { Storage } from "./storage";
import type { PaymentRegistry } from "../modules/payments/registry";

/** Everything a module needs, created once at start-up (and once per test). */
export interface Services {
  env: AppEnv;
  db: Db;
  logger: Logger;
  jobs: Jobs;
  limiter: RateLimiter;
  storage: Storage;
  payments: PaymentRegistry;
  /** Live updates for the admin and the tills (stock, orders, repairs). */
  events: EventBus;
  /** Current time; tests replace it to check expiry and holds. */
  now: () => Date;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  locale: string;
}

export interface CustomerUser extends AuthUser {
  customerId: string;
}

export interface StaffUser extends AuthUser {
  employeeId: string;
  branchId: string | null;
  roleKey: string;
  permissions: Set<Permission>;
  totpEnabled: boolean;
}

export interface RequestContext {
  requestId: string;
  ip: string;
  locale: Locale;
  customer?: CustomerUser;
  customerSessionId?: string;
  staff?: StaffUser;
  staffSessionId?: string;
  staffElevatedUntil?: Date | null;
  /** Anonymous visitor id (cart, wishlist, saved builds before sign-in). */
  guestToken?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx: RequestContext;
      rawBody?: Buffer;
    }
  }
}
