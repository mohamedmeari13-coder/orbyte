"use client";

import Link from "next/link";
import { useState } from "react";
import { Loading, PageHead, Period, Tag, useLoad } from "@/components/ui";
import { qs } from "@/lib/api";
import { L, daysAgo, money, num, today } from "@/lib/i18n";
import { useSession } from "@/lib/session";

interface Dash {
  period: { from: string; to: string };
  today: { onlineMinor: number; orders: number; storeMinor: number; sales: number };
  totals: { onlineMinor: number; storeMinor: number; orders: number; sales: number; averageOrderMinor: number };
  series: { day: string; onlineMinor: number; storeMinor: number }[];
  toHandle: Record<string, number>;
  unpaidOrders: number;
  repairs: { open: number; ready: number };
  lowStock: { variantId: string; sku?: string; name: string; onHand: number; reorderPoint: number }[];
  refundsToConfirm: number;
  hasDemoData: boolean;
  topProducts?: { productId: string; name: string; units: number; revenueMinor: number }[];
}

const W = {
  title: L("Dashboard", "لوحة المعلومات", "לוח בקרה"),
  todayOnline: L("Online today", "أونلاين اليوم", "אונליין היום"),
  todayStore: L("In store today", "في المتجر اليوم", "בחנות היום"),
  periodSales: L("Sales in the period", "مبيعات الفترة", "מכירות בתקופה"),
  avgOrder: L("Average online order", "متوسط الطلب أونلاين", "הזמנה ממוצעת"),
  toHandle: L("Orders to handle", "طلبات للمعالجة", "הזמנות לטיפול"),
  repairsOpen: L("Repairs in progress", "تصليحات جارية", "תיקונים בטיפול"),
  repairsReady: L("Repairs ready to collect", "تصليحات جاهزة للاستلام", "תיקונים מוכנים לאיסוף"),
  refunds: L("Refunds to confirm", "استردادات للتأكيد", "החזרים לאישור"),
  low: L("Low stock", "مخزون منخفض", "מלאי נמוך"),
  top: L("Best sellers", "الأكثر مبيعاً", "הנמכרים ביותר"),
  daily: L("Daily sales", "المبيعات اليومية", "מכירות יומיות"),
  demo: L("Demo records are left out of these figures.", "السجلات التجريبية مستثناة من هذه الأرقام.", "רשומות הדגמה אינן נכללות בנתונים."),
  units: L("{n} sold", "بيع {n}", "{n} נמכרו"),
};

export default function DashboardPage() {
  const { t, locale } = useSession();
  const [range, setRange] = useState({ from: daysAgo(29), to: today() });
  const { data, error, reload } = useLoad<Dash>(`/admin/dashboard${qs(range)}`);
  const handle = data ? Object.values(data.toHandle).reduce((a, b) => a + b, 0) : 0;
  const peak = data ? Math.max(1, ...data.series.map((s) => s.onlineMinor + s.storeMinor)) : 1;
  return (
    <>
      <PageHead title={t(W.title)} sub={data?.hasDemoData ? t(W.demo) : undefined} actions={<Period from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />} />
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <>
          <dl className="kpis">
            <div className="kpi"><dt>{t(W.todayOnline)}</dt><dd>{money(data.today.onlineMinor, locale)}</dd></div>
            <div className="kpi"><dt>{t(W.todayStore)}</dt><dd>{money(data.today.storeMinor, locale)}</dd></div>
            <div className="kpi"><dt>{t(W.periodSales)}</dt><dd>{money(data.totals.onlineMinor + data.totals.storeMinor, locale)}</dd></div>
            <div className="kpi"><dt>{t(W.avgOrder)}</dt><dd>{money(data.totals.averageOrderMinor, locale)}</dd></div>
            <div className="kpi"><dt><Link href="/orders">{t(W.toHandle)}</Link></dt><dd>{num(handle, locale)}</dd></div>
            <div className="kpi"><dt><Link href="/repairs">{t(W.repairsOpen)}</Link></dt><dd>{num(data.repairs.open, locale)}</dd></div>
            <div className="kpi"><dt>{t(W.repairsReady)}</dt><dd>{num(data.repairs.ready, locale)}</dd></div>
            <div className="kpi"><dt>{t(W.refunds)}</dt><dd>{num(data.refundsToConfirm, locale)}</dd></div>
          </dl>
          <section className="panel" aria-labelledby="daily">
            <h2 id="daily">{t(W.daily)}</h2>
            <div className="bars" role="img" aria-label={t(W.daily)}>
              {data.series.map((s) => (
                <span key={s.day} title={`${s.day}: ${money(s.onlineMinor + s.storeMinor, locale)}`} data-today={s.day === today() || undefined} style={{ blockSize: `${((s.onlineMinor + s.storeMinor) / peak) * 100}%` }} />
              ))}
            </div>
          </section>
          <div className="grid" style={{ marginBlockStart: 16 }}>
            <section className="panel">
              <h2>{t(W.low)}</h2>
              <ul className="rows">
                {data.lowStock.map((l) => (
                  <li key={l.variantId} style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBlock: 4 }}>
                    <span>{l.name} <span className="muted small" dir="ltr">{l.sku}</span></span>
                    <Tag tone={l.onHand === 0 ? "bad" : "warn"}>{num(l.onHand, locale)}</Tag>
                  </li>
                ))}
              </ul>
            </section>
            {data.topProducts ? (
              <section className="panel">
                <h2>{t(W.top)}</h2>
                <ul>
                  {data.topProducts.map((p) => (
                    <li key={p.productId} style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBlock: 4 }}>
                      <span>{p.name} <span className="muted small">{t(W.units, { n: p.units })}</span></span>
                      <span>{money(p.revenueMinor, locale)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}
