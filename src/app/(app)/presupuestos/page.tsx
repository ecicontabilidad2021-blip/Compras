import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getParametroNum } from "@/lib/parametros";
import { comparativaExigida, presupuestosPorCotizacion, ESTADOS_PRESUPUESTO } from "@/lib/presupuestos";
import { ESTADO_SOLICITUD } from "@/lib/labels";
import { fecha, money } from "@/lib/format";
import { PageHeader, Filtros, Empty, Badge, EstadoBadge, PrioridadBadge } from "@/components/ui";

const VISTAS: Record<string, string> = { pendientes: "En curso (antes de la OC)", todas: "Todas con presupuestos o cotizaciones" };

export default async function Presupuestos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireRol("COMPRAS");
  const vista = sp.vista === "todas" ? "todas" : "pendientes";
  const umbral = await getParametroNum("MONTO_MIN_COTIZACIONES");
  const minCot = await getParametroNum("MIN_COTIZACIONES");
  const where: Prisma.SolicitudWhereInput = {
    ...(vista === "pendientes" ? { estado: { in: [...ESTADOS_PRESUPUESTO] } } : { cotizaciones: { some: {} } }),
    ...(sp.estado ? { estado: sp.estado as never } : {}),
    ...(sp.comparativa === "SI" ? { comparativaRequerida: true } : sp.comparativa === "NO" ? { comparativaRequerida: false } : sp.comparativa === "AUTO" ? { comparativaRequerida: null } : {}),
    ...(sp.q ? {
      OR: [
        { numero: { contains: sp.q, mode: "insensitive" } },
        { justificacionCompra: { contains: sp.q, mode: "insensitive" } },
        { items: { some: { descripcion: { contains: sp.q, mode: "insensitive" } } } },
        { cotizaciones: { some: { proveedor: { razonSocial: { contains: sp.q, mode: "insensitive" } } } } },
      ],
    } : {}),
  };
  const solicitudes = await prisma.solicitud.findMany({
    where, include: { sede: true, cotizaciones: { include: { proveedor: true } } }, orderBy: { updatedAt: "desc" }, take: 200,
  });
  const archivos = await presupuestosPorCotizacion(solicitudes.flatMap((s) => s.cotizaciones.map((c) => c.id)));

  return (
    <>
      <PageHeader title="Presupuestos y comparativas" subtitle="Presupuestos en PDF o imagen de cada proveedor, comparativa y justificación de Compras." />
      <Filtros limpiar="/presupuestos">
        <div><label className="label">Buscar</label><input className="input" name="q" defaultValue={sp.q} placeholder="Solicitud, ítem, proveedor, justificación…" /></div>
        <div><label className="label">Ver</label>
          <select className="input" name="vista" defaultValue={vista}>{Object.entries(VISTAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div><label className="label">Estado</label>
          <select className="input" name="estado" defaultValue={sp.estado ?? ""}><option value="">Todos</option>{Object.entries(ESTADO_SOLICITUD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div><label className="label">Comparativa</label>
          <select className="input" name="comparativa" defaultValue={sp.comparativa ?? ""}>
            <option value="">Todas</option><option value="AUTO">Según el monto</option><option value="SI">Requerida por Compras</option><option value="NO">Sin comparativa</option>
          </select>
        </div>
      </Filtros>
      {!solicitudes.length ? <Empty>No hay solicitudes para mostrar.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead>
              <tr><th>Solicitud</th><th>Sede</th><th>Estado</th><th className="text-right">Monto est.</th><th>Comparativa</th><th>Presupuestos</th><th>Justificación</th></tr>
            </thead>
            <tbody>
              {solicitudes.map((s) => {
                const exigida = comparativaExigida(s, umbral);
                const vivas = s.cotizaciones.filter((c) => c.estado !== "DESCARTADA");
                const conArchivo = vivas.filter((c) => (archivos.get(c.id)?.length ?? 0) > 0);
                const falta = exigida && conArchivo.length < minCot;
                const sinJustif = s.comparativaRequerida === false && !s.justificacionCompra;
                return (
                  <tr key={s.id}>
                    <td>
                      <Link className="link font-medium" href={`/solicitudes/${s.id}#cotizaciones`}>{s.numero}</Link>
                      <div className="text-xs text-slate-500">{fecha(s.createdAt)}</div>
                    </td>
                    <td>{s.sede.nombre}</td>
                    <td><div className="flex flex-wrap gap-1"><EstadoBadge estado={s.estado} /><PrioridadBadge prioridad={s.prioridad} corta /></div></td>
                    <td className="text-right whitespace-nowrap">{money(s.montoEstimado)}</td>
                    <td>
                      {exigida
                        ? <Badge color="bg-brand-100 text-brand-800">Requerida</Badge>
                        : s.comparativaRequerida === false
                          ? <><Badge color="bg-slate-100 text-slate-700">Sin comparativa</Badge><div className="text-xs text-slate-500">{s.motivoSinComparativa}</div></>
                          : <span className="text-xs text-slate-500">No requerida</span>}
                    </td>
                    <td>
                      <div className={`text-sm ${falta ? "font-semibold text-amber-700" : ""}`}>{conArchivo.length} de {vivas.length}{exigida && ` (mín. ${minCot})`}</div>
                      <ul className="text-xs">
                        {vivas.map((c) => {
                          const a = archivos.get(c.id) ?? [];
                          return (
                            <li key={c.id}>
                              {a.length ? <a className="link" href={`/adjuntos/${a[0].id}?ver=1`} target="_blank" rel="noopener">📎 {c.proveedor.razonSocial}</a> : <span className="text-slate-500">{c.proveedor.razonSocial} (sin archivo)</span>}
                              {c.estado === "ELEGIDA" && <span className="ml-1 font-semibold text-emerald-700">✓ elegida</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </td>
                    <td className="max-w-xs text-xs">
                      {s.justificacionCompra ? <span className="line-clamp-3">{s.justificacionCompra}</span> : sinJustif ? <span className="font-semibold text-amber-700">Falta</span> : <span className="text-slate-400">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
