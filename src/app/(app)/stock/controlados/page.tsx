import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sedesStock } from "@/lib/stockVista";
import { TIPO_MOVIMIENTO } from "@/lib/labels";
import { fechaHora, fecha, qty, parseDate } from "@/lib/format";
import { PageHeader, Empty, Badge } from "@/components/ui";
import { StockTabs } from "@/components/StockTabs";

export default async function LibroControlados({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const sedes = await sedesStock(u);
  const sedeIds = sp.sede ? [sp.sede] : sedes.map((s) => s.id);
  const desde = parseDate(sp.desde ?? null), hasta = parseDate(sp.hasta ?? null);
  const movs = await prisma.movimientoStock.findMany({
    where: {
      sedeId: { in: sedeIds }, producto: { controlado: { not: "NO" } },
      ...(desde || hasta ? { fecha: { ...(desde ? { gte: new Date(desde.getTime() - 12 * 3600_000) } : {}), ...(hasta ? { lte: new Date(hasta.getTime() + 12 * 3600_000) } : {}) } } : {}),
    },
    include: { producto: true, sede: true, lote: true, usuario: true, unidad: true, recepcion: { include: { valido: true } } },
    orderBy: { fecha: "asc" },
  });
  const saldos = await prisma.stockProducto.findMany({ where: { sedeId: { in: sedeIds }, producto: { controlado: { not: "NO" } } }, include: { producto: true, sede: true } });
  return (
    <>
      <PageHeader title="Libro de psicofármacos y estupefacientes" subtitle="Compras, suministros y bajas de medicamentos controlados (PES-03 6.3.2.6). Usá Imprimir del navegador para archivarlo." />
      <StockTabs activo="/stock/controlados" extra={
        <form className="flex flex-wrap gap-2">
          <select name="sede" defaultValue={sp.sede ?? ""} className="input w-auto"><option value="">Todas las sedes</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select>
          <input name="desde" type="date" defaultValue={sp.desde} className="input w-auto" /><input name="hasta" type="date" defaultValue={sp.hasta} className="input w-auto" />
          <button className="btn-secondary">Ver</button>
        </form>
      } />
      <div className="card mb-4">
        <h2 className="h2">Saldos actuales</h2>
        <div className="flex flex-wrap gap-2 text-sm">{saldos.map((s) => <Badge key={s.id} color="bg-slate-100 text-slate-800">{s.sede.nombre} · {s.producto.descripcion}: <b className="ml-1">{qty(s.cantidad)}</b></Badge>)}</div>
      </div>
      {!movs.length ? <Empty>Sin movimientos de controlados en el período.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Fecha</th><th>Sede</th><th>Medicamento</th><th>Lote / vto.</th><th>Movimiento</th><th className="text-right">Entrada</th><th className="text-right">Salida</th><th className="text-right">Saldo</th><th>Médico / receta / paciente</th><th>Registró / validó</th></tr></thead>
            <tbody>
              {movs.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap">{fechaHora(m.fecha)}</td>
                  <td>{m.sede.nombre}</td>
                  <td>{m.producto.descripcion}</td>
                  <td className="text-xs">{m.lote ? `${m.lote.numero} · ${fecha(m.lote.vencimiento)}` : "—"}</td>
                  <td className="text-xs">{TIPO_MOVIMIENTO[m.tipo]}{m.unidad && ` · ${m.unidad.codigo}`}{m.motivo && <div className="text-slate-500">{m.motivo}</div>}</td>
                  <td className="text-right">{Number(m.cantidad) > 0 ? qty(m.cantidad) : ""}</td>
                  <td className="text-right">{Number(m.cantidad) < 0 ? qty(-Number(m.cantidad)) : ""}</td>
                  <td className="text-right font-semibold">{qty(m.saldo)}</td>
                  <td className="text-xs">{m.medico ? <>Médico: {m.medico}<br />Receta {m.receta}<br />{m.paciente}</> : "—"}</td>
                  <td className="text-xs">{m.usuario.nombre}{m.recepcion?.valido && <div>Validó: {m.recepcion.valido.nombre}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
