import { normalizeDigits } from "./text";

/**
 * Checks for the identifiers an electronics shop handles: IMEI numbers, EAN-13 barcodes, Israeli
 * phone numbers, ID and company numbers, and postal codes. All of them are pure functions with
 * unit tests, used by the API, the admin forms and the POS scanner.
 */

/** Luhn check digit validity (IMEI, card-like numbers). */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** A 15-digit IMEI with a valid check digit. Spaces, dashes and slashes are ignored. */
export function normalizeImei(input: string): string | null {
  const d = normalizeDigits(input).replace(/[\s\-/]/g, "");
  return /^\d{15}$/.test(d) && luhnValid(d) ? d : null;
}

/** The check digit for the first 12 digits of an EAN-13 code. */
export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) throw new Error("EAN-13 needs 12 digits before the check digit");
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += (first12.charCodeAt(i) - 48) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function ean13Valid(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/** Codes a scanner may read: EAN-13, UPC-A (12 digits) or EAN-8. UPC-A becomes EAN-13 with a leading 0. */
export function normalizeBarcode(input: string): string | null {
  const d = normalizeDigits(input).replace(/\s/g, "");
  if (/^\d{12}$/.test(d)) return ean13Valid(`0${d}`) ? `0${d}` : null;
  if (/^\d{13}$/.test(d)) return ean13Valid(d) ? d : null;
  if (/^\d{8}$/.test(d)) {
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += (d.charCodeAt(i) - 48) * (i % 2 === 0 ? 3 : 1);
    return (10 - (sum % 10)) % 10 === Number(d[7]) ? d : null;
  }
  return null;
}

/**
 * An in-store barcode for goods without a manufacturer code. Prefix 29 is reserved by GS1 for
 * restricted (in-store) circulation, so it can never clash with a real product's barcode.
 */
export function internalBarcode(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 0 || sequence > 9_999_999_999) throw new Error("sequence out of range");
  const body = `29${String(sequence).padStart(10, "0")}`;
  return body + ean13CheckDigit(body);
}

export interface PhoneNumber {
  /** E.164, e.g. +972501234567 */
  e164: string;
  /** As people write it locally, e.g. 050-123-4567 */
  display: string;
  mobile: boolean;
}

/**
 * Israeli numbers in any common spelling: 050-1234567, 0501234567, +972 50 123 4567, 972501234567,
 * and landlines (02, 03, 04, 08, 09, 07X). 059 and 056 mobile numbers are Palestinian (+970).
 */
export function parsePhone(input: string): PhoneNumber | null {
  let d = normalizeDigits(input).replace(/[\s\-().]/g, "");
  let country = "972";
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("972") || d.startsWith("970")) {
    country = d.slice(0, 3);
    d = `0${d.slice(3)}`;
  }
  if (!/^0\d{8,9}$/.test(d)) return null;
  const mobile = /^05\d{8}$/.test(d);
  const landline = /^0[23489]\d{7}$/.test(d) || /^07\d{8}$/.test(d);
  if (!mobile && !landline) return null;
  if (mobile && /^05[69]/.test(d)) country = "970";
  const national = d.slice(1);
  const display = mobile || d.startsWith("07") ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return { e164: `+${country}${national}`, display, mobile };
}

/**
 * Israeli ID numbers (teudat zehut) and company numbers (ח.פ.) share the same 9-digit check:
 * shorter numbers are padded with leading zeros.
 */
export function israeliIdValid(input: string): boolean {
  const d = normalizeDigits(input).replace(/\D/g, "");
  if (d.length < 5 || d.length > 9) return false;
  const id = d.padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let v = (id.charCodeAt(i) - 48) * ((i % 2) + 1);
    if (v > 9) v -= 9;
    sum += v;
  }
  return sum % 10 === 0;
}

/** Israeli postal codes have seven digits. */
export function postalCodeValid(input: string): boolean {
  return /^\d{7}$/.test(normalizeDigits(input).replace(/\s/g, ""));
}

/** Serial numbers: letters, digits and dashes, 4-40 characters, stored in upper case. */
export function normalizeSerial(input: string): string | null {
  const s = normalizeDigits(input).trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9][A-Z0-9\-/]{3,39}$/.test(s) ? s : null;
}
