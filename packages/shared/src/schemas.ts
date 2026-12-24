import { z } from "zod";
import { LOCALES } from "./locales";
import { normalizeImei, normalizeSerial, parsePhone, postalCodeValid } from "./validators";

/** Input shapes shared by the storefront forms, the POS and the API (which re-checks everything). */
export const emailSchema = z.string().trim().toLowerCase().email().max(160);

export const phoneSchema = z
  .string()
  .trim()
  .max(30)
  .transform((v, ctx) => {
    const p = parsePhone(v);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "Enter an Israeli phone number, e.g. 050-123-4567" });
      return z.NEVER;
    }
    return p.e164;
  });

export const imeiSchema = z
  .string()
  .trim()
  .max(30)
  .transform((v, ctx) => {
    const imei = normalizeImei(v);
    if (!imei) {
      ctx.addIssue({ code: "custom", message: "An IMEI has 15 digits and a valid check digit (dial *#06# on the phone)" });
      return z.NEVER;
    }
    return imei;
  });

export const serialSchema = z
  .string()
  .trim()
  .max(40)
  .transform((v, ctx) => {
    const s = normalizeSerial(v);
    if (!s) {
      ctx.addIssue({ code: "custom", message: "Serial numbers use letters, digits and dashes (4 to 40)" });
      return z.NEVER;
    }
    return s;
  });

/** An Israeli delivery address. */
export const addressSchema = z.object({
  city: z.string().trim().min(2).max(60),
  street: z.string().trim().min(2).max(80),
  houseNumber: z.string().trim().min(1).max(10),
  apartment: z.string().trim().max(10).optional(),
  entrance: z.string().trim().max(10).optional(),
  floor: z.string().trim().max(10).optional(),
  postalCode: z
    .string()
    .trim()
    .max(10)
    .optional()
    .refine((v) => !v || postalCodeValid(v), "Israeli postal codes have 7 digits"),
  notes: z.string().trim().max(300).optional(),
});
export type Address = z.infer<typeof addressSchema>;

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  phone: phoneSchema,
});

export const localeSchema = z.enum(LOCALES);

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(200)
  .refine((v) => /[A-Za-z֐-׿؀-ۿ]/.test(v) && /\d/.test(v), "Use letters and at least one digit");

/** One line of an Israeli address, as printed on receipts and labels. */
export function formatAddress(a: Address): string {
  const unit = [a.entrance && `entrance ${a.entrance}`, a.floor && `floor ${a.floor}`, a.apartment && `apt ${a.apartment}`].filter(Boolean).join(", ");
  return [`${a.street} ${a.houseNumber}`, unit, `${a.city}${a.postalCode ? ` ${a.postalCode}` : ""}`].filter(Boolean).join(", ");
}
