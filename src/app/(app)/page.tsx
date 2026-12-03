import Link from "next/link";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { aprobacionesPendientesDe, whereSolicitudesVisibles } from "@/lib/consultas";
import { ESTADO_SOLICITUD } from "@/lib/labels";
import { fecha, money, diasHasta } from "@/lib/format";
import { EstadoBadge, PrioridadBadge, PageHeader, Badge } from "@/components/ui";
import { sugerenciasReposicion, lotesPorVencer, rangoVencimiento } from "@/lib/stock";
import { sedesVisibles } from "@/lib/auth";
import { ROLES_SOLICITANTES } from "@/lib/permisos";

const ABIERTOS = ["EN_APROBACION", "OBSERVADA", "APROBADA", "COMPRA_CRITICA", "EN_COTIZACION", "ADJUDICADA", "OC_EMITIDA", "RECIBIDA_PARCIAL"] as const;

export default async function Inicio() {
  const u = await requireUsuario();
  const vis = whereSolicitudesVisibles(u);
  const en30 = new Date(Date.now() + 30 * 86_400_000);
  const [aprob, porEstado, criticas, mias, docs, objetadas] = await Promise.all([
    aprobacionesPendientesDe(u),
    prisma.solicitud.groupBy({ by: ["estado"], where: { ...vis, estado: { in: [...ABIERTOS] } }, _count: true }),
    prisma.solicitud.findMany({ where: { ...vis, prioridad: "CRITICA", estado: { in: [...ABIERTOS] } }, include: { unidad: true, sede: true }, orderBy: { createdAt: "desc" } }),
    prisma.solicitud.findMany({ where: { solicitanteId: u.id }, orderBy: { updatedAt: "desc" }, take: 6 }),
    tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF")
      ? prisma.documentoProveedor.findMany({ where: { venceEl: { lte: en30 }, proveedor: { estado: { in: ["APROBADO", "POTENCIAL"] } } }, include: { proveedor: true }, orderBy: { venceEl: "asc" } })
      : Promise.resolve([]),
    tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF", "DIRECCION") ? prisma.solicitud.count({ where: { estadoPosterior: "OBJETADA" } }) : Promise.resolve(0),
  ]);
  const sedesU = sedesVisibles(u);
  const [reponer, porVencer] = await Promise.all([sugerenciasReposicion(sedesU), lotesPorVencer(sedesU, 60)]);
  const vencidos = porVencer.filter((l) => rangoVencimiento(l.lote!.vencimiento) === "VENCIDO").length;
  const a30 = porVencer.filter((l) => rangoVencimiento(l.lote!.vencimiento) === "30").length;
  const a60 = porVencer.length - vencidos - a30;
  const cuenta = Object.fromEntries(porEstado.map((p) => [p.estado, p._count]));

  return (
    <>
      <PageHeader title={`Hola, ${u.nombre.split(" ")[0]}`} actions={tieneRol(u, ...ROLES_SOLICITANTES) && <Link href="/solicitudes/nueva" className="btn-primary">+ Nueva solicitud</Link>} />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link href="/aprobaciones" className={`card ${aprob.length ? "border-amber-400 bg-amber-50" : ""}`}>
            <div className="text-xs font-semibold uppercase text-slate-500">Esperan mi aprobación</div>
            <div className="text-3xl font-bold">{aprob.length}</div>
          </Link>
          <Link href="/solicitudes?prioridad=CRITICA" className={`card ${criticas.length ? "border-red-400 bg-red-50" : ""}`}>
            <div className="text-xs font-semibold uppercase text-slate-500">Críticas abiertas</div>
            <div className="text-3xl font-bold">{criticas.length}</div>
          </Link>
          <Link href="/solicitudes?estado=EN_COTIZACION" className="card">
            <div className="text-xs font-semibold uppercase text-slate-500">En cotización</div>
            <div className="text-3xl font-bold">{cuenta.EN_COTIZACION ?? 0}</div>
          </Link>
          <Link href="/solicitudes?estado=OC_EMITIDA" className="card">
            <div className="text-xs font-semibold uppercase text-slate-500">OC por recibir</div>
            <div className="text-3xl font-bold">{(cuenta.OC_EMITIDA ?? 0) + (cuenta.RECIBIDA_PARCIAL ?? 0)}</div>
          </Link>
        </div>

        {criticas.length > 0 && (
          <div className="card border-red-300">
            <h2 className="h2 text-red-700">Unidades esperando compras críticas</h2>
            <ul className="space-y-1 text-sm">
              {criticas.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/solicitudes/${s.id}`} className="link font-medium">{s.numero}</Link>
                  <b>{s.unidad?.codigo}</b> <span className="text-slate-500">{s.sede.nombre}</span> <EstadoBadge estado={s.estado} />
                  {s.estadoPosterior === "PENDIENTE" && <Badge color="bg-amber-100 text-amber-800">Ratificación pendiente</Badge>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card">
            <h2 className="h2">Solicitudes abiertas por estado</h2>
            <ul className="space-y-1 text-sm">
              {ABIERTOS.map((e) => (
                <li key={e} className="flex items-center justify-between">
                  <Link className="link" href={`/solicitudes?estado=${e}`}>{ESTADO_SOLICITUD[e]}</Link>
                  <span className="font-semibold">{cuenta[e] ?? 0}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <h2 className="h2">Mis solicitudes recientes</h2>
            {!mias.length ? <p className="text-sm text-slate-500">Todavía no creaste solicitudes.</p> : (
              <ul className="space-y-2 text-sm">
                {mias.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span><Link className="link font-medium" href={`/solicitudes/${s.id}`}>{s.numero}</Link> <PrioridadBadge prioridad={s.prioridad} corta /></span>
                    <span className="flex items-center gap-2 text-slate-500">{money(s.montoEstimado)} <EstadoBadge estado={s.estado} /></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {(docs.length > 0 || objetadas > 0 || reponer.length > 0 || porVencer.length > 0) && (
          <div className="card">
            <h2 className="h2">Alertas</h2>
            <ul className="space-y-1 text-sm">
              {reponer.length > 0 && <li><Badge color="bg-amber-100 text-amber-800">Stock</Badge> <Link className="link" href="/stock/reposicion">{reponer.length} producto(s) en o bajo el punto de pedido</Link>{reponer.some((r) => r.bajoMinimo) && <>, {reponer.filter((r) => r.bajoMinimo).length} bajo el mínimo</>}.</li>}
              {porVencer.length > 0 && <li><Badge color={vencidos ? "bg-red-600 text-white" : "bg-amber-100 text-amber-800"}>Vencimientos</Badge> <Link className="link" href="/stock/vencimientos">{vencidos} lote(s) vencido(s), {a30} vencen en 30 días y {a60} en 60 días</Link>.</li>}
              {objetadas > 0 && <li><Badge color="bg-red-100 text-red-800">Objetadas</Badge> {objetadas} compra(s) crítica(s) objetada(s) en la aprobación posterior.</li>}
              {docs.map((d) => {
                const dias = diasHasta(d.venceEl!);
                return (
                  <li key={d.id}>
                    <Badge color={dias < 0 ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}>{dias < 0 ? "Vencido" : `Vence en ${dias} días`}</Badge>{" "}
                    <Link className="link" href={`/proveedores/${d.proveedorId}`}>{d.proveedor.razonSocial}</Link>: {d.tipo} ({fecha(d.venceEl)})
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
