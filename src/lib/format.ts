// Formatos para Argentina: $ 1.234.567,89 y dd/mm/aaaa, en hora de Buenos Aires.
import type { Prisma } from "@prisma/client";

const TZ = "America/Argentina/Buenos_Aires";

type Num = number | string | Prisma.Decimal | null | undefined;

export function toNum(v: Num): number {
  if (v === null || v === undefined) return 0;
  return typeof v === "number" ? v : Number(v.toString());
}

export function money(v: Num, moneda: "ARS" | "USD" = "ARS"): string {
  const n = toNum(v);
  const s = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return moneda === "USD" ? `US$ ${s}` : `$ ${s}`;
}

export function qty(v: Num): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(toNum(v));
}

export function fecha(d: Date | string | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("es-AR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(d));
}

export function fechaHora(d: Date | string | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(d));
}

/** "aaaa-mm-dd" para inputs type=date */
export function isoDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
  return p;
}

/** Interpreta "aaaa-mm-dd" como mediodía en Argentina para evitar corrimientos de día. */
export function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const d = new Date(`${s}T12:00:00-03:00`);
  return isNaN(d.getTime()) ? null : d;
}

export function diasHasta(d: Date | string): number {
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
}

export function cuitFmt(c: string): string {
  const s = c.replace(/\D/g, "");
  return s.length === 11 ? `${s.slice(0, 2)}-${s.slice(2, 10)}-${s.slice(10)}` : c;
}

export function cuitValido(c: string): boolean {
  const s = c.replace(/\D/g, "");
  if (s.length !== 11) return false;
  const m = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = m.reduce((acc, w, i) => acc + w * Number(s[i]), 0);
  let dv = 11 - (sum % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  return dv === Number(s[10]);
}
