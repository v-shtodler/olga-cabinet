/* Server-side data access. Every function runs with the user's session; RLS does the filtering. */
import { cache } from "react";
import { endOfMonth, parseISO } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import { iso } from "./domain";
import type { Client, ClientPref, Settings, ShootView, TaxQuarter, Payment, Note, Saving, Expense } from "./domain";

/* One Supabase client per request (React cache). Auth is verified once in the proxy (middleware);
   RLS enforces ownership on every query, so data functions don't need their own getUser() round-trip. */
const db = cache(async () => createClient());

export const getSession = cache(async () => {
  const supabase = await db();
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
});

export async function getSettings(): Promise<Settings> {
  const supabase = await db();
  const { data } = await supabase.from("settings").select("*").single();
  return data as Settings;
}
/** Active clients by default; pass archived:"all" where an archived one must still resolve. */
export async function getClients(opts: { archived?: boolean | "all" } = {}): Promise<Client[]> {
  const supabase = await db();
  let q = supabase.from("clients").select("*").order("name");
  if (opts.archived !== "all") q = q.eq("archived", opts.archived ?? false);
  const { data } = await q;
  return (data ?? []) as Client[];
}
export async function getClientPrefs(clientId?: string): Promise<ClientPref[]> {
  const supabase = await db();
  let q = supabase.from("client_prefs").select("*").order("sort");
  if (clientId) q = q.eq("client_id", clientId);
  const { data } = await q;
  return (data ?? []) as ClientPref[];
}
export async function getShoots(opts: { from?: string; to?: string; clientId?: string } = {}): Promise<ShootView[]> {
  const supabase = await db();
  let q = supabase.from("v_shoots").select("*").order("date");
  if (opts.from) q = q.gte("date", opts.from);
  if (opts.to) q = q.lte("date", opts.to);
  if (opts.clientId) q = q.eq("client_id", opts.clientId);
  const { data } = await q;
  return (data ?? []).map(num) as ShootView[];
}
export async function getShoot(id: string) {
  const supabase = await db();
  const [{ data: shoot }, { data: payments }, { data: notes }] = await Promise.all([
    supabase.from("v_shoots").select("*").eq("id", id).single(),
    supabase.from("payments").select("*").eq("shoot_id", id).order("paid_on"),
    supabase.from("shoot_notes").select("*").eq("shoot_id", id).order("created_at", { ascending: false }),
  ]);
  if (!shoot) return null;
  return { shoot: num(shoot) as ShootView, payments: (payments ?? []) as Payment[], notes: (notes ?? []) as Note[] };
}
export async function getBlockedDays(): Promise<Set<string>> {
  const supabase = await db();
  const { data } = await supabase.from("blocked_days").select("day");
  return new Set((data ?? []).map((r) => r.day as string));
}
export async function getDismissed(): Promise<Set<string>> {
  const supabase = await db();
  const { data } = await supabase.from("dismissed_insights").select("key").gte("until", new Date().toISOString().slice(0, 10));
  return new Set((data ?? []).map((r) => r.key as string));
}
export async function getTaxQuarters(): Promise<TaxQuarter[]> {
  const supabase = await db();
  const { data } = await supabase.from("v_tax_quarters").select("*").order("year").order("quarter");
  return (data ?? []) as TaxQuarter[];
}
export async function getTaxPaid(): Promise<Set<string>> {
  const supabase = await db();
  const { data } = await supabase.from("tax_payments").select("period_key");
  return new Set((data ?? []).map((r) => r.period_key as string));
}
export async function getIncomeMonthly(): Promise<{ month: string; income: number }[]> {
  const supabase = await db();
  const { data } = await supabase.from("v_income_monthly").select("month, income").order("month");
  return (data ?? []).map((r) => ({ month: r.month as string, income: Number(r.income) }));
}
/** What one month of income was made of: payments of that month with their shoots and clients,
    plus the legacy lump sum if the month predates the cabinet. Income is counted by payment date. */
export async function getMonthIncome(month: string): Promise<{ payments: { id: string; amount: number; paid_on: string; shoot_id: string }[]; shoots: ShootView[]; looks: Record<string, string | null>; legacy: number }> {
  const supabase = await db();
  const from = `${month}-01`;
  const to = iso(endOfMonth(parseISO(from)));
  const [{ data: rows }, { data: old }] = await Promise.all([
    supabase.from("payments").select("id, amount, paid_on, shoot_id").gte("paid_on", from).lte("paid_on", to).order("paid_on"),
    supabase.from("legacy_income").select("amount").eq("month", from).maybeSingle(),
  ]);
  const payments = (rows ?? []).map((p) => ({ id: p.id as string, amount: Number(p.amount), paid_on: p.paid_on as string, shoot_id: p.shoot_id as string }));
  const ids = [...new Set(payments.map((p) => p.shoot_id))];
  let shoots: ShootView[] = [];
  const looks: Record<string, string | null> = {}; // client photos, for the avatars in the breakdown
  if (ids.length) {
    const { data } = await supabase.from("v_shoots").select("*").in("id", ids);
    shoots = (data ?? []).map(num) as ShootView[];
    const clientIds = [...new Set(shoots.map((s) => s.client_id))];
    const { data: cs } = await supabase.from("clients").select("id, avatar_url").in("id", clientIds);
    for (const c of cs ?? []) looks[c.id as string] = (c.avatar_url as string | null) ?? null;
  }
  return { payments, shoots, looks, legacy: Number(old?.amount ?? 0) };
}
export async function getSavings(): Promise<Saving[]> {
  const supabase = await db();
  const { data } = await supabase.from("savings").select("*").order("month", { ascending: false }).order("created_at", { ascending: false });
  return (data ?? []) as Saving[];
}
export async function getExpenses(): Promise<Expense[]> {
  const supabase = await db();
  const { data } = await supabase.from("expenses").select("*").order("spent_on", { ascending: false }).order("created_at", { ascending: false });
  return (data ?? []) as Expense[];
}
export async function getClientStats() {
  const supabase = await db();
  const { data } = await supabase.from("v_client_stats").select("*");
  return (data ?? []).map((r) => ({ ...r, shoots: Number(r.shoots), total: Number(r.total), avg_check: Number(r.avg_check), open_balance: Number(r.open_balance), avg_pay_delay_days: r.avg_pay_delay_days == null ? null : Number(r.avg_pay_delay_days) }));
}

/* numeric columns come back as strings from PostgREST for numeric(…) */
function num<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = { ...row };
  for (const k of ["price", "paid", "balance"]) if (out[k] != null) out[k] = Number(out[k]);
  return out as T;
}
