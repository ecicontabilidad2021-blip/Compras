import { requireUsuario } from "@/lib/auth";
import { opcionesSolicitud } from "@/lib/opciones";
import { SolicitudForm } from "@/components/SolicitudForm";
import { PageHeader, Alerta } from "@/components/ui";
import { guardarSolicitudAction } from "@/app/actions/solicitudes";

export default async function NuevaSolicitud({ searchParams }: { searchParams: Promise<{ sede?: string; item?: string | string[] }> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const o = await opcionesSolicitud(u);
  if (!o.sedes.length) return <Alerta tipo="warn">Tu usuario no tiene rol de jefatura ni de gerencia: no puede emitir solicitudes.</Alerta>;
  // Reposición sugerida: ?sede=...&item=productoId:cantidad
  const pedidos = (Array.isArray(sp.item) ? sp.item : sp.item ? [sp.item] : []).map((x) => x.split(":"));
  const items = pedidos.flatMap(([id, cant]) => {
    const p = o.productos.find((x) => x.id === id);
    return p ? [{ productoId: p.id, generico: false, categoriaId: "", descripcion: p.descripcion, detalle: "", cantidad: cant || "1", unidadMedida: p.unidadMedida, precioEstimado: p.precio?.toString() ?? "", moneda: p.moneda }] : [];
  });
  const sedeOk = sp.sede && o.sedes.some((s) => s.id === sp.sede) ? sp.sede : o.sedes.length === 1 ? o.sedes[0].id : "";
  return (
    <>
      <PageHeader title={items.length ? "Solicitud de reposición" : "Nueva solicitud de compra"} />
      {sp.sede && !sedeOk && <div className="mb-3"><Alerta tipo="warn">No tenés rol de jefatura en esa sede: elegí otra o pedile a la jefatura de la base que la cree.</Alerta></div>}
      <SolicitudForm
        action={guardarSolicitudAction} {...o}
        inicial={{
          sedeId: sedeOk, unidadId: "", areaId: "", centroCostoId: "", prioridad: "NORMAL", origen: items.length ? "PROGRAMADA" : "NECESIDAD_ACTUAL",
          justificacion: items.length ? "Reposición de stock: productos en o bajo el punto de pedido." : "", motivoCritico: "", fechaNecesaria: "", items,
        }}
      />
    </>
  );
}
