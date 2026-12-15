import Link from "next/link";
import { format, parseISO, subMonths, startOfMonth, startOfQuarter, endOfQuarter, endOfMonth } from "date-fns";
import { uk } from "date-fns/locale";
import { getShoots, getSettings, getTaxQuarters, getIncomeMonthly, getMonthIncome } from "@/lib/data";
import { nowKyiv, todayISO, iso, money, moneyK, fmtDate, fmtShort, plural, brandColor, brandInk, brandText, STATUS_UA, STATUS_TONE, type ShootView } from "@/lib/domain";
import { Kpi, Chip, DateBox } from "@/components/ui";

type Period = "month" | "quarter" | "year";
const PERIODS: [Period, string][] = [["month", "Місяць"], ["quarter", "Квартал"], ["year", "Рік"]];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/* Payments of the opened month, folded into clients and their shoots (income counts by payment date). */
function byClient(d: { payments: { amount: number; shoot_id: string }[]; shoots: ShootView[] }) {
  const got = new Map<string, number>();
  for (const p of d.payments) got.set(p.shoot_id, (got.get(p.shoot_id) ?? 0) + p.amount);
  const out = new Map<string, { id: string; name: string; hue: number; total: number; rows: { s: ShootView; got: number }[] }>();
  for (const s of d.shoots) {
    const g = out.get(s.client_id) ?? { id: s.client_id, name: s.client_name, hue: s.client_hue, total: 0, rows: [] };
    g.total += got.get(s.id) ?? 0; g.rows.push({ s, got: got.get(s.id) ?? 0 });
    out.set(s.client_id, g);
  }
  return [...out.values()].map((g) => ({ ...g, rows: g.rows.sort((a, b) => a.s.date.localeCompare(b.s.date)) })).sort((a, b) => b.total - a.total);
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ p?: string; m?: string }> }) {
  const sp = await searchParams;
  const period: Period = sp.p === "quarter" || sp.p === "year" ? sp.p : "month";
  const picked = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : null; // month opened under the chart
  const today = todayISO(); const now = nowKyiv();
  const [shoots, settings, quarters, monthly, detail] = await Promise.all([
    getShoots({ from: iso(subMonths(now, 13)) }), getSettings(), getTaxQuarters(), getIncomeMonthly(),
    picked ? getMonthIncome(picked) : Promise.resolve(null),
  ]);

  const active = shoots.filter((s) => s.status !== "cancelled");
  const upcoming = active.filter((s) => s.date >= today && s.status !== "cancelled").slice(0, 5);
  const h = now.getHours(); const greet = h < 12 ? "Доброго ранку" : h < 18 ? "Добрий день" : "Добрий вечір";
  const sky = h >= 6 && h < 18 ? "☀️" : "🌙"; // sun while it is up, crescent moon after

  // The period controls the three numbers at the top.
  const range = period === "month" ? { from: iso(startOfMonth(now)), to: iso(endOfMonth(now)), label: cap(format(now, "LLLL", { locale: uk })) }
    : period === "quarter" ? { from: iso(startOfQuarter(now)), to: iso(endOfQuarter(now)), label: `${Math.floor(now.getMonth() / 3) + 1} кв.` }
      : { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31`, label: String(now.getFullYear()) };
  const incomeIn = (a: string, b: string) => monthly.filter((m) => m.month >= a.slice(0, 7) + "-01" && m.month <= b).reduce((x, m) => x + m.income, 0);
  const income = incomeIn(range.from, range.to);
  const prevStart = period === "month" ? iso(startOfMonth(subMonths(now, 1))) : period === "quarter" ? iso(startOfQuarter(subMonths(now, 3))) : `${now.getFullYear() - 1}-01-01`;
  const prevEnd = period === "month" ? iso(endOfMonth(subMonths(now, 1))) : period === "quarter" ? iso(endOfQuarter(subMonths(now, 3))) : `${now.getFullYear() - 1}-12-31`;
  const prevIncome = incomeIn(prevStart, prevEnd);
  const delta = prevIncome ? Math.round((income / prevIncome - 1) * 100) : null;
  const inRange = active.filter((s) => s.date >= range.from && s.date <= range.to);
  const avgCheque = inRange.length ? Math.round(inRange.reduce((a, s) => a + s.price, 0) / inRange.length) : 0;

  // Taxes of the quarter the period falls into
  const qNo = Math.floor(now.getMonth() / 3) + 1;
  const qRow = quarters.find((x) => x.year === now.getFullYear() && x.quarter === qNo);
  const qIncome = Number(qRow?.income ?? 0);
  const qTax = Number(qRow?.ep ?? 0) + Number(qRow?.vz ?? 0);

  const m12 = Array.from({ length: 12 }, (_, i) => {
    const d = startOfMonth(subMonths(now, 11 - i)); const k = format(d, "yyyy-MM");
    return { d, key: k, label: format(d, "LLL", { locale: uk }).replace(".", ""), income: monthly.filter((m) => m.month.startsWith(k)).reduce((a, m) => a + m.income, 0) };
  });
  const max12 = Math.max(...m12.map((m) => m.income), 1);
  const total12 = m12.reduce((a, m) => a + m.income, 0);
  const best = m12.slice().sort((a, b) => b.income - a.income)[0];

  return (
    <>
      <div className="flex justify-between items-end gap-4 flex-wrap mb-5 px-1">
        <div>
          <div className="text-[13px] text-muted font-medium mb-1">{cap(format(now, "EEEE, d MMMM yyyy", { locale: uk }))}</div>
          <h1 className="text-[34px] md:text-[32px] font-bold leading-[1.1] tracking-[-0.01em]">{greet}, {settings.display_name} <span aria-hidden="true">{sky}</span></h1>
          <p className="text-muted mt-1">{upcoming.length ? `Найближча зйомка — ${fmtDate(upcoming[0].date)}, ${upcoming[0].client_name}.` : "Попереду поки нічого не заплановано."}</p>
        </div>
        <div className="seg">{PERIODS.map(([k, l]) => <Link key={k} href={`/?p=${k}`} className={k === period ? "on" : ""}>{l}</Link>)}</div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Kpi label={`Дохід · ${range.label}`} dot="var(--good)" value={money(income)}
          sub={delta == null ? "усі платежі" : `${delta >= 0 ? "↑ +" : "↓ "}${delta}% до попереднього періоду`} subTone={delta != null && delta < 0 ? "warn" : "good"} />
        <Kpi label={`Зйомок · ${range.label}`} dot="var(--accent)" value={inRange.length}
          sub={inRange.length ? `середній чек ${money(avgCheque)}` : "поки порожньо"} />
        <Kpi label={`Податки за ${qNo} кв.`} dot="var(--purple)" value={money(qTax)}
          sub={`ЄП ${settings.ep_rate}% + ВЗ ${settings.vz_rate}% з ${money(qIncome)}`} />
      </div>

      <div className="flex flex-wrap gap-3.5 mt-3.5">
        <section className="card flex-[999_1_520px] min-w-0">
          <div className="flex justify-between items-baseline mb-4 gap-3">
            <h2 className="text-[17px] font-semibold">Дохід за 12 місяців</h2>
            <Link href="/analytics" className="text-[15px] font-medium text-accent">Уся аналітика →</Link>
          </div>
          <div className="flex items-end gap-1.5 sm:gap-2 h-[190px]">
            {m12.map((m, i) => {
              const on = m.key === picked; const strong = on || (!picked && i === 11);
              return (
                <Link key={m.key} href={on ? `/?p=${period}` : `/?p=${period}&m=${m.key}`} scroll={false} replace
                  aria-label={`${m.label}: ${money(m.income)}`} title={on ? "Згорнути" : "Показати замовників місяця"}
                  className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1.5 rounded-[8px] transition-colors hover:bg-[var(--fill-3)]"
                  style={on ? { background: "var(--accent-tint)" } : undefined}>
                  {m.income > 0 && (
                    <span className="font-semibold num whitespace-nowrap" style={{ color: strong ? "var(--accent)" : "var(--muted)" }}>
                      <span className="sm:hidden text-[10px]">{moneyK(m.income)}</span>
                      <span className="hidden sm:inline text-[10px] lg:text-[11px]">{money(m.income)}</span>
                    </span>
                  )}
                  <i className="block w-full rounded-t-[6px] rounded-b-[2px]" style={{ height: Math.max(4, Math.round(m.income / max12 * 150)), background: strong ? "linear-gradient(180deg, var(--accent-2), var(--accent))" : "linear-gradient(180deg, color-mix(in srgb, var(--accent) 42%, transparent), color-mix(in srgb, var(--accent) 16%, transparent))" }} />
                </Link>
              );
            })}
          </div>
          <div className="flex gap-1.5 sm:gap-2 mt-1.5">{m12.map((m, i) => <span key={m.key} className="flex-1 text-center text-[10px] sm:text-[11px] font-medium" style={{ color: m.key === picked || (!picked && i === 11) ? "var(--fg)" : "var(--muted)" }}>{m.label}</span>)}</div>
          <p className="text-[13px] text-muted mt-3.5">Усього за 12 місяців — <b className="num text-fg">{money(total12)}</b>{best.income > 0 ? <> · найкращий місяць — {format(best.d, "LLLL", { locale: uk })} ({money(best.income)})</> : null}</p>

          {picked && detail ? (() => {
            const groups = byClient(detail);
            const sum = groups.reduce((a, g) => a + g.total, 0) + detail.legacy;
            return (
              <div className="mt-3.5 pt-3.5" style={{ borderTop: "0.5px solid var(--hair)" }}>
                <div className="flex justify-between items-baseline gap-3 mb-3">
                  <h3 className="text-[15px] font-semibold min-w-0 truncate">
                    {cap(format(parseISO(`${picked}-01`), "LLLL yyyy", { locale: uk }))} — <span className="num">{money(sum)}</span>
                  </h3>
                  <Link href={`/?p=${period}`} scroll={false} replace className="text-[13px] font-semibold text-accent shrink-0">Згорнути</Link>
                </div>

                {groups.length > 0 && (
                  <div className="flex flex-col gap-3">
                    {groups.map((g) => {
                      const col = brandColor(g.hue);
                      return (
                        <div key={g.id} className="min-w-0">
                          <div className="flex justify-between items-baseline gap-2 mb-1.5">
                            <Link href={`/clients/${g.id}`} className="font-semibold truncate" style={{ color: brandInk(col) }}>{g.name}</Link>
                            <span className="text-[13px] text-muted num shrink-0">{money(g.total)} · {g.rows.length} {plural(g.rows.length, "зйомка", "зйомки", "зйомок")}</span>
                          </div>
                          <div className="flex flex-col gap-1.5">
                            {g.rows.map(({ s, got }) => (
                              <Link key={s.id} href={`/shoots/${s.id}`} className="kv items-center" style={{ background: `color-mix(in srgb, ${col} 14%, transparent)` }}>
                                <span className="min-w-0 flex items-center gap-2">
                                  <span className="chip shrink-0" style={{ background: col, color: brandText(col) }}>{fmtShort(s.date)}</span>
                                  <span className="truncate text-[14px]">{s.location ?? "Без локації"}<span className="text-muted"> · ціна {money(s.price)}</span></span>
                                </span>
                                <b className="num shrink-0" style={{ color: brandInk(col) }}>{money(got)}</b>
                              </Link>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {detail.legacy > 0 && (
                  <div className={`kv items-center ${groups.length ? "mt-2.5" : ""}`}>
                    <span className="min-w-0 truncate text-[14px]">Історичний дохід — внесений однією сумою за місяць</span>
                    <b className="num shrink-0">{money(detail.legacy)}</b>
                  </div>
                )}

                {!groups.length && !detail.legacy ? <div className="empty">У цьому місяці надходжень не було.</div> : null}
                {groups.length > 0 && <p className="text-[12px] text-muted mt-2.5">Суми — за датою оплати; поруч із зйомкою видно її ціну.</p>}
              </div>
            );
          })() : null}
        </section>

        <section className="card flex-[1_1_320px] min-w-0">
          <div className="flex justify-between items-baseline mb-3.5 gap-3">
            <h2 className="text-[17px] font-semibold">Найближчі зйомки</h2>
            <Link href="/calendar" className="text-[15px] font-medium text-accent">Календар →</Link>
          </div>
          <div className="flex flex-col gap-2">
            {upcoming.length ? upcoming.map((s) => (
              <Link key={s.id} href={`/shoots/${s.id}`} className="srow">
                <DateBox date={s.date} tone="neutral" accent={brandColor(s.client_hue)} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate">{s.client_name}</div>
                  <div className="text-[13px] text-muted truncate">{s.location ?? "—"}{s.start_time ? `, ${s.start_time.slice(0, 5)}` : ""}</div>
                </div>
                <Chip tone={STATUS_TONE[s.status]}>{STATUS_UA[s.status]}</Chip>
              </Link>
            )) : <div className="empty">Нових зйомок поки немає.</div>}
          </div>
        </section>
      </div>

    </>
  );
}
