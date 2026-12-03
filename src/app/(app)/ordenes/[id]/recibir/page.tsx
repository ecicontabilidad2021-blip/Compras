import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUsuario, tieneRol, tieneRolEnSede } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ESTADO_PRODUCTO } from "@/lib/labels";
import { qty } from "@/lib/format";
import { PageHeader, Alerta, Badge } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { recibirAction } from "@/app/actions/recepcion";

export default async function Recibir({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const oc = await prisma.ordenCompra.findUnique({
    where: { id },
    include: { proveedor: true, sedeEntrega: true, items: { include: { producto: { include: { categoria: true } }, solicitudItem: { include: { categoria: true } } } } },
  });
  if (!oc) notFound();
  if (!tieneRolEnSede(u, oc.sedeEntregaId, "DEPOSITO") && !tieneRol(u, "ADMIN")) return <Alerta tipo="warn">Sólo depósito/farmacia de {oc.sedeEntrega.nombre} puede recibir esta OC.</Alerta>;
  const pendientes = oc.items.filter((i) => Number(i.cantidad) > Number(i.cantidadRecibida));
  const hayControlados = pendientes.some((i) => i.producto && i.producto.controlado !== "NO");
  return (
    <>
      <PageHeader title={`Recepción · ${oc.numero}`} subtitle={`${oc.proveedor.razonSocial} · entrega en ${oc.sedeEntrega.nombre}`} />
      <ActionForm action={recibirAction} className="space-y-4">
        <input type="hidden" name="ordenId" value={oc.id} />
        {hayControlados && <Alerta tipo="error">Hay medicamentos controlados: la recepción queda pendiente hasta que otro usuario de depósito/farmacia la valide.</Alerta>}
        <div className="card grid gap-3 sm:grid-cols-3">
          <div><label className="label">N° de remito</label><input name="numeroRemito" className="input" placeholder="0001-00001234" /></div>
          <div className="sm:col-span-2"><label className="label">Observaciones</label><input name="observaciones" className="input" /></div>
        </div>
        {pendientes.map((i) => {
          const pend = Number(i.cantidad) - Number(i.cantidadRecibida);
          const cat = i.producto?.categoria ?? i.solicitudItem?.categoria;
          const exige = cat?.exigeLote;
          const servicio = cat?.esServicio && !exige;
          return (
            <div key={i.id} className="card">
              <input type="hidden" name="itemId" value={i.id} />
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="font-semibold">{i.descripcion}</span>
                {i.detalle && <span className="w-full whitespace-pre-wrap text-xs text-slate-600">{i.detalle}</span>}
                <span className="text-sm text-slate-500">pendiente {qty(pend)} {i.unidadMedida}</span>
                {!i.productoId && <Badge color="bg-amber-100 text-amber-800">Genérico{servicio ? " · servicio" : ""}</Badge>}
                {exige && <Badge color="bg-sky-100 text-sky-800">Lote y vencimiento obligatorios</Badge>}
                {i.producto && i.producto.controlado !== "NO" && <Badge color="bg-red-100 text-red-800">Controlado</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                <div><label className="label">Recibido</label><input name={`rec_${i.id}`} type="number" step="any" min="0" max={pend} defaultValue={pend} className="input" /></div>
                <div><label className="label">Rechazado</label><input name={`rech_${i.id}`} type="number" step="any" min="0" defaultValue={0} className="input" /></div>
                {servicio ? (
                  <div className="col-span-2 self-end pb-2 text-xs text-slate-500">Servicio: registrá lo prestado como &quot;recibido&quot;.</div>
                ) : (
                  <>
                    <div><label className="label">Lote</label><input name={`lote_${i.id}`} className="input" /></div>
                    <div><label className="label">Vencimiento</label><input name={`venc_${i.id}`} type="date" className="input" /></div>
                  </>
                )}
                <div><label className="label">Estado</label>
                  <select name={`estado_${i.id}`} className="input">{Object.entries(ESTADO_PRODUCTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </div>
                <div><label className="label">Motivo / diferencia</label><input name={`motivo_${i.id}`} className="input" /></div>
              </div>
            </div>
          );
        })}
        <div className="flex justify-end gap-2">
          <Link href={`/ordenes/${oc.id}`} className="btn-secondary">Volver</Link>
          <Submit className="btn-success">Registrar recepción</Submit>
        </div>
      </ActionForm>
    </>
  );
}
