import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader, Alerta } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { CamposCabecera, TablaPrecios } from "@/components/PreciosForm";
import { cargarCotizacionAction } from "@/app/actions/compras";
import { cuitFmt } from "@/lib/format";

export default async function CargarCotizacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRol("COMPRAS");
  const c = await prisma.cotizacion.findUnique({
    where: { id },
    include: { proveedor: true, solicitud: true, items: { include: { solicitudItem: true } } },
  });
  if (!c) notFound();
  return (
    <>
      <PageHeader title={`Cotización de ${c.proveedor.razonSocial}`} subtitle={<>Solicitud <Link className="link" href={`/solicitudes/${c.solicitudId}`}>{c.solicitud.numero}</Link> · CUIT {cuitFmt(c.proveedor.cuit)}</>} />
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
