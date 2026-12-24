import { toDecimal, type Fetcher } from "../payments/http";

/*
 * Morning (formerly Green Invoice, חשבונית ירוקה). Ported from the LUXÉRA project, which wrote it
 * from Morning's published OpenAPI file (developers.morning.co, read 2026-12-17). Not yet tried
 * against Morning's sandbox: that needs the owner's sandbox keys.
 *
 * - Keys: an API key's client id and secret, exchanged for a bearer token valid one hour.
 * - Documents: POST {api}/documents. 320 = tax invoice / receipt, 330 = credit invoice linked to
 *   the original with linkType "cancel".
 * - Morning has no idempotency key, so the store writes its own record first and a lost answer is
 *   left for a person to check instead of being sent again.
 */
const HOSTS = {
  live: { idp: "https://api.morning.co", api: "https://api.greeninvoice.co.il/api/v1" },
  test: { idp: "https://api.sandbox.morning.dev", api: "https://sandbox.d.greeninvoice.co.il/api/v1" },
} as const;

export class InvoiceError extends Error {
  constructor(
    message: string,
    /** True when the request may have reached Morning: never retried automatically. */
    readonly uncertain: boolean,
  ) {
    super(message);
  }
}

export interface MorningLine {
  description: string;
  sku?: string;
  quantity: number;
  unitMinor: number;
}

export interface MorningDocument {
  kind: "invoice" | "credit_note";
  lang: "he" | "en";
  date: string;
  client: { name: string; taxId?: string | null; email?: string | null; phone?: string | null; address?: string | null; city?: string | null };
  lines: MorningLine[];
  vatPercent: number;
  payments: { date: string; amountMinor: number; method: "card" | "cash" | "other"; last4?: string | null; installments?: number | null }[];
  linkedDocumentId?: string;
  remarks?: string;
}

export function documentBody(input: MorningDocument, mode: "test" | "live") {
  const money = (minor: number) => Number(toDecimal(minor, "ILS"));
  return {
    type: input.kind === "credit_note" ? 330 : 320,
    lang: input.lang,
    currency: "ILS",
    vatType: 0,
    date: input.date,
    remarks: input.remarks,
    signed: true,
    rounding: false,
    client: {
      name: input.client.name,
      ...(input.client.taxId && { taxId: input.client.taxId }),
      emails: mode === "live" && input.client.email ? [input.client.email] : [],
      ...(input.client.address && { address: input.client.address }),
      ...(input.client.city && { city: input.client.city }),
      country: "IL",
      ...(input.client.phone && { mobile: input.client.phone }),
      add: false,
    },
    income: input.lines.map((l) => ({
      description: l.description.slice(0, 200),
      ...(l.sku && { catalogNum: l.sku }),
      quantity: l.quantity,
      price: money(l.unitMinor),
      currency: "ILS",
      vatType: 1,
      vatRate: input.vatPercent / 100,
    })),
    ...(input.payments.length > 0 && {
      payment: input.payments.map((p) => ({
        date: p.date,
        price: money(p.amountMinor),
        currency: "ILS",
        ...(p.method === "cash"
          ? { type: 1 }
          : p.method === "card"
            ? { type: 3, ...(p.last4 && /^\d{4}$/.test(p.last4) ? { cardNum: p.last4 } : {}), dealType: (p.installments ?? 1) > 1 ? 2 : 1, numPayments: Math.min(Math.max(p.installments ?? 1, 1), 36) }
            : { type: 11 }),
      })),
    }),
    ...(input.linkedDocumentId && { linkedDocumentIds: [input.linkedDocumentId], linkType: "cancel" }),
  };
}

export function morningClient(opts: { mode: "test" | "live"; clientId: string; clientSecret: string; fetcher?: Fetcher }) {
  const fetcher: Fetcher = opts.fetcher ?? ((url, init) => fetch(url, init));
  const host = HOSTS[opts.mode];
  let token: { value: string; until: number } | null = null;

  async function send(url: string, init: RequestInit, sent: boolean) {
    let response: Response;
    try {
      response = await fetcher(url, { ...init, signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new InvoiceError("Morning could not be reached", sent);
    }
    const text = await response.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      json = null;
    }
    if (response.status >= 500) throw new InvoiceError(`Morning answered ${response.status}`, sent);
    return { status: response.status, json };
  }

  const refusal = (status: number, json: Record<string, unknown> | null) =>
    new InvoiceError(`Morning refused (${status}${json?.errorMessage ? `, ${String(json.errorCode ?? "")} ${String(json.errorMessage)}` : ""})`, false);

  async function accessToken() {
    if (token && token.until > Date.now() + 60_000) return token.value;
    const reply = await send(
      `${host.idp}/idp/v1/oauth/token`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grant_type: "client_credentials", client_id: opts.clientId, client_secret: opts.clientSecret }) },
      false,
    );
    if (reply.status !== 200 || typeof reply.json?.accessToken !== "string") throw refusal(reply.status, reply.json);
    token = { value: reply.json.accessToken, until: Number(reply.json.expiresAt) * 1000 };
    return token.value;
  }

  return {
    mode: opts.mode,
    async issue(input: MorningDocument) {
      const bearer = await accessToken();
      const reply = await send(
        `${host.api}/documents`,
        { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` }, body: JSON.stringify(documentBody(input, opts.mode)) },
        true,
      );
      if (reply.status === 401) token = null;
      if (reply.status !== 200 && reply.status !== 201) throw refusal(reply.status, reply.json);
      const id = reply.json?.id;
      if (typeof id !== "string") throw new InvoiceError("Morning's answer was not understood", true);
      const url = (reply.json?.url ?? {}) as Record<string, string>;
      const link = [url.he, url.origin, url.en].find((u) => typeof u === "string" && u.startsWith("https://"));
      return { id, number: String(reply.json?.number ?? ""), url: link ?? null };
    },
  };
}
