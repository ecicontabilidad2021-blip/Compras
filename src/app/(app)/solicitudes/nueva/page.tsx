import { requireUsuario } from "@/lib/auth";
import { opcionesSolicitud } from "@/lib/opciones";
import { SolicitudForm } from "@/components/SolicitudForm";
import { PageHeader, Alerta } from "@/components/ui";
import { guardarSolicitudAction } from "@/app/actions/solicitudes";

export default async function NuevaSolicitud() {
  const u = await requireUsuario();
  const o = await opcionesSolicitud(u);
  if (!o.sedes.length) return <Alerta tipo="warn">Tu usuario no tiene rol de solicitante en ninguna sede.</Alerta>;
  return (
    <>
      <PageHeader title="Nueva solicitud de compra" />
      <SolicitudForm
        action={guardarSolicitudAction} {...o}
        inicial={{ sedeId: o.sedes.length === 1 ? o.sedes[0].id : "", unidadId: "", areaId: "", centroCostoId: "", prioridad: "NORMAL", origen: "NECESIDAD_ACTUAL", justificacion: "", motivoCritico: "", fechaNecesaria: "", items: [] }}
      />
    </>
  );
}
