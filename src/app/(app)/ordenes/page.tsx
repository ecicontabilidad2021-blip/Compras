import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireUsuario, sedesVisibles } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ESTADO_OC } from "@/lib/labels";
import { fecha, money } from "@/lib/format";
import { PageHeader, Filtros, Empty, Badge } from "@/components/ui";

const COLOR: Record<string, string> = {
  EMITIDA: "bg-violet-100 text-violet-800", ENVIADA: "bg-sky-100 text-sky-800", RECIBIDA_PARCIAL: "bg-teal-100 text-teal-800",
  RECIBIDA: "bg-teal-200 text-teal-900", ANULADA: "bg-slate-100 text-slate-500 line-through", BORRADOR: "bg-slate-100",
};

export default async function Ordenes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const sedes = sedesVisibles(u);
  const where: Prisma.OrdenCompraWhereInput = {
    ...(sedes ? { sedeEntregaId: { in: sedes } } : {}),
    ...(sp.estado ? { estado: sp.estado as never } : {}),
    ...(sp.proveedor ? { proveedorId: sp.proveedor } : {}),
    ...(sp.q ? { OR: [{ numero: { contains: sp.q, mode: "insensitive" } }, { solicitud: { numero: { contains: sp.q, mode: "insensitive" } } }, { items: { some: { descripcion: { contains: sp.q, mode: "insensitive" } } } }] } : {}),
  };
  const [ordenes, proveedores] = await Promise.all([
    prisma.ordenCompra.findMany({ where, include: { proveedor: true, sedeEntrega: true, solicitud: true }, orderBy: { emitidaEl: "desc" }, take: 200 }),
    prisma.proveedor.findMany({ orderBy: { razonSocial: "asc" }, select: { id: true, razonSocial: true } }),
  ]);
  return (
    <>
      <PageHeader title="Órdenes de compra" />
      <Filtros limpiar="/ordenes">
        <div><label className="label">Buscar</label><input className="input" name="q" defaultValue={sp.q} placeholder="N° OC, solicitud, ítem…" /></div>
        <div><label className="label">Estado</label>
          <select className="input" name="estado" defaultValue={sp.estado ?? ""}><option value="">Todos</option>{Object.entries(ESTADO_OC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div className="lg:col-span-2"><label className="label">Proveedor</label>
          <select className="input" name="proveedor" defaultValue={sp.proveedor ?? ""}><option value="">Todos</option>{proveedores.map((p) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}</select>
        </div>
      </Filtros>
      {!ordenes.length ? <Empty>No hay órdenes de compra.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Número</th><th>Fecha</th><th>Proveedor</th><th>Entrega</th><th>Solicitud</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
            <tbody>
              {ordenes.map((o) => (
                <tr key={o.id}>
                  <td><Link className="link font-medium" href={`/ordenes/${o.id}`}>{o.numero}</Link></td>
                  <td>{fecha(o.emitidaEl)}</td>
                  <td>{o.proveedor.razonSocial}</td>
                  <td>{o.sedeEntrega.nombre}</td>
                  <td><Link className="link" href={`/solicitudes/${o.solicitudId}`}>{o.solicitud.numero}</Link></td>
                  <td className="text-right whitespace-nowrap">{money(o.total, o.moneda)}</td>
                  <td><Badge color={COLOR[o.estado]}>{ESTADO_OC[o.estado]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
