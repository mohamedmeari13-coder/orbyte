import { z } from "zod";

/**
 * Every setting the API reads from the environment, checked once at start-up. In production a
 * missing or weak secret stops the server instead of running insecurely. Provider keys are optional:
 * a provider without keys is simply not offered.
 */
const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().default(4070),
    DATABASE_URL: z.string().default("postgresql://postgres:postgres@127.0.0.1:5480/postgres?sslmode=disable"),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    REDIS_URL: z.string().optional(),
    PUBLIC_WEB_URL: z.string().url().default("http://localhost:3070"),
    API_PUBLIC_URL: z.string().url().default("http://localhost:4070"),
    APP_SECRET: z.string().optional(),
    COOKIE_SECURE: z.string().optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    LOCAL_STORAGE_DIR: z.string().default("../../.data/uploads"),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().default("auto"),
    S3_BUCKET: z.string().optional(),
    S3_PRIVATE_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    /** Public (CDN) address of the public bucket, e.g. https://cdn.example.com */
    MEDIA_PUBLIC_URL: z.string().optional(),

    // Messages
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().default("Orbyte <orders@example.com>"),
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_FROM: z.string().optional(),
    WHATSAPP_TOKEN: z.string().optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),

    // Online payments (hosted payment pages: card numbers never reach this server)
    PAYMENT_PROVIDERS: z.string().default("sandbox"),
    /** "test" uses the providers' test terminals and sandboxes; "live" takes real money. */
    PAYMENT_ENV: z.enum(["test", "live"]).default("test"),
    PAYPLUS_API_KEY: z.string().optional(),
    PAYPLUS_SECRET_KEY: z.string().optional(),
    PAYPLUS_PAGE_UID: z.string().optional(),
    CARDCOM_TERMINAL_NUMBER: z.string().optional(),
    CARDCOM_API_NAME: z.string().optional(),
    CARDCOM_API_PASSWORD: z.string().optional(),
    TRANZILA_TERMINAL_NAME: z.string().optional(),
    TRANZILA_APP_KEY: z.string().optional(),
    TRANZILA_SECRET: z.string().optional(),
    TRANZILA_HANDSHAKE: z.string().optional(),
    GROW_USER_ID: z.string().optional(),
    GROW_PAGE_CODE: z.string().optional(),

    // Accounting: Morning (Green Invoice) issues the legal invoice documents when connected.
    MORNING_API_KEY: z.string().optional(),
    MORNING_API_SECRET: z.string().optional(),
    MORNING_ENV: z.enum(["sandbox", "production"]).default("sandbox"),

    /** Run the background worker inside the API process (default) or only in a separate worker. */
    RUN_WORKER: z.string().optional(),
    /** Allows the development-only test payment page outside development (staging demos). */
    ALLOW_SANDBOX_PAYMENTS: bool,
  })
  .transform((v) => ({
    ...v,
    isProduction: v.NODE_ENV === "production",
    isTest: v.NODE_ENV === "test",
    cookieSecure: v.COOKIE_SECURE ? v.COOKIE_SECURE === "true" : v.NODE_ENV === "production",
    paymentProviders: v.PAYMENT_PROVIDERS.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    runWorker: v.RUN_WORKER ? v.RUN_WORKER === "true" : true,
  }));

export type Env = z.infer<typeof schema>;

const DEV_SECRET = "orbyte-development-secret-do-not-use-in-production-0001";

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env & { appSecret: string } {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${lines}`);
  }
  const env = parsed.data;
  const problems: string[] = [];
  if (env.isProduction) {
    if (!env.APP_SECRET || env.APP_SECRET.length < 32) problems.push("APP_SECRET must be at least 32 random characters");
    if (env.DATABASE_URL.includes("127.0.0.1:5480")) problems.push("DATABASE_URL points at the local development database");
    if (env.paymentProviders.includes("sandbox") && !env.ALLOW_SANDBOX_PAYMENTS) problems.push("the sandbox payment provider cannot run in production");
    if (env.STORAGE_DRIVER === "s3" && (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)) {
      problems.push("S3 storage needs S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY");
    }
    if (!env.PUBLIC_WEB_URL.startsWith("https://")) problems.push("PUBLIC_WEB_URL must use https:// in production");
  }
  if (problems.length > 0) throw new Error(`Unsafe production settings:\n  ${problems.join("\n  ")}`);
  return { ...env, appSecret: env.APP_SECRET || DEV_SECRET };
}

export type AppEnv = ReturnType<typeof loadEnv>;
