import type { AppEnv } from "../../config/env";
import type { Fetcher } from "./http";
import { PROVIDER_CODES, type ProviderCode, type ProviderEnvironment } from "./currencies";
import { cardcomAdapter } from "./providers/cardcom";
import { growAdapter } from "./providers/grow";
import { payplusAdapter } from "./providers/payplus";
import { tranzilaAdapter } from "./providers/tranzila";
import { sandboxAdapter } from "./sandbox";
import type { PaymentAdapter } from "./types";

export interface ProviderInfo {
  code: ProviderCode;
  label: { en: string; ar: string; he: string };
  configured: boolean;
  enabled: boolean;
  refundsByApi: boolean;
}

export interface PaymentRegistry {
  readonly environment: ProviderEnvironment;
  get(code: string): PaymentAdapter | undefined;
  /** Providers switched on in PAYMENT_PROVIDERS whose keys are present, in that order. */
  available(): PaymentAdapter[];
  /** Every provider and whether it is ready, for the admin's payments page. */
  status(): ProviderInfo[];
}

export const PROVIDER_LABELS: Record<ProviderCode, ProviderInfo["label"]> = {
  sandbox: { en: "Test payment (development only)", ar: "دفع تجريبي (للتطوير فقط)", he: "תשלום בדיקה (לפיתוח בלבד)" },
  payplus: { en: "Card payment (PayPlus)", ar: "الدفع بالبطاقة (PayPlus)", he: "תשלום בכרטיס (PayPlus)" },
  cardcom: { en: "Card payment (Cardcom)", ar: "الدفع بالبطاقة (Cardcom)", he: "תשלום בכרטיס (Cardcom)" },
  tranzila: { en: "Card payment (Tranzila)", ar: "الدفع بالبطاقة (Tranzila)", he: "תשלום בכרטיס (Tranzila)" },
  grow: { en: "Card or Bit (Grow)", ar: "بطاقة أو Bit (Grow)", he: "כרטיס או ביט (Grow)" },
};

/** The database's name for each provider. */
export const PROVIDER_ENUM = { sandbox: "SANDBOX", payplus: "PAYPLUS", cardcom: "CARDCOM", tranzila: "TRANZILA", grow: "MESHULAM" } as const;

export function createPaymentRegistry(env: AppEnv, fetcher: Fetcher = (url, init) => fetch(url, init)): PaymentRegistry {
  const mode: ProviderEnvironment = env.PAYMENT_ENV;
  const sandboxAllowed = !env.isProduction || env.ALLOW_SANDBOX_PAYMENTS;
  const adapters = new Map<ProviderCode, PaymentAdapter>();
  const configured: Record<ProviderCode, boolean> = {
    sandbox: sandboxAllowed,
    payplus: Boolean(env.PAYPLUS_API_KEY && env.PAYPLUS_SECRET_KEY && env.PAYPLUS_PAGE_UID),
    cardcom: Boolean(env.CARDCOM_TERMINAL_NUMBER && env.CARDCOM_API_NAME),
    tranzila: Boolean(env.TRANZILA_TERMINAL_NAME && env.TRANZILA_APP_KEY && env.TRANZILA_SECRET),
    grow: Boolean(env.GROW_USER_ID && env.GROW_PAGE_CODE),
  };
  if (configured.sandbox) adapters.set("sandbox", sandboxAdapter({ secret: env.appSecret, webUrl: env.PUBLIC_WEB_URL }));
  if (configured.payplus) adapters.set("payplus", payplusAdapter({ API_KEY: env.PAYPLUS_API_KEY!, SECRET_KEY: env.PAYPLUS_SECRET_KEY!, PAYMENT_PAGE_UID: env.PAYPLUS_PAGE_UID! }, mode, fetcher));
  if (configured.cardcom) adapters.set("cardcom", cardcomAdapter({ TERMINAL_NUMBER: env.CARDCOM_TERMINAL_NUMBER!, API_NAME: env.CARDCOM_API_NAME!, API_PASSWORD: env.CARDCOM_API_PASSWORD }, fetcher));
  if (configured.tranzila) adapters.set("tranzila", tranzilaAdapter({ TERMINAL_NAME: env.TRANZILA_TERMINAL_NAME!, APP_KEY: env.TRANZILA_APP_KEY!, SECRET: env.TRANZILA_SECRET!, HANDSHAKE: env.TRANZILA_HANDSHAKE }, fetcher));
  if (configured.grow) adapters.set("grow", growAdapter({ USER_ID: env.GROW_USER_ID!, PAGE_CODE: env.GROW_PAGE_CODE! }, mode, fetcher));
  const enabled = env.paymentProviders.filter((c): c is ProviderCode => (PROVIDER_CODES as readonly string[]).includes(c));
  return {
    environment: mode,
    get: (code) => (enabled.includes(code as ProviderCode) ? adapters.get(code as ProviderCode) : undefined),
    available: () => enabled.map((c) => adapters.get(c)).filter((a): a is PaymentAdapter => Boolean(a)),
    status: () =>
      PROVIDER_CODES.map((code) => ({
        code,
        label: PROVIDER_LABELS[code],
        configured: configured[code],
        enabled: enabled.includes(code) && adapters.has(code),
        refundsByApi: code === "sandbox" || code === "payplus" || code === "grow" || (code === "cardcom" && Boolean(env.CARDCOM_API_PASSWORD)),
      })),
  };
}
