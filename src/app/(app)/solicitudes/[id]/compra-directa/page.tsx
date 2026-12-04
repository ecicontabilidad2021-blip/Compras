import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader, Alerta } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { CamposCabecera, TablaPrecios } from "@/components/PreciosForm";
import { compraDirectaAction } from "@/app/actions/compras";
import { ACCEPT_PRESUPUESTO, MAX_ADJUNTO_TEXTO } from "@/lib/uploads";

export default async function CompraDirecta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRol("COMPRAS");
  const s = await prisma.solicitud.findUnique({ where: { id }, include: { items: { include: { producto: true } }, unidad: true } });
  if (!s) notFound();
  const categorias = s.items.map((i) => i.producto?.categoriaId).filter(Boolean) as string[];
  const proveedores = await prisma.proveedor.findMany({
    where: { estado: { in: ["APROBADO", "POTENCIAL"] } }, include: { categorias: true }, orderBy: { razonSocial: "asc" },
  });
  const orden = [...proveedores].sort((a, b) => Number(b.categorias.some((c) => categorias.includes(c.id))) - Number(a.categorias.some((c) => categorias.includes(c.id))));
  return (
    <>
      <PageHeader title={`Compra directa crítica · ${s.numero}`} subtitle={<>{s.unidad?.codigo} · {s.motivoCritico}</>} />
      {s.estado !== "COMPRA_CRITICA" ? <Alerta tipo="warn">La solicitud no está en compra crítica.</Alerta> : (
        <ActionForm action={compraDirectaAction} className="card space-y-4">
          <Alerta tipo="error">Se emite la OC sin aprobación previa. La solicitud queda pendiente de ratificación por los aprobadores.</Alerta>
          <input type="hidden" name="solicitudId" value={s.id} />
          <div>
            <label className="label">Proveedor</label>
            <select name="proveedorId" className="input" required defaultValue="">
              <option value="">Elegí…</option>
              {orden.map((p) => <option key={p.id} value={p.id}>{p.razonSocial}{p.estado === "POTENCIAL" ? " (potencial)" : ""}</option>)}
            </select>
          </div>
          <CamposCabecera condicion="" />
          <TablaPrecios renglones={s.items.map((i) => ({
            id: i.id, descripcion: i.descripcion, unidad: i.unidadMedida, cantidad: Number(i.cantidad),
            precio: i.precioEstimado ? Number(i.precioEstimado) : null, iva: 21,
          }))} />
          <div>
            <label className="label">Presupuesto del proveedor (PDF o imagen, opcional · hasta {MAX_ADJUNTO_TEXTO})</label>
            <input type="file" name="archivo" accept={ACCEPT_PRESUPUESTO} className="input" />
          </div>
          <textarea name="observaciones" className="input" rows={2} placeholder="Observaciones para el proveedor" />
          <div className="flex justify-end gap-2">
            <Link href={`/solicitudes/${s.id}`} className="btn-secondary">Volver</Link>
            <Submit className="btn-danger">Emitir OC</Submit>
          </div>
        </ActionForm>
      )}
    </>
  );
}
