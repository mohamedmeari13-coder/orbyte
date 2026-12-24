/** Currencies the payment adapters can send. The store sells in shekels; the others are kept for providers' own codes. */
export const minorUnits = { ILS: 2, USD: 2, EUR: 2, GBP: 2 } as const;
export type CurrencyCode = keyof typeof minorUnits;
export const isCurrencyCode = (v: unknown): v is CurrencyCode => typeof v === "string" && v in minorUnits;

/** Test terminals and sandboxes, or the live accounts. */
export type ProviderEnvironment = "test" | "live";

/** Online card payment providers. "sandbox" is the local test page (development and tests only). */
export const PROVIDER_CODES = ["sandbox", "payplus", "cardcom", "tranzila", "grow"] as const;
export type ProviderCode = (typeof PROVIDER_CODES)[number];
