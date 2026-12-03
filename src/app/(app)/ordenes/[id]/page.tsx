import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUsuario, tieneRol, tieneRolEnSede, sedesVisibles } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ESTADO_OC, ESTADO_PRODUCTO } from "@/lib/labels";
import { cuitFmt, fecha, fechaHora, money, qty } from "@/lib/format";
import { PageHeader, Field, Alerta, Badge } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { Adjuntos, Comentarios, Historial } from "@/components/Documento";
import { enviarOCAction, anularOCAction } from "@/app/actions/compras";
import { validarRecepcionAction } from "@/app/actions/recepcion";

export default async function OrdenDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const oc = await prisma.ordenCompra.findUnique({
    where: { id },
    include: {
      proveedor: true, sedeEntrega: true, solicitud: true, items: true,
      recepciones: { include: { recibio: true, valido: true, items: { include: { ordenItem: true, lote: true } } }, orderBy: { fecha: "asc" } },
    },
  });
  if (!oc) notFound();
  const sedes = sedesVisibles(u);
  if (sedes && !sedes.includes(oc.sedeEntregaId) && oc.solicitud.solicitanteId !== u.id) notFound();
  const esCompras = tieneRol(u, "COMPRAS", "ADMIN");
  const esDeposito = tieneRolEnSede(u, oc.sedeEntregaId, "DEPOSITO") || tieneRol(u, "ADMIN");
  const pendienteValidar = oc.recepciones.find((r) => r.requiereValidacion && !r.validoId);
  const recibible = ["EMITIDA", "ENVIADA", "RECIBIDA_PARCIAL"].includes(oc.estado) && !pendienteValidar;
  const path = `/ordenes/${oc.id}`;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{oc.numero} <Badge color="bg-violet-100 text-violet-800">{ESTADO_OC[oc.estado]}</Badge></span>}
        subtitle={<>Solicitud <Link className="link" href={`/solicitudes/${oc.solicitudId}`}>{oc.solicitud.numero}</Link> · emitida el {fecha(oc.emitidaEl)}{oc.enviadaEl && ` · enviada el ${fechaHora(oc.enviadaEl)}`}</>}
        actions={
          <>
            <a href={`/ordenes/${oc.id}/pdf`} target="_blank" className="btn-secondary">Descargar PDF</a>
            {esCompras && oc.estado !== "ANULADA" && (
              <ActionForm action={enviarOCAction}>
                <input type="hidden" name="ordenId" value={oc.id} />
                <Submit>{oc.enviadaEl ? "Reenviar por email" : "Enviar por email"}</Submit>
              </ActionForm>
            )}
            {esDeposito && recibible && <Link href={`${path}/recibir`} className="btn-success">Registrar recepción</Link>}
          </>
        }
      />
      <div className="space-y-4">
        {oc.estado === "ANULADA" && <Alerta tipo="error">OC anulada. Motivo: {oc.motivoAnulacion}</Alerta>}
        {pendienteValidar && (
          <div className="card border-red-300 bg-red-50">
            <h2 className="h2">Recepción de controlados pendiente de segunda validación</h2>
            <p className="mb-2 text-sm">Registrada por {pendienteValidar.recibio.nombre} el {fechaHora(pendienteValidar.fecha)}. Tiene que confirmarla otro usuario de depósito/farmacia.</p>
            {esDeposito && pendienteValidar.recibioId !== u.id && (
              <ActionForm action={validarRecepcionAction}>
                <input type="hidden" name="recepcionId" value={pendienteValidar.id} />
                <input type="hidden" name="ordenId" value={oc.id} />
                <Submit className="btn-danger" confirmar="Confirmo que controlé cantidades, lotes y vencimientos de los controlados.">Validar recepción</Submit>
              </ActionForm>
            )}
          </div>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="card">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Field label="Proveedor"><Link className="link" href={`/proveedores/${oc.proveedorId}`}>{oc.proveedor.razonSocial}</Link></Field>
                <Field label="CUIT">{cuitFmt(oc.proveedor.cuit)}</Field>
                <Field label="Email">{oc.proveedor.emailOC}</Field>
                <Field label="Entrega en">{oc.sedeEntrega.nombre}</Field>
                <Field label="Plazo">{oc.plazoEntregaDias != null ? `${oc.plazoEntregaDias} días` : ""}</Field>
                <Field label="Condición de pago">{oc.condicionPago}</Field>
              </dl>
              {oc.observaciones && <div className="mt-4"><Field label="Observaciones">{oc.observaciones}</Field></div>}
            </div>
            <div className="card overflow-x-auto">
              <h2 className="h2">Ítems</h2>
              <table className="tbl">
                <thead><tr><th>Descripción</th><th className="text-right">Cantidad</th><th className="text-right">Recibido</th><th className="text-right">P. unit.</th><th className="text-right">IVA</th><th className="text-right">Subtotal</th></tr></thead>
                <tbody>
                  {oc.items.map((i) => {
                    const completo = Number(i.cantidadRecibida) >= Number(i.cantidad);
                    return (
                      <tr key={i.id}>
                        <td>{i.descripcion}{i.detalle && <div className="whitespace-pre-wrap text-xs text-slate-500">{i.detalle}</div>}</td>
                        <td className="text-right whitespace-nowrap">{qty(i.cantidad)} {i.unidadMedida}</td>
                        <td className={`text-right ${completo ? "text-emerald-700" : Number(i.cantidadRecibida) > 0 ? "text-amber-700" : ""}`}>{qty(i.cantidadRecibida)}</td>
                        <td className="text-right whitespace-nowrap">{money(i.precioUnitario, oc.moneda)}</td>
                        <td className="text-right">{qty(i.alicuotaIva)} %</td>
                        <td className="text-right whitespace-nowrap">{money(Number(i.cantidad) * Number(i.precioUnitario), oc.moneda)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr><td colSpan={5} className="text-right">Subtotal</td><td className="text-right">{money(oc.subtotal, oc.moneda)}</td></tr>
                  <tr><td colSpan={5} className="text-right">IVA</td><td className="text-right">{money(oc.iva, oc.moneda)}</td></tr>
                  <tr className="font-bold"><td colSpan={5} className="text-right">Total</td><td className="text-right">{money(oc.total, oc.moneda)}</td></tr>
                </tfoot>
              </table>
            </div>
            <div className="card overflow-x-auto">
              <h2 className="h2">Recepciones</h2>
              {!oc.recepciones.length ? <p className="text-sm text-slate-500">Todavía no se recibió mercadería.</p> : oc.recepciones.map((r) => (
                <div key={r.id} className="mb-4 rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                    <b>{fechaHora(r.fecha)}</b>
                    <span>Remito {r.numeroRemito ?? "—"}</span>
                    <span className="text-slate-500">Recibió {r.recibio.nombre}</span>
                    {r.requiereValidacion && (r.valido
                      ? <Badge color="bg-emerald-100 text-emerald-800">Validó {r.valido.nombre}</Badge>
                      : <Badge color="bg-red-100 text-red-800">Falta segunda validación</Badge>)}
                  </div>
                  <table className="tbl">
                    <thead><tr><th>Ítem</th><th className="text-right">Recibido</th><th className="text-right">Rechazado</th><th>Lote / vto.</th><th>Estado</th></tr></thead>
                    <tbody>
                      {r.items.map((i) => (
                        <tr key={i.id}>
                          <td>{i.ordenItem.descripcion}</td>
                          <td className="text-right">{qty(i.cantidadRecibida)}</td>
                          <td className="text-right">{Number(i.cantidadRechazada) > 0 ? <span className="text-red-700">{qty(i.cantidadRechazada)}</span> : "—"}</td>
                          <td>{i.lote ? `${i.lote.numero} · ${fecha(i.lote.vencimiento)}` : i.loteNumero ? `${i.loteNumero}${i.loteVencimiento ? ` · ${fecha(i.loteVencimiento)}` : ""}` : "—"}</td>
                          <td>{ESTADO_PRODUCTO[i.estadoProducto]}{i.motivoRechazo && <div className="text-xs text-slate-500">{i.motivoRechazo}</div>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {r.observaciones && <p className="mt-2 text-sm text-slate-600">{r.observaciones}</p>}
                </div>
              ))}
            </div>
            <Comentarios entidad="OrdenCompra" entidadId={oc.id} path={path} />
          </div>
          <div className="space-y-4">
            <Adjuntos entidad="OrdenCompra" entidadId={oc.id} path={path} />
            <Historial entidad="OrdenCompra" entidadId={oc.id} />
            {esCompras && oc.estado !== "ANULADA" && !oc.recepciones.length && (
              <details className="card">
                <summary className="cursor-pointer text-sm font-semibold text-red-700">Anular OC</summary>
                <ActionForm action={anularOCAction} className="mt-2 space-y-2">
                  <input type="hidden" name="ordenId" value={oc.id} />
                  <input name="motivo" className="input" placeholder="Motivo" required />
                  <Submit className="btn-danger" confirmar="¿Anular la orden de compra? La solicitud vuelve a cotización.">Anular</Submit>
                </ActionForm>
              </details>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
