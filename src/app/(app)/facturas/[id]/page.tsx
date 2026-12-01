import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRol, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { COLOR_CONTROL, COLOR_PAGO, ESTADO_CONTROL, ESTADO_PAGO, TIPO_DIFERENCIA } from "@/lib/labels";
import { cuitFmt, fecha, fechaHora, money, qty, isoDate } from "@/lib/format";
import { PageHeader, Badge, Field, Alerta } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { Adjuntos, Comentarios, Historial } from "@/components/Documento";
import { aprobarDiferenciasAction, programarPagoAction, registrarPagoAction, anularFacturaAction } from "@/app/actions/facturas";

export default async function FacturaDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireRol("TESORERIA", "GERENTE_AF", "COMPRAS");
  const f = await prisma.factura.findUnique({
    where: { id },
    include: { proveedor: true, orden: true, cargo: true, aprobo: true, items: { include: { ordenItem: true } }, diferencias: true, pagos: { include: { usuario: true }, orderBy: { fecha: "asc" } } },
  });
  if (!f) notFound();
  const path = `/facturas/${f.id}`;
  const teso = tieneRol(u, "TESORERIA", "GERENTE_AF", "ADMIN");
  const gaf = tieneRol(u, "GERENTE_AF", "ADMIN");
  const pagado = f.pagos.reduce((a, p) => a + Number(p.importe), 0);
  const saldo = Math.round((Number(f.total) - pagado) * 100) / 100;
  const abierta = f.estadoPago === "PENDIENTE" || f.estadoPago === "PROGRAMADA";
  const bloqueada = f.estadoControl === "CON_DIFERENCIAS";
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">Factura {f.tipo} {f.puntoVenta}-{f.numero} <Badge color={COLOR_CONTROL[f.estadoControl]}>{ESTADO_CONTROL[f.estadoControl]}</Badge> <Badge color={COLOR_PAGO[f.estadoPago]}>{ESTADO_PAGO[f.estadoPago]}</Badge></span>}
        subtitle={<>{f.proveedor.razonSocial} · OC <Link className="link" href={`/ordenes/${f.ordenId}`}>{f.orden.numero}</Link> · cargada por {f.cargo.nombre} el {fechaHora(f.createdAt)}</>}
        actions={<a href={`/facturas/${f.id}/legajo`} target="_blank" className="btn-secondary" title="Solicitud, aprobaciones, OC, recepciones, factura, control de 3 vías y pagos en un PDF">Legajo de pago (PDF)</a>}
      />
      <div className="space-y-4">
        {f.estadoPago === "ANULADA" && <Alerta tipo="error">Anulada: {f.motivoAnulacion}</Alerta>}
        {f.diferencias.length > 0 && (
          <div className={`card overflow-x-auto ${bloqueada ? "border-red-300 bg-red-50" : "border-orange-200"}`}>
            <h2 className="h2">Control de 3 vías: {f.diferencias.length} diferencia(s)</h2>
            <table className="tbl mb-3">
              <thead><tr><th>Tipo</th><th>Detalle</th><th>Esperado (OC / recepción)</th><th>Facturado</th><th className="text-right">Impacto</th></tr></thead>
              <tbody>{f.diferencias.map((d) => (
                <tr key={d.id}><td><Badge color="bg-red-100 text-red-800">{TIPO_DIFERENCIA[d.tipo]}</Badge></td><td>{d.detalle}</td><td className="text-xs">{d.esperado}</td><td className="text-xs">{d.facturado}</td><td className="text-right">{Number(d.importe) ? money(d.importe, f.moneda) : "—"}</td></tr>
              ))}</tbody>
            </table>
            {f.estadoControl === "DIFERENCIAS_APROBADAS" && <p className="text-sm">Aprobadas por <b>{f.aprobo?.nombre}</b>: “{f.motivoAprobacion}”</p>}
            {bloqueada && gaf && f.estadoPago !== "ANULADA" && (
              <ActionForm action={aprobarDiferenciasAction} className="flex flex-col gap-2 sm:flex-row">
                <input type="hidden" name="facturaId" value={f.id} />
                <input name="motivo" className="input" placeholder="Motivo para aceptar (ej. aumento informado por el proveedor)" required />
                <Submit className="btn-warning">Aprobar diferencias</Submit>
              </ActionForm>
            )}
            {bloqueada && !gaf && <p className="text-sm text-red-800">El pago queda bloqueado hasta que la gerencia de administración y finanzas apruebe las diferencias, o se anule la factura y el proveedor emita una nota de crédito.</p>}
          </div>
        )}
        {f.estadoControl === "OK" && <Alerta tipo="ok">Control de 3 vías sin diferencias: las cantidades coinciden con lo recibido y los precios con la OC.</Alerta>}

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="card">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Field label="Fecha">{fecha(f.fecha)}</Field>
                <Field label="CUIT emisor">{cuitFmt(f.cuitEmisor)}</Field>
                <Field label="CAE">{f.cae}</Field>
                <Field label="Condición de pago">{f.orden.condicionPago}</Field>
                <Field label="Neto">{money(f.neto, f.moneda)}</Field>
                <Field label="IVA">{money(f.iva, f.moneda)}</Field>
                <Field label="Percepciones">{money(f.percepciones, f.moneda)}</Field>
                <Field label="Total">{<b>{money(f.total, f.moneda)}</b>}</Field>
                <Field label="Pago estimado">{fecha(f.fechaEstimadaPago)}</Field>
                <Field label="Pago programado">{fecha(f.fechaProgramada)}</Field>
                <Field label="Pagado">{money(pagado, f.moneda)}</Field>
                <Field label="Saldo">{<b>{money(saldo, f.moneda)}</b>}</Field>
              </dl>
            </div>
            <div className="card overflow-x-auto">
              <h2 className="h2">Renglones</h2>
              <table className="tbl">
                <thead><tr><th>Ítem</th><th className="text-right">Facturado</th><th className="text-right">Recibido</th><th className="text-right">P. factura</th><th className="text-right">P. OC</th><th className="text-right">IVA</th></tr></thead>
                <tbody>{f.items.map((i) => (
                  <tr key={i.id}>
                    <td>{i.ordenItem.descripcion}</td><td className="text-right">{qty(i.cantidad)}</td><td className="text-right">{qty(i.ordenItem.cantidadRecibida)}</td>
                    <td className={`text-right ${Number(i.precioUnitario) !== Number(i.ordenItem.precioUnitario) ? "font-semibold text-red-700" : ""}`}>{money(i.precioUnitario, f.moneda)}</td>
                    <td className="text-right">{money(i.ordenItem.precioUnitario, f.moneda)}</td><td className="text-right">{qty(i.alicuotaIva)} %</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="card overflow-x-auto">
              <h2 className="h2">Pagos</h2>
              {!f.pagos.length ? <p className="mb-3 text-sm text-slate-500">Sin pagos.</p> : (
                <table className="tbl mb-3"><thead><tr><th>Fecha</th><th>Medio</th><th>Referencia</th><th className="text-right">Importe</th><th>Registró</th></tr></thead>
                  <tbody>{f.pagos.map((p) => <tr key={p.id}><td>{fecha(p.fecha)}</td><td>{p.medio}</td><td>{p.referencia}</td><td className="text-right">{money(p.importe, f.moneda)}</td><td>{p.usuario.nombre}</td></tr>)}</tbody>
                </table>
              )}
              {teso && abierta && !bloqueada && (
                <div className="grid gap-4 md:grid-cols-2">
                  <ActionForm action={programarPagoAction} className="space-y-2 rounded-lg border border-slate-200 p-3">
                    <h3 className="text-sm font-semibold">Programar pago</h3>
                    <input type="hidden" name="facturaId" value={f.id} />
                    <input name="fecha" type="date" defaultValue={isoDate(f.fechaProgramada ?? f.fechaEstimadaPago)} className="input" />
                    <Submit className="btn-secondary">Programar</Submit>
                  </ActionForm>
                  <ActionForm action={registrarPagoAction} className="space-y-2 rounded-lg border border-slate-200 p-3">
                    <h3 className="text-sm font-semibold">Registrar pago</h3>
                    <input type="hidden" name="facturaId" value={f.id} />
                    <div className="grid grid-cols-2 gap-2">
                      <input name="fecha" type="date" defaultValue={isoDate(new Date())} className="input" />
                      <input name="importe" type="number" step="any" min="0" defaultValue={saldo} className="input" />
                      <select name="medio" className="input"><option>Transferencia</option><option>E-cheq</option><option>Cheque</option><option>Efectivo</option></select>
                      <input name="referencia" className="input" placeholder="N° de operación" />
                    </div>
                    <Submit className="btn-success">Registrar pago</Submit>
                  </ActionForm>
                </div>
              )}
            </div>
            <Comentarios entidad="Factura" entidadId={f.id} path={path} />
          </div>
          <div className="space-y-4">
            <Adjuntos entidad="Factura" entidadId={f.id} path={path} puedeSubir={teso} />
            <Historial entidad="Factura" entidadId={f.id} />
            {teso && abierta && !f.pagos.length && (
              <details className="card">
                <summary className="cursor-pointer text-sm font-semibold text-red-700">Anular factura</summary>
                <ActionForm action={anularFacturaAction} className="mt-2 space-y-2">
                  <input type="hidden" name="facturaId" value={f.id} />
                  <input name="motivo" className="input" placeholder="Motivo (ej. el proveedor emitió nota de crédito)" required />
                  <Submit className="btn-danger" confirmar="¿Anular la factura?">Anular</Submit>
                </ActionForm>
              </details>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
