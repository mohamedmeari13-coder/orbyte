/**
 * The tracking token an order was placed with, kept in this browser so the confirmation and order
 * pages open without signing in. Only the last 20 orders are kept.
 */
const KEY = "ob_orders";

type Saved = { number: string; token: string; at: number }[];

function read(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Saved;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function rememberOrder(number: string, token: string) {
  const rest = read().filter((o) => o.number !== number);
  localStorage.setItem(KEY, JSON.stringify([{ number, token, at: Date.now() }, ...rest].slice(0, 20)));
}

export function orderToken(number: string): string | undefined {
  return read().find((o) => o.number === number)?.token;
}

/** Codes typed in the cart, carried to checkout. */
export const CODES_KEY = "ob_codes";
export function savedCodes(): { promoCode?: string; giftCardCode?: string } {
  try {
    return JSON.parse(sessionStorage.getItem(CODES_KEY) ?? "{}") as { promoCode?: string; giftCardCode?: string };
  } catch {
    return {};
  }
}
export function saveCodes(codes: { promoCode?: string; giftCardCode?: string }) {
  sessionStorage.setItem(CODES_KEY, JSON.stringify(codes));
}
