import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sedesStock, sedesDeposito } from "@/lib/stockVista";
import { TIPO_MOVIMIENTO } from "@/lib/labels";
import { fechaHora, fecha, qty } from "@/lib/format";
import { PageHeader, Filtros, Empty, Alerta } from "@/components/ui";
import { StockTabs } from "@/components/StockTabs";

export default async function Movimientos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const sedes = await sedesStock(u);
  const sedeIds = sp.sede ? [sp.sede].filter((s) => sedes.some((x) => x.id === s)) : sedes.map((s) => s.id);
  const where: Prisma.MovimientoStockWhereInput = {
    sedeId: { in: sedeIds },
    ...(sp.producto ? { productoId: sp.producto } : {}),
    ...(sp.tipo ? { tipo: sp.tipo as never } : {}),
    ...(sp.q ? { producto: { OR: [{ codigo: { contains: sp.q, mode: "insensitive" } }, { descripcion: { contains: sp.q, mode: "insensitive" } }] } } : {}),
  };
  const [movs, producto] = await Promise.all([
    prisma.movimientoStock.findMany({ where, include: { producto: true, sede: true, lote: true, usuario: true, unidad: true }, orderBy: { fecha: "desc" }, take: 300 }),
    sp.producto ? prisma.producto.findUnique({ where: { id: sp.producto } }) : null,
  ]);
  return (
    <>
      <PageHeader title="Movimientos de stock" subtitle={producto ? `${producto.codigo} · ${producto.descripcion}` : undefined} actions={sedesDeposito(u, sedes).length > 0 && <Link href="/stock/movimiento" className="btn-primary">+ Registrar movimiento</Link>} />
      <StockTabs activo="/stock/movimientos" />
      {sp.ok && <div className="mb-3"><Alerta tipo="ok">Movimiento registrado.</Alerta></div>}
      <Filtros limpiar="/stock/movimientos">
        <div><label className="label">Buscar producto</label><input className="input" name="q" defaultValue={sp.q} /></div>
        <div><label className="label">Sede</label><select className="input" name="sede" defaultValue={sp.sede ?? ""}><option value="">Todas</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
        <div><label className="label">Tipo</label><select className="input" name="tipo" defaultValue={sp.tipo ?? ""}><option value="">Todos</option>{Object.entries(TIPO_MOVIMIENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {sp.producto && <input type="hidden" name="producto" value={sp.producto} />}
      </Filtros>
      {!movs.length ? <Empty>Sin movimientos.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Sede</th><th>Lote</th><th className="text-right">Cantidad</th><th className="text-right">Saldo</th><th>Detalle</th><th>Usuario</th></tr></thead>
            <tbody>
              {movs.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap">{fechaHora(m.fecha)}</td>
                  <td className="text-xs">{TIPO_MOVIMIENTO[m.tipo]}</td>
                  <td>{m.producto.descripcion}</td>
                  <td>{m.sede.nombre}</td>
                  <td className="text-xs">{m.lote ? `${m.lote.numero} · ${fecha(m.lote.vencimiento)}` : "—"}</td>
                  <td className={`text-right font-semibold ${Number(m.cantidad) < 0 ? "text-red-700" : "text-emerald-700"}`}>{Number(m.cantidad) > 0 ? "+" : ""}{qty(m.cantidad)}</td>
                  <td className="text-right">{qty(m.saldo)}</td>
                  <td className="text-xs">{m.unidad && <b>{m.unidad.codigo} </b>}{m.motivo}{m.paciente && <div>Paciente: {m.paciente} · Médico: {m.medico} · Receta {m.receta}</div>}</td>
                  <td className="text-xs">{m.usuario.nombre}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
