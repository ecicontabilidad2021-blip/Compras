import Link from "next/link";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CONDICION_IVA } from "@/lib/labels";
import { cuitFmt, fecha, money, qty, isoDate } from "@/lib/format";
import { fechaEstimadaPago, tipoEsperado } from "@/lib/facturacion";
import { PageHeader, Empty, Alerta } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { cargarFacturaAction } from "@/app/actions/facturas";

export default async function NuevaFactura({ searchParams }: { searchParams: Promise<{ oc?: string; q?: string }> }) {
  const sp = await searchParams;
  await requireRol("TESORERIA", "GERENTE_AF");
  if (!sp.oc) {
    const ocs = await prisma.ordenCompra.findMany({
      where: { estado: { in: ["RECIBIDA", "RECIBIDA_PARCIAL", "ENVIADA", "EMITIDA"] }, ...(sp.q ? { OR: [{ numero: { contains: sp.q, mode: "insensitive" } }, { proveedor: { razonSocial: { contains: sp.q, mode: "insensitive" } } }] } : {}) },
      include: { proveedor: true, items: { include: { itemsFactura: { where: { factura: { estadoPago: { not: "ANULADA" } } } } } } },
      orderBy: { emitidaEl: "desc" },
    });
    const conSaldo = ocs.map((o) => ({ o, facturable: o.items.reduce((a, i) => a + Number(i.cantidadRecibida) - i.itemsFactura.reduce((b, x) => b + Number(x.cantidad), 0), 0) }));
    return (
      <>
        <PageHeader title="Cargar factura" subtitle="Elegí la orden de compra que factura el proveedor." />
        <form className="card mb-4 flex gap-2"><input name="q" defaultValue={sp.q} className="input" placeholder="N° de OC o proveedor" /><button className="btn-secondary">Buscar</button></form>
        {!conSaldo.length ? <Empty>No hay órdenes para facturar.</Empty> : (
          <div className="card overflow-x-auto p-0">
            <table className="tbl">
              <thead><tr><th>OC</th><th>Proveedor</th><th>Emitida</th><th className="text-right">Total OC</th><th>Recibido sin facturar</th><th /></tr></thead>
              <tbody>{conSaldo.map(({ o, facturable }) => (
                <tr key={o.id}>
                  <td>{o.numero}</td><td>{o.proveedor.razonSocial}</td><td>{fecha(o.emitidaEl)}</td><td className="text-right">{money(o.total, o.moneda)}</td>
                  <td>{facturable > 0 ? `${qty(facturable)} u.` : <span className="text-slate-400">Nada recibido pendiente</span>}</td>
                  <td><Link className="link" href={`/facturas/nueva?oc=${o.id}`}>Facturar</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </>
    );
  }
  const oc = await prisma.ordenCompra.findUniqueOrThrow({
    where: { id: sp.oc },
    include: { proveedor: true, items: { include: { itemsFactura: { where: { factura: { estadoPago: { not: "ANULADA" } } } } } } },
  });
  const tipos = tipoEsperado(oc.proveedor.condicionIva);
  const fep = fechaEstimadaPago(new Date(), oc.condicionPago);
  return (
    <>
      <PageHeader title={`Factura de ${oc.proveedor.razonSocial}`} subtitle={<>OC <Link className="link" href={`/ordenes/${oc.id}`}>{oc.numero}</Link> · {CONDICION_IVA[oc.proveedor.condicionIva]} · CUIT {cuitFmt(oc.proveedor.cuit)} · condición de pago: {oc.condicionPago ?? "sin indicar"}{fep.regla !== oc.condicionPago && ` (se calcula: ${fep.regla})`}</>} />
      <ActionForm action={cargarFacturaAction} className="space-y-4">
        <input type="hidden" name="ordenId" value={oc.id} />
        <div className="card grid grid-cols-2 gap-3 sm:grid-cols-6">
          <div><label className="label">Tipo</label><select name="tipo" defaultValue={tipos[0]} className="input">{["A", "B", "C"].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label">Punto de venta</label><input name="puntoVenta" className="input" placeholder="00003" required /></div>
          <div><label className="label">Número</label><input name="numero" className="input" placeholder="00012345" required /></div>
          <div><label className="label">Fecha</label><input name="fecha" type="date" defaultValue={isoDate(new Date())} className="input" required /></div>
          <div><label className="label">CUIT emisor</label><input name="cuitEmisor" defaultValue={cuitFmt(oc.proveedor.cuit)} className="input" required /></div>
          <div><label className="label">CAE</label><input name="cae" className="input" /></div>
        </div>
        <div className="card overflow-x-auto">
          <h2 className="h2">Renglones facturados</h2>
          <table className="tbl">
            <thead><tr><th>Ítem de la OC</th><th className="text-right">Pedido</th><th className="text-right">Recibido</th><th className="text-right">Ya facturado</th><th className="w-28">Cant. facturada</th><th className="w-36">Precio unit. s/IVA</th><th className="w-24">IVA %</th></tr></thead>
            <tbody>
              {oc.items.map((i) => {
                const ya = i.itemsFactura.reduce((a, x) => a + Number(x.cantidad), 0);
                const sugerido = Math.max(0, Number(i.cantidadRecibida) - ya);
                return (
                  <tr key={i.id}>
                    <td>{i.descripcion}<input type="hidden" name="itemId" value={i.id} /><div className="text-xs text-slate-500">OC: {money(i.precioUnitario, oc.moneda)}</div></td>
                    <td className="text-right">{qty(i.cantidad)}</td>
                    <td className="text-right">{qty(i.cantidadRecibida)}</td>
                    <td className="text-right">{qty(ya)}</td>
                    <td><input name={`cant_${i.id}`} type="number" step="any" min="0" defaultValue={sugerido} className="input" /></td>
                    <td><input name={`precio_${i.id}`} type="number" step="any" min="0" defaultValue={Number(i.precioUnitario)} className="input" /></td>
                    <td><select name={`iva_${i.id}`} defaultValue={String(Number(i.alicuotaIva))} className="input">{["21", "10.5", "27", "0"].map((v) => <option key={v} value={v}>{v.replace(".", ",")}</option>)}</select></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div><label className="label">Percepciones (IIBB, IVA)</label><input name="percepciones" type="number" step="any" min="0" defaultValue={0} className="input" /></div>
          </div>
        </div>
        <Alerta tipo="info">Al guardar se hace el control de 3 vías: la cantidad facturada se compara con lo recibido y el precio con el de la OC. Si hay diferencias, el pago queda bloqueado hasta que la GAF las apruebe.</Alerta>
        <div className="flex justify-end gap-2"><Link href="/facturas/nueva" className="btn-secondary">Volver</Link><Submit>Guardar factura</Submit></div>
      </ActionForm>
    </>
  );
}
