import { resolve } from "node:path";
import { Redis } from "ioredis";
import type { AppEnv } from "./config/env";
import type { Services } from "./lib/context";
import { createDb } from "./lib/db";
import { memoryBus, redisBus } from "./lib/events";
import { createLogger } from "./lib/logger";
import { bullJobs, memoryJobs } from "./lib/queue";
import { memoryLimiter, redisLimiter } from "./lib/rate-limit";
import { repoRoot } from "./lib/root";
import { localStorage, s3Storage } from "./lib/storage";
import { createPaymentRegistry } from "./modules/payments/registry";
import { registerJobs } from "./jobs";

export async function createServices(env: AppEnv, overrides: Partial<Services> = {}): Promise<Services & { close(): Promise<void> }> {
  const logger = overrides.logger ?? createLogger(env.LOG_LEVEL);
  const db = overrides.db ?? createDb(env.DATABASE_URL, env.DATABASE_POOL_MAX);
  const redis = env.REDIS_URL && !overrides.limiter ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 }) : null;
  const jobs = overrides.jobs ?? (env.REDIS_URL ? await bullJobs(env.REDIS_URL, logger, env.runWorker) : memoryJobs(logger));
  const limiter = overrides.limiter ?? (redis ? redisLimiter(redis) : memoryLimiter());
  const storage = overrides.storage ?? (env.STORAGE_DRIVER === "s3" ? s3Storage(env) : localStorage(env, resolve(repoRoot(import.meta.url), "apps/api", env.LOCAL_STORAGE_DIR)));
  const payments = overrides.payments ?? createPaymentRegistry(env);
  const events = overrides.events ?? (env.REDIS_URL ? await redisBus(env.REDIS_URL, logger) : memoryBus());
  const svc: Services = { env, db, logger, jobs, limiter, storage, payments, events, now: overrides.now ?? (() => new Date()) };
  return {
    ...svc,
    async close() {
      await jobs.close();
      await events.close();
      await redis?.quit().catch(() => undefined);
      await db.$disconnect();
    },
  };
}

export async function startJobs(svc: Services) {
  const schedule = registerJobs(svc);
  if (!svc.env.runWorker) return;
  for (const [name, every] of schedule) await svc.jobs.repeat(name, every);
  await svc.jobs.start();
}
