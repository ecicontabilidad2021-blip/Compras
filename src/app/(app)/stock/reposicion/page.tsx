import Link from "next/link";
import { requireUsuario } from "@/lib/auth";
import { sedesStock } from "@/lib/stockVista";
import { sugerenciasReposicion } from "@/lib/stock";
import { qty, money } from "@/lib/format";
import { PageHeader, Badge, Empty } from "@/components/ui";
import { StockTabs } from "@/components/StockTabs";

export default async function Reposicion({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const sedes = await sedesStock(u);
  const sedeIds = sp.sede ? [sp.sede] : sedes.map((s) => s.id);
  const sug = await sugerenciasReposicion(sedeIds);
  const porSede = new Map<string, typeof sug>();
  for (const s of sug) porSede.set(s.sedeId, [...(porSede.get(s.sedeId) ?? []), s]);
  return (
    <>
      <PageHeader title="Reposición sugerida" subtitle="Productos en o bajo el punto de pedido. La cantidad sugerida descuenta lo que ya está pedido (solicitudes abiertas y OC sin recibir)." />
      <StockTabs activo="/stock/reposicion" />
      {!sug.length ? <Empty>No hay productos para reponer.</Empty> : (
        <div className="space-y-4">
          {[...porSede.entries()].map(([sedeId, items]) => (
            <form key={sedeId} action="/solicitudes/nueva" method="get" className="card overflow-x-auto">
              <input type="hidden" name="sede" value={sedeId} />
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="h2 mb-0">{items[0].sede.nombre}</h2>
                <button className="btn-primary">Crear solicitud de reposición</button>
              </div>
              <table className="tbl">
                <thead><tr><th /><th>Producto</th><th className="text-right">Stock</th><th className="text-right">Mín. / PP</th><th className="text-right">Ya pedido</th><th className="text-right">Sugerido</th><th className="text-right">Costo est.</th></tr></thead>
                <tbody>
                  {items.map((s) => (
                    <tr key={s.id}>
                      <td><input type="checkbox" name="item" value={`${s.productoId}:${s.sugerida}`} defaultChecked /></td>
                      <td>{s.producto.descripcion} {s.bajoMinimo && <Badge color="bg-red-100 text-red-800">Bajo mínimo</Badge>}</td>
                      <td className="text-right font-semibold">{qty(s.cantidad)}</td>
                      <td className="text-right text-xs">{qty(s.minimo)} / {qty(s.puntoPedido)}</td>
                      <td className="text-right">{s.pedido ? qty(s.pedido) : "—"}</td>
                      <td className="text-right font-semibold text-brand-800">{qty(s.sugerida)} {s.producto.unidadMedida}</td>
                      <td className="text-right">{s.producto.ultimoPrecio ? money(Number(s.producto.ultimoPrecio) * s.sugerida) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">La solicitud se abre en borrador con estos ítems para que completes área, centro de costo y cantidades antes de enviarla.</p>
            </form>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Configurá mínimos y puntos de pedido desde <Link className="link" href="/stock">Stock</Link> → Niveles.</p>
    </>
  );
}
