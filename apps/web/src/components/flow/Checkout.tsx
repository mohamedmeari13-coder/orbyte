"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, newIdempotencyKey } from "@/lib/client-api";
import { href, money } from "@/lib/format";
import { hoursToday } from "@/lib/hours";
import { rememberOrder, saveCodes, savedCodes } from "@/lib/orders";
import { useStore } from "@/lib/store-context";
import type { Cart } from "@/lib/types";
import { PinIcon, ShieldIcon, TruckIcon } from "../Icons";
import { ProductVisual } from "../product/ProductVisual";
import { QuoteProblems, Summary } from "./Summary";

interface Account {
  customer: { name: string; email: string; phone: string | null; loyaltyPoints: number; addresses: { id: string; address: Record<string, string>; isDefault: boolean }[] } | null;
}
type Placed = { number: string; trackingToken: string; paid: boolean; payment: null | { kind: "redirect"; url: string } | { kind: "post"; url: string; fields: Record<string, string> } };
type FieldErrors = Partial<Record<"name" | "email" | "phone" | "city" | "street" | "houseNumber" | "postalCode" | "pickupBranchId" | "provider" | "agree", string>>;

/** Sends the browser to the payment provider's own page, by link or by posted form. */
function goToProvider(payment: NonNullable<Placed["payment"]>) {
  if (payment.kind === "redirect") return window.location.assign(payment.url);
  const form = document.createElement("form");
  form.method = "post";
  form.action = payment.url;
  for (const [k, v] of Object.entries(payment.fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = k;
    input.value = v;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

export function Checkout() {
  const { t, locale, boot, cart, refreshCart } = useStore();
  const router = useRouter();
  const pickupBranches = boot.branches.filter((b) => b.isPickupPoint);
  const canDeliver = boot.checkout.delivery;
  const canPickup = boot.checkout.pickup && pickupBranches.length > 0;

  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [fulfillment, setFulfillment] = useState<"DELIVERY" | "PICKUP">(canDeliver ? "DELIVERY" : "PICKUP");
  const [address, setAddress] = useState({ city: "", street: "", houseNumber: "", apartment: "", postalCode: "" });
  const [branch, setBranch] = useState(pickupBranches.length === 1 ? pickupBranches[0]!.id : "");
  const [provider, setProvider] = useState(boot.payments[0]?.code ?? "");
  const [notes, setNotes] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [agree, setAgree] = useState(false);
  const [codes, setCodes] = useState<{ promoCode?: string; giftCardCode?: string }>({});
  const [usePoints, setUsePoints] = useState(false);
  const [account, setAccount] = useState<Account["customer"]>(null);
  const [quoted, setQuoted] = useState<Cart | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [city, setCity] = useState("");

  useEffect(() => {
    setCodes(savedCodes());
    api<Account>("/account", { locale })
      .then((a) => {
        if (!a.customer) return;
        setAccount(a.customer);
        setContact((c) => ({ name: c.name || a.customer!.name, email: c.email || a.customer!.email, phone: c.phone || a.customer!.phone || "" }));
        const def = a.customer.addresses.find((x) => x.isDefault) ?? a.customer.addresses[0];
        if (def) setAddress((x) => ({ ...x, city: def.address.city ?? "", street: def.address.street ?? "", houseNumber: def.address.houseNumber ?? "", apartment: def.address.apartment ?? "", postalCode: def.address.postalCode ?? "" }));
      })
      .catch(() => undefined);
  }, [locale]);

  // The delivery price depends on the city; ask again shortly after typing stops.
  useEffect(() => {
    const id = setTimeout(() => setCity(address.city.trim()), 500);
    return () => clearTimeout(id);
  }, [address.city]);

  const pointsToUse = usePoints && account ? account.loyaltyPoints : undefined;
  useEffect(() => {
    if (!cart) return;
    let live = true;
    api<Cart>("/cart/quote", { method: "POST", body: { ...codes, fulfillment, city: fulfillment === "DELIVERY" && city ? city : undefined, pointsToUse }, locale })
      .then((c) => live && setQuoted(c))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [cart, codes, fulfillment, city, pointsToUse, locale]);

  const view = quoted ?? cart;
  const q = view?.quote;
  const shippingKnown = fulfillment === "PICKUP" || Boolean(city && q?.delivery);
  const blockingLine = view?.lines.some((l) => l.problem === "unavailable" || l.problem === "out_of_stock");
  const due = q ? (q.giftCard ? q.dueMinor : q.totalMinor) : 0;
  const needsPayment = due > 0;

  const fieldProps = (key: keyof FieldErrors) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `err-${key}` : undefined,
  });
  const fieldError = (k: keyof FieldErrors) =>
    errors[k] ? (
      <span id={`err-${k}`} className="field-error">
        {errors[k]}
      </span>
    ) : null;

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (contact.name.trim().length < 2) e.name = t("required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) e.email = t("invalidEmail");
    if (!/^(?:\+?972|0)?5\d[-\s]?\d{3}[-\s]?\d{4}$/.test(contact.phone.replace(/[()]/g, "").trim())) e.phone = t("invalidPhone");
    if (fulfillment === "DELIVERY") {
      if (address.city.trim().length < 2) e.city = t("required");
      if (address.street.trim().length < 2) e.street = t("required");
      if (!address.houseNumber.trim()) e.houseNumber = t("required");
    } else if (!branch) e.pickupBranchId = t("chooseBranch");
    if (needsPayment && !provider) e.provider = t("noPayments");
    if (!agree) e.agree = t("required");
    return e;
  };

  const place = async () => {
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      document.getElementById(`f-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    if (!q) return;
    setPlacing(true);
    try {
      const body = {
        contact: { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() },
        fulfillment,
        address: fulfillment === "DELIVERY" ? { city: address.city.trim(), street: address.street.trim(), houseNumber: address.houseNumber.trim(), apartment: address.apartment.trim() || undefined, postalCode: address.postalCode.trim() || undefined } : undefined,
        pickupBranchId: fulfillment === "PICKUP" ? branch : undefined,
        promoCode: codes.promoCode,
        giftCardCode: codes.giftCardCode,
        pointsToUse,
        provider: provider || "none",
        notes: notes.trim() || undefined,
        optIn: optIn ? { email: true } : undefined,
        expectedTotalMinor: q.totalMinor,
      };
      const placed = await api<Placed>("/checkout", { method: "POST", body, idempotencyKey: newIdempotencyKey(), locale });
      rememberOrder(placed.number, placed.trackingToken);
      saveCodes({});
      void refreshCart();
      if (placed.payment) return goToProvider(placed.payment);
      router.push(`${href(locale, "/checkout/complete")}?order=${encodeURIComponent(placed.number)}`);
    } catch (err) {
      setPlacing(false);
      if (err instanceof ApiError && err.details?.length) {
        const map: Record<string, keyof FieldErrors> = { "contact.name": "name", "contact.email": "email", "contact.phone": "phone", "address.city": "city", "address.street": "street", "address.houseNumber": "houseNumber", "address.postalCode": "postalCode", pickupBranchId: "pickupBranchId" };
        const next: FieldErrors = {};
        for (const d of err.details) {
          const k = map[d.path];
          if (k) next[k] = k === "email" ? t("invalidEmail") : k === "phone" ? t("invalidPhone") : d.message;
        }
        setErrors(next);
        if (Object.keys(next).length) return;
      }
      if (err instanceof ApiError && err.code === "price_changed") {
        void refreshCart();
        return setFormError(t("priceChanged"));
      }
      setFormError(err instanceof ApiError ? err.message : t("errorGeneric"));
    }
  };

  const branchList = useMemo(() => pickupBranches.map((b) => ({ ...b, today: hoursToday(b) })), [pickupBranches]);

  if (cart && !cart.lines.length && !placing)
    return (
      <div className="wrap page">
        <h1 className="page-title">{t("checkout")}</h1>
        <p className="empty">{t("cartEmpty")}</p>
        <Link className="btn btn-primary" href={href(locale, "/")}>
          {t("continueShopping")}
        </Link>
      </div>
    );

  return (
    <div className="wrap page">
      <h1 className="page-title">{t("checkout")}</h1>
      <form
        className="flow-grid"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void place();
        }}
      >
        <div className="flow-main">
          <fieldset className="step">
            <legend>{t("contact")}</legend>
            <div className="fields fields-2">
              <label className="field field-wide">
                <span>{t("fullName")}</span>
                <input id="f-name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} autoComplete="name" maxLength={100} required {...fieldProps("name")} />
                {fieldError("name")}
              </label>
              <label className="field">
                <span>{t("email")}</span>
                <input id="f-email" type="email" dir="ltr" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} autoComplete="email" required {...fieldProps("email")} />
                {fieldError("email")}
              </label>
              <label className="field">
                <span>{t("phone")}</span>
                <input id="f-phone" type="tel" dir="ltr" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} autoComplete="tel" inputMode="tel" placeholder="050-123-4567" required {...fieldProps("phone")} />
                <span className="field-hint">{t("phoneHint")}</span>
                {fieldError("phone")}
              </label>
            </div>
          </fieldset>

          <fieldset className="step">
            <legend>{t("fulfillment")}</legend>
            <div className="choice-row">
              {canDeliver ? (
                <label className="choice">
                  <input type="radio" name="fulfillment" checked={fulfillment === "DELIVERY"} onChange={() => setFulfillment("DELIVERY")} />
                  <span className="choice-body">
                    <TruckIcon size={22} />
                    <span>{t("delivery")}</span>
                  </span>
                </label>
              ) : null}
              {canPickup ? (
                <label className="choice">
                  <input type="radio" name="fulfillment" checked={fulfillment === "PICKUP"} onChange={() => setFulfillment("PICKUP")} />
                  <span className="choice-body">
                    <PinIcon size={22} />
                    <span>{t("pickup")}</span>
                    <span className="hint">{t("pickupFree")}</span>
                  </span>
                </label>
              ) : null}
            </div>
            {fulfillment === "DELIVERY" ? (
              <div className="fields fields-addr">
                <label className="field field-wide">
                  <span>{t("city")}</span>
                  <input id="f-city" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} autoComplete="address-level2" required {...fieldProps("city")} />
                  {fieldError("city")}
                </label>
                <label className="field field-street">
                  <span>{t("street")}</span>
                  <input id="f-street" value={address.street} onChange={(e) => setAddress({ ...address, street: e.target.value })} autoComplete="address-line1" required {...fieldProps("street")} />
                  {fieldError("street")}
                </label>
                <label className="field">
                  <span>{t("houseNumber")}</span>
                  <input id="f-houseNumber" value={address.houseNumber} onChange={(e) => setAddress({ ...address, houseNumber: e.target.value })} maxLength={10} required {...fieldProps("houseNumber")} />
                  {fieldError("houseNumber")}
                </label>
                <label className="field">
                  <span>{t("apartment")}</span>
                  <input value={address.apartment} onChange={(e) => setAddress({ ...address, apartment: e.target.value })} autoComplete="address-line2" maxLength={10} />
                </label>
                <label className="field">
                  <span>{t("zip")}</span>
                  <input id="f-postalCode" value={address.postalCode} onChange={(e) => setAddress({ ...address, postalCode: e.target.value.replace(/\D/g, "").slice(0, 7) })} autoComplete="postal-code" inputMode="numeric" {...fieldProps("postalCode")} />
                  {fieldError("postalCode")}
                </label>
                <label className="field field-wide">
                  <span>{t("notes")}</span>
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
                </label>
              </div>
            ) : (
              <div className="branch-pick" role="radiogroup" aria-label={t("chooseBranch")} aria-describedby={errors.pickupBranchId ? "err-pickupBranchId" : undefined}>
                <p className="hint">{t("pickupReady")}</p>
                {branchList.map((b, i) => (
                  <label key={b.id} className="choice choice-branch">
                    <input id={i === 0 ? "f-pickupBranchId" : undefined} type="radio" name="branch" checked={branch === b.id} onChange={() => setBranch(b.id)} />
                    <span className="choice-body">
                      <strong>{b.name}</strong>
                      <span className="hint">
                        {[b.address?.street, b.address?.houseNumber].filter(Boolean).join(" ")}, {b.city}
                      </span>
                      <span className="hint">{b.today ? t("todayInBranch", { hours: b.today }) : t("closedToday")}</span>
                    </span>
                  </label>
                ))}
                {fieldError("pickupBranchId")}
              </div>
            )}
          </fieldset>

          <fieldset className="step">
            <legend>{t("payment")}</legend>
            {boot.payments.length ? (
              <div className="choice-row">
                {boot.payments.map((p, i) => (
                  <label key={p.code} className="choice">
                    <input id={i === 0 ? "f-provider" : undefined} type="radio" name="provider" checked={provider === p.code} onChange={() => setProvider(p.code)} />
                    <span className="choice-body">
                      <span>{p.label}</span>
                      {p.test ? <span className="tag tag-demo">{t("testMode")}</span> : null}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="notice">{t("noPayments")}</p>
            )}
            {fieldError("provider")}
            <p className="hint pay-note">
              <ShieldIcon size={18} />
              {t("paymentNote")}
            </p>
            {account && boot.loyalty.enabled && account.loyaltyPoints > 0 ? (
              <label className="check">
                <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
                <span>{t("usePoints", { points: account.loyaltyPoints, amount: money(account.loyaltyPoints * boot.loyalty.pointValueMinor, locale) })}</span>
              </label>
            ) : null}
          </fieldset>

          <div className="step step-last">
            <label className="check">
              <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
              <span>{t("marketingOptIn")}</span>
            </label>
            <label className="check">
              <input id="f-agree" type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required {...fieldProps("agree")} />
              <span>
                <Link href={href(locale, "/p/terms")} target="_blank">
                  {t("agreeTerms")}
                </Link>
              </span>
            </label>
            {fieldError("agree")}
          </div>
        </div>

        <aside className="panel flow-side" aria-label={t("orderSummary")}>
          <h2 className="side-title">{t("orderSummary")}</h2>
          <ul className="mini-lines">
            {(view?.lines ?? []).map((l) => (
              <li key={l.id}>
                <span className="mini-plate">
                  <ProductVisual name={l.name} kind={l.kind} color={l.colorHex} image={l.image} sizes="48px" />
                </span>
                <span className="mini-name">
                  {l.name}
                  <span className="hint">
                    × {l.quantity}
                    {Object.values(l.options).length ? `, ${Object.values(l.options).join(" / ")}` : ""}
                  </span>
                </span>
                <span className="fig">{money(l.totalMinor, locale)}</span>
              </li>
            ))}
          </ul>
          {q ? <Summary q={q} shippingKnown={shippingKnown} shippingNote={t("shippingByCity")} /> : null}
          {q ? <QuoteProblems q={q} /> : null}
          {formError ? (
            <p className="notice notice-bad" role="alert">
              {formError}
            </p>
          ) : null}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={placing || !q || Boolean(blockingLine) || (needsPayment && !boot.payments.length)}>
            {placing ? t("placing") : t("placeOrder", { amount: money(due, locale) })}
          </button>
        </aside>
      </form>
    </div>
  );
}
