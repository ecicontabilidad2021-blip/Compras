import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { ROLES_SOLICITANTES } from "@/lib/permisos";
import { prisma } from "@/lib/db";
import { whereSolicitudesVisibles } from "@/lib/consultas";
import { ESTADO_SOLICITUD, PRIORIDAD } from "@/lib/labels";
import { fecha, money } from "@/lib/format";
import { EstadoBadge, PrioridadBadge, PageHeader, Filtros, Empty, Badge } from "@/components/ui";

type SP = Promise<Record<string, string | undefined>>;

export default async function Solicitudes({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const where: Prisma.SolicitudWhereInput = { AND: [whereSolicitudesVisibles(u)] };
  const and = where.AND as Prisma.SolicitudWhereInput[];
  if (sp.q) and.push({ OR: [
    { numero: { contains: sp.q, mode: "insensitive" } },
    { justificacion: { contains: sp.q, mode: "insensitive" } },
    { items: { some: { descripcion: { contains: sp.q, mode: "insensitive" } } } },
    { solicitante: { nombre: { contains: sp.q, mode: "insensitive" } } },
  ] });
  if (sp.estado) and.push({ estado: sp.estado as never });
  if (sp.prioridad) and.push({ prioridad: sp.prioridad as never });
  if (sp.sede) and.push({ sedeId: sp.sede });
  if (sp.mias) and.push({ solicitanteId: u.id });

  const [solicitudes, sedes] = await Promise.all([
    prisma.solicitud.findMany({
      where, orderBy: { createdAt: "desc" }, take: 200,
      include: { sede: true, unidad: true, solicitante: { select: { nombre: true } }, _count: { select: { items: true } } },
    }),
    prisma.sede.findMany({ orderBy: { nombre: "asc" } }),
  ]);

  return (
    <>
      <PageHeader title="Solicitudes de compra" actions={tieneRol(u, ...ROLES_SOLICITANTES) && <Link href="/solicitudes/nueva" className="btn-primary">+ Nueva solicitud</Link>} />
      <Filtros limpiar="/solicitudes">
        <div className="lg:col-span-1">
          <label className="label">Buscar</label>
          <input className="input" name="q" defaultValue={sp.q} placeholder="N°, ítem, solicitante…" />
        </div>
        <div>
          <label className="label">Estado</label>
          <select className="input" name="estado" defaultValue={sp.estado ?? ""}>
            <option value="">Todos</option>
            {Object.entries(ESTADO_SOLICITUD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Prioridad</label>
          <select className="input" name="prioridad" defaultValue={sp.prioridad ?? ""}>
            <option value="">Todas</option>
            {Object.entries(PRIORIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Sede</label>
          <select className="input" name="sede" defaultValue={sp.sede ?? ""}>
            <option value="">Todas</option>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </div>
      </Filtros>

      {!solicitudes.length ? <Empty>No hay solicitudes con esos filtros.</Empty> : (
        <>
          {/* Tarjetas en celular */}
          <div className="space-y-2 md:hidden">
            {solicitudes.map((s) => (
              <Link key={s.id} href={`/solicitudes/${s.id}`} className="card block">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{s.numero}</span>
                  <EstadoBadge estado={s.estado} />
                </div>
                <div className="mt-1 line-clamp-2 text-sm text-slate-600">{s.justificacion}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <PrioridadBadge prioridad={s.prioridad} corta />
                  <span>{s.sede.nombre}{s.unidad ? ` · ${s.unidad.codigo}` : ""}</span>
                  <span>{money(s.montoEstimado)}</span>
                  <span>{fecha(s.createdAt)}</span>
                </div>
              </Link>
            ))}
          </div>
          {/* Tabla en escritorio */}
          <div className="card hidden overflow-x-auto p-0 md:block">
            <table className="tbl">
              <thead><tr><th>Número</th><th>Fecha</th><th>Solicitante</th><th>Destino</th><th>Detalle</th><th>Prioridad</th><th className="text-right">Monto est.</th><th>Estado</th></tr></thead>
              <tbody>
                {solicitudes.map((s) => (
                  <tr key={s.id}>
                    <td><Link className="link font-medium" href={`/solicitudes/${s.id}`}>{s.numero}</Link></td>
                    <td>{fecha(s.createdAt)}</td>
                    <td>{s.solicitante.nombre}</td>
                    <td>{s.sede.nombre}{s.unidad && <div className="text-xs text-slate-500">{s.unidad.codigo}</div>}</td>
                    <td className="max-w-xs"><div className="line-clamp-2">{s.justificacion}</div><div className="text-xs text-slate-500">{s._count.items} ítem(s)</div></td>
                    <td><PrioridadBadge prioridad={s.prioridad} corta /></td>
                    <td className="text-right whitespace-nowrap">{money(s.montoEstimado)}</td>
                    <td>
                      <EstadoBadge estado={s.estado} />
                      {s.estadoPosterior === "PENDIENTE" && <div className="mt-1"><Badge color="bg-amber-100 text-amber-800">Ratificación pendiente</Badge></div>}
                      {s.estadoPosterior === "OBJETADA" && <div className="mt-1"><Badge color="bg-red-100 text-red-800">Objetada</Badge></div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
