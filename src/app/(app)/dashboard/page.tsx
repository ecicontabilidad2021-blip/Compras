import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUsuario, sedesVisibles } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money, isoDate } from "@/lib/format";
import { PageHeader, Badge } from "@/components/ui";
import { Barras, Columnas } from "@/components/Barras";
import {
  puedeVerAnalitica, filtroDesde, gasto, agrupar, mesesDelPeriodo, solicitudesAbiertasPorEstado, tiemposPorEtapa, urgentesVsProgramadas, alertas,
} from "@/lib/analitica";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const etiquetaMes = (k: string) => `${MESES[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`;
const millones = (n: number) => (Math.abs(n) >= 1_000_000 ? `$ ${(n / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : money(n).replace(/,\d\d$/, ""));
const dias = (n: number | null) => (n === null ? "—" : n < 1 / 24 ? "< 1 h" : n < 1 ? `${Math.round(n * 24)} h` : `${n.toLocaleString("es-AR", { maximumFractionDigits: 1 })} días`);

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  if (!puedeVerAnalitica(u)) redirect("/");
  const f = filtroDesde(u, sp);
  const visibles = sedesVisibles(u);
  const [sedes, filasGasto, abiertas, tiempos, urg, alerts] = await Promise.all([
    prisma.sede.findMany({ where: visibles ? { id: { in: visibles } } : {}, orderBy: { nombre: "asc" } }),
    gasto(f),
    solicitudesAbiertasPorEstado(f),
    tiemposPorEtapa(f),
    urgentesVsProgramadas(f),
    alertas(u, f.sedeIds),
  ]);
  const total = filasGasto.reduce((a, x) => a + x.importe, 0);
  const porMes = agrupar(filasGasto, (x) => x.mes, (x) => x.importe);
  const meses = mesesDelPeriodo(f).map((k) => ({ k, v: porMes.find((m) => m.k === k)?.v ?? 0 }));
  const porCategoria = agrupar(filasGasto, (x) => x.categoria, (x) => x.importe);
  const porSede = agrupar(filasGasto, (x) => x.sede, (x) => x.importe);
  const porProveedor = agrupar(filasGasto, (x) => x.proveedor, (x) => x.importe);
  const topProv = porProveedor.slice(0, 7);
  if (porProveedor.length > 7) topProv.push({ k: `Otros (${porProveedor.length - 7})`, v: porProveedor.slice(7).reduce((a, x) => a + x.v, 0) });
  const totalAbiertas = abiertas.reduce((a, x) => a + x.cantidad, 0);
  const noProgramadas = urg.filas.slice(1).reduce((a, x) => a + x.cantidad, 0);
  const alertasActivas = alerts.filter((a) => a.n > 0);
  const qs = new URLSearchParams({ desde: isoDate(f.desde), hasta: isoDate(f.hasta), ...(sp.sede ? { sede: sp.sede } : {}) }).toString();

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Montos netos de IVA, en pesos (las OC en dólares se convierten al tipo de cambio de la OC)." actions={<Link href={`/reportes?${qs}`} className="btn-secondary">Ir a reportes</Link>} />
      <form className="card mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm"><span className="label">Desde</span><input type="date" name="desde" defaultValue={isoDate(f.desde)} className="input w-auto" /></label>
        <label className="text-sm"><span className="label">Hasta</span><input type="date" name="hasta" defaultValue={isoDate(f.hasta)} className="input w-auto" /></label>
        <label className="text-sm"><span className="label">Sede</span>
          <select name="sede" defaultValue={sp.sede ?? ""} className="input w-auto">
            <option value="">{visibles ? "Mis sedes" : "Todas las sedes"}</option>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <button className="btn-primary">Aplicar</button>
        <Link href="/dashboard" className="btn-secondary">Últimos 6 meses</Link>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Gasto comprometido en OC</div><div className="text-2xl font-bold tabular-nums">{millones(total)}</div><div className="text-xs text-slate-500">{new Set(filasGasto.map((x) => x.oc)).size} OC en el período</div></div>
        <Link href="/solicitudes" className="card"><div className="text-xs font-semibold uppercase text-slate-500">Solicitudes abiertas</div><div className="text-2xl font-bold tabular-nums">{totalAbiertas}</div><div className="text-xs text-slate-500">hoy, en todas las etapas</div></Link>
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Compras no programadas</div><div className="text-2xl font-bold tabular-nums">{urg.total ? Math.round((noProgramadas / urg.total) * 100) : 0} %</div><div className="text-xs text-slate-500">{noProgramadas} de {urg.total} solicitudes del período</div></div>
        <div className={`card ${alertasActivas.some((a) => a.grave) ? "border-red-300 bg-red-50" : ""}`}><div className="text-xs font-semibold uppercase text-slate-500">Alertas activas</div><div className="text-2xl font-bold tabular-nums">{alertasActivas.length}</div><div className="text-xs text-slate-500">ver detalle abajo</div></div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Gasto por mes</h2>
          <Columnas datos={meses} formato={millones} etiqueta={etiquetaMes} />
          <details className="mt-2 text-sm"><summary className="cursor-pointer text-slate-500">Ver tabla</summary>
            <table className="tbl mt-1"><tbody>{meses.map((m) => <tr key={m.k}><td>{etiquetaMes(m.k)}</td><td className="text-right tabular-nums">{money(m.v)}</td></tr>)}</tbody></table>
          </details>
        </section>
        <section className="card">
          <h2 className="h2">Alertas</h2>
          {!alertasActivas.length ? <p className="text-sm text-slate-500">No hay alertas.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {alertasActivas.map((a) => (
                <li key={a.texto} className="flex items-center justify-between gap-2 py-2">
                  <Link href={a.href} className="link">{a.grave ? "⚠ " : ""}{a.texto}</Link>
                  <span className="flex items-center gap-2">{"monto" in a && a.monto ? <span className="text-xs text-slate-500">{money(a.monto)}</span> : null}<Badge color={a.grave ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}>{a.n}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card"><h2 className="h2">Gasto por categoría</h2><Barras datos={porCategoria} formato={millones} /></section>
        <section className="card"><h2 className="h2">Gasto por sede de entrega</h2><Barras datos={porSede} formato={millones} /></section>
        <section className="card"><h2 className="h2">Gasto por proveedor</h2><Barras datos={topProv} formato={millones} /></section>
        <section className="card">
          <h2 className="h2">Solicitudes abiertas por etapa</h2>
          <Barras datos={abiertas.map((a) => ({ k: a.etiqueta, v: a.cantidad, href: `/solicitudes?estado=${a.estado}` }))} formato={(n) => String(n)} vacio="No hay solicitudes abiertas." />
        </section>
        <section className="card">
          <h2 className="h2">Tiempo promedio por etapa</h2>
          <p className="mb-2 text-xs text-slate-500">Solicitudes enviadas en el período. Cada etapa promedia sólo las compras que la completaron.</p>
          <table className="tbl"><thead><tr><th>Etapa</th><th className="text-right">Promedio</th><th className="text-right">Casos</th></tr></thead>
            <tbody>{tiempos.map((t) => <tr key={t.etapa}><td>{t.etapa}</td><td className="text-right tabular-nums">{dias(t.dias)}</td><td className="text-right tabular-nums">{t.casos}</td></tr>)}</tbody>
          </table>
        </section>
        <section className="card">
          <h2 className="h2">Urgentes y críticas frente a programadas</h2>
          <table className="tbl"><thead><tr><th>Tipo</th><th className="text-right">Solicitudes</th><th className="text-right">%</th><th className="text-right">Monto estimado</th></tr></thead>
            <tbody>{urg.filas.map((r) => <tr key={r.etiqueta}><td>{r.etiqueta}</td><td className="text-right tabular-nums">{r.cantidad}</td><td className="whitespace-nowrap text-right tabular-nums">{urg.total ? Math.round((r.cantidad / urg.total) * 100) : 0} %</td><td className="whitespace-nowrap text-right tabular-nums">{millones(r.monto)}</td></tr>)}</tbody>
          </table>
        </section>
      </div>
    </>
  );
}
