import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@orbyte/shared";
import { PhoneIcon, PinIcon, WrenchIcon } from "@/components/Icons";
import { DAYS, todayKey } from "@/lib/hours";
import { t } from "@/lib/messages";
import { getBootstrap } from "@/lib/server-api";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: t(locale, "storesTitle"), description: t(locale, "storesIntro") } : {};
}

export default async function StoresPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const boot = await getBootstrap(locale);
  const today = todayKey();
  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">{t(locale, "storesTitle")}</h1>
        <p className="page-sub">{t(locale, "storesIntro")}</p>
      </header>
      <ul className="stores">
        {boot.branches.map((b) => (
          <li key={b.id} id={b.code.toLowerCase()} className="store panel">
            <h2 className="side-title">{b.name}</h2>
            <p className="branch-addr">
              <PinIcon size={16} />
              {[[b.address?.street, b.address?.houseNumber].filter(Boolean).join(" "), b.city].filter(Boolean).join(", ")}
            </p>
            <ul className="branch-tags">
              {b.isPickupPoint ? <li>{t(locale, "pickupPoint")}</li> : null}
              {b.hasRepairDesk ? (
                <li>
                  <WrenchIcon size={14} /> {t(locale, "repairDesk")}
                </li>
              ) : null}
            </ul>
            <table className="hours">
              <caption>{t(locale, "hours")}</caption>
              <tbody>
                {DAYS.map((d) => {
                  const spans = b.hours?.[d] ?? [];
                  return (
                    <tr key={d} aria-current={d === today ? "date" : undefined}>
                      <th scope="row">{t(locale, d)}</th>
                      <td>{spans.length ? <span dir="ltr">{spans.map(([a, z]) => `${a}–${z}`).join(", ")}</span> : t(locale, "closed")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="store-actions">
              {b.phone ? (
                <a className="btn btn-ghost" href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>
                  <PhoneIcon size={18} /> <span dir="ltr">{b.phone}</span>
                </a>
              ) : null}
              {b.lat !== null && b.lng !== null ? (
                <>
                  <a className="btn btn-ghost" href={`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`} target="_blank" rel="noopener noreferrer">
                    {t(locale, "openMaps")}
                  </a>
                  <a className="btn btn-ghost" href={`https://waze.com/ul?ll=${b.lat},${b.lng}&navigate=yes`} target="_blank" rel="noopener noreferrer">
                    {t(locale, "openWaze")}
                  </a>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
