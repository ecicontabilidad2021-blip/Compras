import Link from "next/link";
import { requireRol, sedesVisibles } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ESTADO_OC } from "@/lib/labels";
import { fecha, diasHasta } from "@/lib/format";
import { PageHeader, Empty, Badge } from "@/components/ui";

export default async function Recepciones() {
  const u = await requireRol("DEPOSITO");
  const sedes = sedesVisibles(u);
  const filtroSede = sedes ? { sedeEntregaId: { in: sedes } } : {};
  const [porRecibir, validar] = await Promise.all([
    prisma.ordenCompra.findMany({
      where: { estado: { in: ["EMITIDA", "ENVIADA", "RECIBIDA_PARCIAL"] }, ...filtroSede },
      include: { proveedor: true, sedeEntrega: true, solicitud: true, _count: { select: { items: true } } },
      orderBy: { emitidaEl: "asc" },
    }),
    prisma.recepcion.findMany({
      where: { requiereValidacion: true, validoId: null, ...(sedes ? { sedeId: { in: sedes } } : {}) },
      include: { orden: { include: { proveedor: true } }, recibio: true },
    }),
  ]);
  return (
    <>
      <PageHeader title="Recepciones" subtitle="Órdenes de compra pendientes de recibir en tus sedes." />
      {validar.length > 0 && (
        <div className="card mb-4 border-red-300 bg-red-50">
          <h2 className="h2">Controlados para validar</h2>
          <ul className="space-y-1 text-sm">
            {validar.map((r) => (
              <li key={r.id}><Link className="link" href={`/ordenes/${r.ordenId}`}>{r.orden.numero}</Link> · {r.orden.proveedor.razonSocial} · registró {r.recibio.nombre} el {fecha(r.fecha)}</li>
            ))}
          </ul>
        </div>
      )}
      {!porRecibir.length ? <Empty>No hay mercadería pendiente.</Empty> : (
        <div className="space-y-2">
          {porRecibir.map((o) => {
            const esperada = o.plazoEntregaDias != null ? new Date(o.emitidaEl.getTime() + o.plazoEntregaDias * 86_400_000) : null;
            const atrasada = esperada && diasHasta(esperada) < 0;
            return (
              <Link key={o.id} href={`/ordenes/${o.id}`} className="card flex flex-col gap-1 hover:border-brand-400 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><b>{o.numero}</b><Badge>{ESTADO_OC[o.estado]}</Badge>{atrasada && <Badge color="bg-red-100 text-red-800">Atrasada</Badge>}</div>
                  <div className="text-sm text-slate-600">{o.proveedor.razonSocial} · {o._count.items} ítem(s) · {o.sedeEntrega.nombre}</div>
                </div>
                <div className="text-sm text-slate-500">{esperada ? `Entrega esperada ${fecha(esperada)}` : `Emitida ${fecha(o.emitidaEl)}`}</div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
