import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader, Alerta } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { CamposCabecera, TablaPrecios } from "@/components/PreciosForm";
import { cargarCotizacionAction } from "@/app/actions/compras";
import { cuitFmt } from "@/lib/format";
import { ArchivosPresupuesto } from "@/components/Presupuestos";
import { presupuestosPorCotizacion } from "@/lib/presupuestos";

export default async function CargarCotizacion({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nuevo?: string }> }) {
  const { id } = await params;
  const { nuevo } = await searchParams;
  await requireRol("COMPRAS");
  const c = await prisma.cotizacion.findUnique({
    where: { id },
    include: { proveedor: true, solicitud: true, items: { include: { solicitudItem: true } } },
  });
  if (!c) notFound();
  const archivos = (await presupuestosPorCotizacion([c.id])).get(c.id) ?? [];
  const path = `/cotizaciones/${c.id}`;
  const editable = ["APROBADA", "COMPRA_CRITICA", "EN_COTIZACION", "ADJUDICADA"].includes(c.solicitud.estado) && c.estado !== "DESCARTADA";
  return (
    <>
      <PageHeader title={`Cotización de ${c.proveedor.razonSocial}`} subtitle={<>Solicitud <Link className="link" href={`/solicitudes/${c.solicitudId}`}>{c.solicitud.numero}</Link> · CUIT {cuitFmt(c.proveedor.cuit)}</>} />
      {nuevo && <div className="mb-4"><Alerta tipo="ok">Presupuesto cargado. Ahora pasá los precios del presupuesto para que entre en el cuadro comparativo.</Alerta></div>}
      <div className="card mb-4">
        <h2 className="h2">Presupuesto del proveedor (PDF o imagen)</h2>
        <ArchivosPresupuesto cotizacionId={c.id} adjuntos={archivos} path={path} puedeEditar={editable} />
      </div>
      {c.solicitud.estado !== "EN_COTIZACION" ? <Alerta tipo="warn">La solicitud ya no está en cotización.</Alerta> : (
        <ActionForm action={cargarCotizacionAction} className="card space-y-4">
          <input type="hidden" name="cotizacionId" value={c.id} />
          <input type="hidden" name="solicitudId" value={c.solicitudId} />
          <CamposCabecera moneda={c.moneda} plazo={c.plazoEntregaDias} condicion={c.condicionPago} validez={c.validezDias} numero={c.numeroProveedor} />
          <TablaPrecios renglones={c.items.map((i) => ({
            id: i.id, descripcion: i.solicitudItem.descripcion, detalle: i.solicitudItem.detalle, unidad: i.solicitudItem.unidadMedida, cantidad: Number(i.cantidad),
            precio: Number(i.precioUnitario) || null, iva: Number(i.alicuotaIva),
          }))} />
          <div className="flex justify-end gap-2">
            <Link href={`/solicitudes/${c.solicitudId}`} className="btn-secondary">Volver</Link>
            <Submit>Guardar cotización</Submit>
          </div>
        </ActionForm>
      )}
    </>
  );
}
