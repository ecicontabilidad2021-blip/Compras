import Link from "next/link";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sedesStock, sedesDeposito } from "@/lib/stockVista";
import { rangoVencimiento } from "@/lib/stock";
import { fecha, qty } from "@/lib/format";
import { PageHeader, Filtros, Badge, Empty } from "@/components/ui";
import { StockTabs } from "@/components/StockTabs";
import { ActionForm, Submit } from "@/components/forms";
import { nivelesAction } from "@/app/actions/stock";

export default async function Stock({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const sedes = await sedesStock(u);
  const sedeIds = sp.sede ? [sp.sede].filter((s) => sedes.some((x) => x.id === s)) : sedes.map((s) => s.id);
  const dep = sedesDeposito(u, sedes);
  const editaNiveles = (sedeId: string) => dep.includes(sedeId) || tieneRol(u, "COMPRAS", "ADMIN");

  const filas = await prisma.stockProducto.findMany({
    where: {
      sedeId: { in: sedeIds },
      ...(sp.q ? { producto: { OR: [{ codigo: { contains: sp.q, mode: "insensitive" } }, { descripcion: { contains: sp.q, mode: "insensitive" } }] } } : {}),
    },
    include: { sede: true, producto: { include: { categoria: true } } },
    orderBy: [{ sede: { nombre: "asc" } }, { producto: { codigo: "asc" } }],
  });
  const lotes = await prisma.stockLote.findMany({ where: { sedeId: { in: sedeIds }, cantidad: { gt: 0 }, loteId: { not: null } }, include: { lote: true } });
  const proximo = new Map<string, Date>();
  for (const l of lotes) {
    const k = `${l.sedeId}:${l.productoId}`;
    if (!proximo.has(k) || l.lote!.vencimiento < proximo.get(k)!) proximo.set(k, l.lote!.vencimiento);
  }
  const conEstado = filas.map((f) => {
    const c = Number(f.cantidad), min = Number(f.minimo), pp = Number(f.puntoPedido);
    const estado = pp > 0 && c < min ? "MIN" : pp > 0 && c <= pp ? "PP" : "OK";
    return { ...f, estado, venc: proximo.get(`${f.sedeId}:${f.productoId}`) };
  }).filter((f) => !sp.estado || (sp.estado === "bajo" ? f.estado !== "OK" : sp.estado === "venc" ? f.venc && rangoVencimiento(f.venc) : true));

  return (
    <>
      <PageHeader title="Stock por base" actions={dep.length > 0 && <Link href="/stock/movimiento" className="btn-primary">+ Registrar movimiento</Link>} />
      <StockTabs activo="/stock" />
      <Filtros limpiar="/stock">
        <div className="lg:col-span-2"><label className="label">Buscar</label><input className="input" name="q" defaultValue={sp.q} placeholder="Código o descripción" /></div>
        <div><label className="label">Sede</label><select className="input" name="sede" defaultValue={sp.sede ?? ""}><option value="">Todas</option>{sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></div>
        <div><label className="label">Mostrar</label><select className="input" name="estado" defaultValue={sp.estado ?? ""}><option value="">Todo</option><option value="bajo">Bajo punto de pedido</option><option value="venc">Con vencimientos ≤ 60 días</option></select></div>
      </Filtros>
      {!conEstado.length ? <Empty>No hay stock registrado con esos filtros.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Producto</th><th>Sede</th><th className="text-right">Stock</th><th className="text-right">Mínimo</th><th className="text-right">Punto de pedido</th><th>Estado</th><th>Próximo vto.</th><th /></tr></thead>
            <tbody>
              {conEstado.map((f) => {
                const r = f.venc ? rangoVencimiento(f.venc) : null;
                return (
                  <tr key={f.id}>
                    <td><span className="text-xs text-slate-500">{f.producto.codigo}</span> {f.producto.descripcion}{f.producto.controlado !== "NO" && <Badge color="ml-1 bg-red-100 text-red-800">Controlado</Badge>}</td>
                    <td>{f.sede.nombre}</td>
                    <td className="text-right font-semibold whitespace-nowrap">{qty(f.cantidad)} <span className="text-xs font-normal text-slate-500">{f.producto.unidadMedida}</span></td>
                    <td className="text-right">{qty(f.minimo)}</td>
                    <td className="text-right">{qty(f.puntoPedido)}</td>
                    <td>{f.estado === "MIN" ? <Badge color="bg-red-100 text-red-800">Bajo mínimo</Badge> : f.estado === "PP" ? <Badge color="bg-amber-100 text-amber-800">Reponer</Badge> : Number(f.puntoPedido) > 0 ? <Badge color="bg-emerald-100 text-emerald-800">OK</Badge> : <span className="text-xs text-slate-400">Sin niveles</span>}</td>
                    <td className="whitespace-nowrap">{f.venc ? <span className={r === "VENCIDO" ? "font-semibold text-red-700" : r === "30" ? "text-red-600" : r === "60" ? "text-amber-700" : ""}>{fecha(f.venc)}</span> : "—"}</td>
                    <td className="whitespace-nowrap">
                      <Link className="link text-xs" href={`/stock/movimientos?sede=${f.sedeId}&producto=${f.productoId}`}>Movimientos</Link>
                      {editaNiveles(f.sedeId) && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-brand-700">Niveles</summary>
                          <ActionForm action={nivelesAction} className="mt-1 grid w-56 grid-cols-3 gap-1">
                            <input type="hidden" name="sedeId" value={f.sedeId} /><input type="hidden" name="productoId" value={f.productoId} />
                            <input name="minimo" type="number" step="any" min="0" defaultValue={Number(f.minimo)} className="input px-1 text-xs" title="Mínimo" placeholder="Mín." />
                            <input name="puntoPedido" type="number" step="any" min="0" defaultValue={Number(f.puntoPedido)} className="input px-1 text-xs" title="Punto de pedido" placeholder="PP" />
                            <input name="objetivo" type="number" step="any" min="0" defaultValue={f.objetivo ? Number(f.objetivo) : ""} className="input px-1 text-xs" title="Stock objetivo" placeholder="Obj." />
                            <div className="col-span-3"><Submit className="btn-secondary w-full py-1 text-xs">Guardar</Submit></div>
                          </ActionForm>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">Mínimo: stock de seguridad. Punto de pedido: al llegar a ese nivel se sugiere reponer. Objetivo: cantidad a la que se repone (si está vacío, 2 × punto de pedido).</p>
    </>
  );
}
