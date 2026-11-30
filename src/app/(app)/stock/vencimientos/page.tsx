import { requireUsuario } from "@/lib/auth";
import { sedesStock, sedesDeposito } from "@/lib/stockVista";
import { lotesPorVencer, rangoVencimiento } from "@/lib/stock";
import { fecha, qty, diasHasta } from "@/lib/format";
import { PageHeader, Badge, Empty, Alerta } from "@/components/ui";
import { StockTabs } from "@/components/StockTabs";
import { ActionForm, Submit } from "@/components/forms";
import { bajaLoteAction } from "@/app/actions/stock";

export default async function Vencimientos({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const sedes = await sedesStock(u);
  const dep = sedesDeposito(u, sedes);
  const sedeIds = sp.sede ? [sp.sede] : sedes.map((s) => s.id);
  const lotes = await lotesPorVencer(sedeIds, 60);
  const grupos = [
    { k: "VENCIDO", t: "Vencidos", c: "border-red-400", b: "bg-red-600 text-white" },
    { k: "30", t: "Vencen en 30 días o menos", c: "border-red-200", b: "bg-red-100 text-red-800" },
    { k: "60", t: "Vencen en 31 a 60 días (retirar según PES-03)", c: "border-amber-200", b: "bg-amber-100 text-amber-800" },
  ] as const;
  return (
    <>
      <PageHeader title="Vencimientos" subtitle="El PES-03 (6.3.2.5) pide retirar los insumos dos meses antes del vencimiento." />
      <StockTabs activo="/stock/vencimientos" extra={
        <form className="flex gap-2"><select name="sede" defaultValue={sp.sede ?? ""} className="input"><option value="">Todas las sedes</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select><button className="btn-secondary">Ver</button></form>
      } />
      {!lotes.length ? <Empty>No hay lotes que venzan en los próximos 60 días.</Empty> : (
        <div className="space-y-4">
          {grupos.map((g) => {
            const ls = lotes.filter((l) => rangoVencimiento(l.lote!.vencimiento) === g.k);
            if (!ls.length) return null;
            return (
              <div key={g.k} className={`card overflow-x-auto ${g.c}`}>
                <h2 className="h2 flex items-center gap-2">{g.t} <Badge color={g.b}>{ls.length}</Badge></h2>
                <table className="tbl">
                  <thead><tr><th>Producto</th><th>Sede</th><th>Lote</th><th>Vencimiento</th><th className="text-right">Cantidad</th><th /></tr></thead>
                  <tbody>
                    {ls.map((l) => (
                      <tr key={l.id}>
                        <td>{l.producto.descripcion}</td>
                        <td>{l.sede.nombre}</td>
                        <td>{l.lote!.numero}</td>
                        <td className="whitespace-nowrap">{fecha(l.lote!.vencimiento)} <span className="text-xs text-slate-500">({diasHasta(l.lote!.vencimiento) < 0 ? `hace ${-diasHasta(l.lote!.vencimiento)} días` : `en ${diasHasta(l.lote!.vencimiento)} días`})</span></td>
                        <td className="text-right font-semibold">{qty(l.cantidad)}</td>
                        <td>
                          {dep.includes(l.sedeId) && (
                            <ActionForm action={bajaLoteAction} className="flex gap-1">
                              <input type="hidden" name="sedeId" value={l.sedeId} /><input type="hidden" name="productoId" value={l.productoId} />
                              <input type="hidden" name="loteId" value={l.loteId ?? ""} /><input type="hidden" name="cantidad" value={Number(l.cantidad)} />
                              <Submit className="btn-danger py-1 text-xs" confirmar={`¿Dar de baja ${qty(l.cantidad)} del lote ${l.lote!.numero}?`}>Dar de baja</Submit>
                            </ActionForm>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
          <Alerta tipo="info">La baja descuenta todo el saldo del lote y queda registrada como “Baja por vencimiento”. Para devolverlo al proveedor o transferirlo, usá “Registrar movimiento”.</Alerta>
        </div>
      )}
    </>
  );
}
