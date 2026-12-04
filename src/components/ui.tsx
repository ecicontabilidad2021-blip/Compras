import Link from "next/link";
import { COLOR_ESTADO, COLOR_PRIORIDAD, ESTADO_SOLICITUD, PRIORIDAD } from "@/lib/labels";

export function EstadoBadge({ estado }: { estado: string }) {
  return <span className={`badge ${COLOR_ESTADO[estado] ?? "bg-slate-100"}`}>{ESTADO_SOLICITUD[estado] ?? estado}</span>;
}

export function PrioridadBadge({ prioridad, corta }: { prioridad: string; corta?: boolean }) {
  const txt = corta && prioridad === "CRITICA" ? "Crítica" : PRIORIDAD[prioridad];
  return <span className={`badge ${COLOR_PRIORIDAD[prioridad]}`}>{txt}</span>;
}

export function Badge({ children, color = "bg-slate-100 text-slate-700" }: { children: React.ReactNode; color?: string }) {
  return <span className={`badge ${color}`}>{children}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-slate-600">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Alerta({ tipo = "info", children }: { tipo?: "info" | "warn" | "error" | "ok"; children: React.ReactNode }) {
  const c = {
    info: "border-brand-200 bg-brand-50 text-brand-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-red-200 bg-red-50 text-red-900",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[tipo];
  return <div className={`rounded-lg border px-3 py-2 text-sm ${c}`}>{children}</div>;
}

/** Barra de filtros por GET: cada listado la usa con sus propios campos. */
export function Filtros({ children, limpiar }: { children: React.ReactNode; limpiar: string }) {
  return (
    <form className="card mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" method="get">
      {children}
      <div className="flex items-end gap-2">
        <button className="btn-primary flex-1" type="submit">Filtrar</button>
        <Link className="btn-secondary" href={limpiar}>Limpiar</Link>
      </div>
    </form>
  );
}
