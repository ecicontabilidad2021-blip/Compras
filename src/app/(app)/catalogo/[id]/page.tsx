import Link from "next/link";
import { OpcionesCategoria } from "@/components/OpcionesCategoria";
import { notFound } from "next/navigation";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fecha, money, qty } from "@/lib/format";
import { CONTROLADO } from "@/lib/labels";
import { PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { productoAction } from "@/app/actions/admin";

export default async function Producto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ desdeItem?: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const nuevo = id === "nuevo";
  const p = nuevo ? null : await prisma.producto.findUnique({ where: { id } });
  if (!nuevo && !p) notFound();
  // Alta desde un ítem genérico de una solicitud: se precargan sus datos y al guardar queda vinculado.
  const desdeItemId = nuevo ? (await searchParams)?.desdeItem : undefined;
  const desde = desdeItemId ? await prisma.solicitudItem.findFirst({ where: { id: desdeItemId, productoId: null }, include: { solicitud: true } }) : null;
  const categorias = await prisma.categoria.findMany({ orderBy: { nombre: "asc" } });
  const historico = p
    ? await prisma.ordenCompraItem.findMany({ where: { productoId: p.id, orden: { estado: { not: "ANULADA" } } }, include: { orden: { include: { proveedor: true } } }, orderBy: { orden: { emitidaEl: "desc" } }, take: 50 })
    : [];
  const editable = tieneRol(u, "COMPRAS", "ADMIN");
  return (
    <>
      <PageHeader
        title={nuevo ? "Nuevo producto" : `${p!.codigo} · ${p!.descripcion}`}
        subtitle={desde ? <>Se crea a partir del ítem genérico de la solicitud {desde.solicitud.numero} y queda vinculado.</> : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <ActionForm action={productoAction} className="card space-y-3">
          {p && <input type="hidden" name="id" value={p.id} />}
          {desde && <><input type="hidden" name="desdeItem" value={desde.id} /><input type="hidden" name="volverA" value={`/solicitudes/${desde.solicitudId}`} /></>}
          <fieldset disabled={!editable} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Código interno</label><input name="codigo" defaultValue={p?.codigo} className="input" required /></div>
              <div><label className="label">Unidad de medida</label><input name="unidadMedida" defaultValue={p?.unidadMedida ?? desde?.unidadMedida ?? "unidad"} className="input" /></div>
            </div>
            <div><label className="label">Descripción</label><input name="descripcion" defaultValue={p?.descripcion ?? desde?.descripcion} className="input" required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Categoría</label><select name="categoriaId" defaultValue={p?.categoriaId ?? desde?.categoriaId ?? undefined} className="input" required><OpcionesCategoria categorias={categorias} /></select></div>
              <div><label className="label">Controlado</label><select name="controlado" defaultValue={p?.controlado ?? "NO"} className="input">{Object.entries(CONTROLADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            </div>
            {nuevo && <div><label className="label">Precio de referencia (ARS, sin IVA)</label><input name="ultimoPrecio" type="number" step="any" className="input" defaultValue={desde?.moneda === "ARS" && desde.precioEstimado ? Number(desde.precioEstimado) : undefined} /></div>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activo" defaultChecked={p?.activo ?? true} /> Activo</label>
            {editable && <Submit>Guardar</Submit>}
          </fieldset>
        </ActionForm>
        {p && (
          <div className="card overflow-x-auto">
            <h2 className="h2">Histórico de precios</h2>
            {!historico.length ? <p className="text-sm text-slate-500">Sin compras registradas.</p> : (
              <table className="tbl"><thead><tr><th>Fecha</th><th>OC</th><th>Proveedor</th><th className="text-right">Cant.</th><th className="text-right">P. unit.</th></tr></thead>
                <tbody>{historico.map((h) => <tr key={h.id}><td>{fecha(h.orden.emitidaEl)}</td><td><Link className="link" href={`/ordenes/${h.ordenId}`}>{h.orden.numero}</Link></td><td>{h.orden.proveedor.razonSocial}</td><td className="text-right">{qty(h.cantidad)}</td><td className="text-right">{money(h.precioUnitario, h.orden.moneda)}</td></tr>)}</tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </>
  );
}
