import { notFound } from "next/navigation";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { opcionesSolicitud } from "@/lib/opciones";
import { SolicitudForm } from "@/components/SolicitudForm";
import { PageHeader, Alerta } from "@/components/ui";
import { guardarSolicitudAction } from "@/app/actions/solicitudes";
import { isoDate } from "@/lib/format";

export default async function EditarSolicitud({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const s = await prisma.solicitud.findUnique({ where: { id }, include: { items: true } });
  if (!s) notFound();
  if (s.solicitanteId !== u.id || !["BORRADOR", "OBSERVADA"].includes(s.estado))
    return <Alerta tipo="warn">Sólo quien creó la solicitud puede editarla, y sólo en borrador u observada.</Alerta>;
  const o = await opcionesSolicitud(u);
  return (
    <>
      <PageHeader title={`Editar ${s.numero}`} />
      <SolicitudForm
        action={guardarSolicitudAction} {...o}
        inicial={{
          id: s.id, sedeId: s.sedeId, unidadId: s.unidadId ?? "", areaId: s.areaId, centroCostoId: s.centroCostoId, prioridad: s.prioridad,
          origen: s.origen, justificacion: s.justificacion, motivoCritico: s.motivoCritico ?? "", fechaNecesaria: isoDate(s.fechaNecesaria),
          items: s.items.map((i) => ({
            productoId: i.productoId, generico: !i.productoId, categoriaId: i.categoriaId ?? "", descripcion: i.descripcion, detalle: i.detalle ?? "", cantidad: i.cantidad.toString(), unidadMedida: i.unidadMedida,
            precioEstimado: i.precioEstimado?.toString() ?? "", moneda: i.moneda,
          })),
        }}
      />
    </>
  );
}
