import Link from "next/link";
import { format, parseISO } from "date-fns";
import { uk } from "date-fns/locale";
import { money, fmtShort, plural, brandColor, brandInk, brandText, type ShootView } from "@/lib/domain";
import { Avatar } from "@/components/ui";

export type MonthDetail = { payments: { amount: number; shoot_id: string }[]; shoots: ShootView[]; looks: Record<string, string | null>; legacy: number };

/* Payments of the opened month, folded into clients and their shoots. */
function byClient(d: MonthDetail) {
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

/* The month a chart bar opens: who paid, which shoots those payments belong to, and their prices.
   `held` is how many shoots the month itself held — by shoot date, which a late payment can differ from. */
export function MonthBreakdown({ month, detail, held, closeHref }: { month: string; detail: MonthDetail; held: number; closeHref: string }) {
  const groups = byClient(detail);
  const sum = groups.reduce((a, g) => a + g.total, 0) + detail.legacy;
  const name = format(parseISO(`${month}-01`), "LLLL yyyy", { locale: uk });

  return (
    <div className="mt-3.5 pt-3.5" style={{ borderTop: "0.5px solid var(--hair)" }}>
      <div className="flex justify-between items-baseline gap-3 mb-3 flex-wrap">
        <h3 className="text-[15px] font-semibold min-w-0">
          {name[0].toUpperCase() + name.slice(1)} — <span className="num">{money(sum)}</span>
          {held > 0 || !detail.legacy ? <span className="font-medium text-muted"> · {held} {plural(held, "зйомка", "зйомки", "зйомок")}</span> : null}
        </h3>
        <Link href={closeHref} scroll={false} replace className="hidden sm:inline text-[13px] font-semibold text-accent shrink-0">Згорнути</Link>
      </div>

      {groups.length > 0 && (
        <div className="flex flex-col gap-3">
          {groups.map((g) => {
            const col = brandColor(g.hue);
            return (
              <div key={g.id} className="min-w-0">
                <div className="flex justify-between items-center gap-2 mb-1.5">
                  <Link href={`/clients/${g.id}`} className="flex items-center gap-2 min-w-0">
                    <Avatar name={g.name} hue={g.hue} src={detail.looks[g.id]} size={24} />
                    <span className="font-semibold truncate" style={{ color: brandInk(col) }}>{g.name}</span>
                  </Link>
                  <span className="text-[13px] text-muted num shrink-0">{money(g.total)} · {g.rows.length} {plural(g.rows.length, "зйомка", "зйомки", "зйомок")}</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {g.rows.map(({ s, got }) => (
                    <Link key={s.id} href={`/shoots/${s.id}`} className="kv items-center" style={{ background: `color-mix(in srgb, ${col} 14%, transparent)` }}>
                      <span className="min-w-0 flex items-center gap-2">
                        <span className="chip shrink-0" style={{ background: col, color: brandText(col) }}>{fmtShort(s.date)}</span>
                        {Number(s.price) !== got ? <span className="truncate text-[14px] text-muted">ціна {money(s.price)}</span> : null}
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
}
