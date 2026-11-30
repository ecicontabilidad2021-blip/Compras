// Facturas de proveedores, control de 3 vías (OC – recepción – factura) y pagos.
import type { Prisma, TipoDiferencia, TipoFactura } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { notificar, usuariosConRol } from "./notificaciones";
import { ErrorNegocio } from "./solicitudes";
import { tieneRol, type UsuarioSesion } from "./permisos";
import { cuitFmt, money, qty } from "./format";
import { getParametroNum } from "./parametros";

type Tx = Prisma.TransactionClient;
const r2 = (n: number) => Math.round(n * 100) / 100;

export function exigeTesoreria(u: UsuarioSesion) {
  if (!tieneRol(u, "TESORERIA", "GERENTE_AF", "ADMIN")) throw new ErrorNegocio("Sólo administración/tesorería.");
}

/**
 * Fecha estimada de pago según la condición de pago: "N días" suma N días a la fecha de la factura,
 * "contado" paga en la fecha, "quincenal" a 15 días; si no se reconoce, 30 días.
 */
export function fechaEstimadaPago(fechaFactura: Date, condicion: string | null | undefined): { fecha: Date; regla: string } {
  const c = (condicion ?? "").toLowerCase();
  const sumar = (d: number) => new Date(fechaFactura.getTime() + d * 86_400_000);
  if (/contado|anticipad/.test(c) && !/saldo/.test(c)) return { fecha: fechaFactura, regla: "Contado" };
  const m = c.match(/(\d+)\s*d[ií]as/);
  if (m) return { fecha: sumar(Number(m[1])), regla: `${m[1]} días fecha factura` };
  if (/quincen/.test(c)) return { fecha: sumar(15), regla: "Quincenal (15 días)" };
  return { fecha: sumar(30), regla: "Sin condición reconocida: 30 días" };
}

/** Tipo de comprobante esperado según la condición de IVA del emisor (la empresa es responsable inscripta). */
export function tipoEsperado(condicionIva: string): TipoFactura[] {
  if (condicionIva === "RESPONSABLE_INSCRIPTO") return ["A"];
  if (condicionIva === "MONOTRIBUTO") return ["C"];
  return ["B", "C"];
}

export type FacturaInput = {
  ordenId: string;
  tipo: TipoFactura;
  puntoVenta: string;
  numero: string;
  fecha: Date;
  cuitEmisor: string;
  cae: string | null;
  percepciones: number;
  items: { ordenItemId: string; cantidad: number; precioUnitario: number; alicuotaIva: number }[];
};

type Dif = { ordenItemId: string | null; tipo: TipoDiferencia; esperado: string; facturado: string; importe: number; detalle: string };

/** Calcula las diferencias del control de 3 vías sin grabar nada (también se usa para la vista previa). */
export async function controlTresVias(tx: Tx | typeof prisma, d: FacturaInput, excluirFacturaId?: string): Promise<Dif[]> {
  const oc = await tx.ordenCompra.findUniqueOrThrow({
    where: { id: d.ordenId },
    include: { proveedor: true, items: { include: { itemsFactura: { where: { factura: { estadoPago: { not: "ANULADA" }, ...(excluirFacturaId ? { id: { not: excluirFacturaId } } : {}) } } } } } },
  });
  const tolPrecio = await getParametroNum("TOLERANCIA_PRECIO_FACTURA");
  const difs: Dif[] = [];
  if (d.cuitEmisor.replace(/\D/g, "") !== oc.proveedor.cuit)
    difs.push({ ordenItemId: null, tipo: "CUIT", esperado: cuitFmt(oc.proveedor.cuit), facturado: cuitFmt(d.cuitEmisor), importe: 0, detalle: "El CUIT de la factura no coincide con el del proveedor de la OC." });
  const tipos = tipoEsperado(oc.proveedor.condicionIva);
  if (!tipos.includes(d.tipo))
    difs.push({ ordenItemId: null, tipo: "TIPO_COMPROBANTE", esperado: tipos.join(" o "), facturado: d.tipo, importe: 0, detalle: "El tipo de comprobante no corresponde a la condición de IVA del proveedor." });

  for (const f of d.items) {
    const oi = oc.items.find((x) => x.id === f.ordenItemId);
    if (!oi) throw new ErrorNegocio("Renglón inexistente en la OC.");
    const yaFacturado = oi.itemsFactura.reduce((a, x) => a + Number(x.cantidad), 0);
    const recibido = Number(oi.cantidadRecibida);
    const facturable = recibido - yaFacturado;
    const pOC = Number(oi.precioUnitario);
    if (f.cantidad > facturable + 1e-9) {
      const exceso = f.cantidad - Math.max(facturable, 0);
      difs.push({
        ordenItemId: oi.id, tipo: recibido <= 0 ? "NO_RECIBIDO" : "CANTIDAD", esperado: `${qty(Math.max(facturable, 0))} (recibido ${qty(recibido)}, ya facturado ${qty(yaFacturado)})`,
        facturado: qty(f.cantidad), importe: r2(exceso * f.precioUnitario), detalle: `${oi.descripcion}: se factura más de lo recibido.`,
      });
    }
    const desvio = pOC > 0 ? ((f.precioUnitario - pOC) / pOC) * 100 : 0;
    if (Math.abs(desvio) > tolPrecio + 1e-9) {
      difs.push({
        ordenItemId: oi.id, tipo: "PRECIO", esperado: money(pOC, oc.moneda), facturado: money(f.precioUnitario, oc.moneda),
        importe: r2((f.precioUnitario - pOC) * f.cantidad), detalle: `${oi.descripcion}: precio ${desvio > 0 ? "mayor" : "menor"} al de la OC (${desvio.toFixed(1)} %).`,
      });
    }
  }
  return difs;
}

export async function cargarFactura(u: UsuarioSesion, d: FacturaInput) {
  exigeTesoreria(u);
  if (!/^\d{1,5}$/.test(d.puntoVenta) || !/^\d{1,8}$/.test(d.numero)) throw new ErrorNegocio("Punto de venta (hasta 5 dígitos) y número (hasta 8) son obligatorios.");
  const items = d.items.filter((i) => i.cantidad > 0);
  if (!items.length) throw new ErrorNegocio("Cargá al menos un renglón facturado.");
  if (items.some((i) => i.precioUnitario < 0)) throw new ErrorNegocio("Los precios no pueden ser negativos.");
  if (d.fecha.getTime() > Date.now() + 86_400_000) throw new ErrorNegocio("La fecha de la factura no puede ser futura.");
  return prisma.$transaction(async (tx) => {
    const oc = await tx.ordenCompra.findUniqueOrThrow({ where: { id: d.ordenId }, include: { proveedor: true, solicitud: true } });
    if (oc.estado === "ANULADA") throw new ErrorNegocio("La OC está anulada.");
    const input = { ...d, items, puntoVenta: d.puntoVenta.padStart(5, "0"), numero: d.numero.padStart(8, "0") };
    const dup = await tx.factura.findFirst({ where: { proveedorId: oc.proveedorId, tipo: d.tipo, puntoVenta: input.puntoVenta, numero: input.numero } });
    if (dup) throw new ErrorNegocio(`La factura ${d.tipo} ${input.puntoVenta}-${input.numero} de este proveedor ya está cargada.`);
    const difs = await controlTresVias(tx, input);
    let neto = 0, iva = 0;
    for (const i of items) { neto += i.cantidad * i.precioUnitario; iva += i.cantidad * i.precioUnitario * i.alicuotaIva / 100; }
    const total = r2(neto + iva + d.percepciones);
    const { fecha: fep } = fechaEstimadaPago(d.fecha, oc.condicionPago);
    const f = await tx.factura.create({
      data: {
        proveedorId: oc.proveedorId, ordenId: oc.id, tipo: d.tipo, puntoVenta: input.puntoVenta, numero: input.numero, fecha: d.fecha,
        cuitEmisor: d.cuitEmisor.replace(/\D/g, ""), cae: d.cae, moneda: oc.moneda, tipoCambio: oc.tipoCambio, neto: r2(neto), iva: r2(iva),
        percepciones: d.percepciones, total, estadoControl: difs.length ? "CON_DIFERENCIAS" : "OK", fechaEstimadaPago: fep, cargoId: u.id,
        items: { create: items },
        diferencias: { create: difs.map((x) => ({ ...x, importe: x.importe })) },
      },
    });
    await auditar(tx, {
      entidad: "Factura", entidadId: f.id, usuarioId: u.id, accion: `Cargó la factura ${d.tipo} ${input.puntoVenta}-${input.numero}`,
      estadoNuevo: difs.length ? "CON_DIFERENCIAS" : "OK", detalle: { total, diferencias: difs.length },
    });
    await auditar(tx, { entidad: "OrdenCompra", entidadId: oc.id, usuarioId: u.id, accion: `Factura ${d.tipo} ${input.puntoVenta}-${input.numero} cargada${difs.length ? ` con ${difs.length} diferencia(s)` : ""}` });
    if (difs.length) {
      const ids = await usuariosConRol(tx, ["GERENTE_AF", "COMPRAS"]);
      await notificar(tx, ids, `Factura con diferencias: OC ${oc.numero}`, `${oc.proveedor.razonSocial}: ${difs.map((x) => x.detalle).join(" ")}`, `/facturas/${f.id}`);
    }
    return f.id;
  });
}

export async function aprobarDiferencias(u: UsuarioSesion, facturaId: string, motivo: string) {
  if (!tieneRol(u, "GERENTE_AF", "ADMIN")) throw new ErrorNegocio("Sólo la gerencia de administración y finanzas aprueba diferencias.");
  if (!motivo.trim()) throw new ErrorNegocio("Indicá por qué se aceptan las diferencias.");
  await prisma.$transaction(async (tx) => {
    const f = await tx.factura.findUniqueOrThrow({ where: { id: facturaId } });
    if (f.estadoControl !== "CON_DIFERENCIAS") throw new ErrorNegocio("La factura no tiene diferencias pendientes.");
    if (f.cargoId === u.id) throw new ErrorNegocio("Las diferencias las aprueba alguien distinto de quien cargó la factura.");
    await tx.factura.update({ where: { id: facturaId }, data: { estadoControl: "DIFERENCIAS_APROBADAS", aproboId: u.id, motivoAprobacion: motivo.trim() } });
    await auditar(tx, { entidad: "Factura", entidadId: facturaId, usuarioId: u.id, accion: "Aprobó las diferencias del control de 3 vías", estadoAnterior: "CON_DIFERENCIAS", estadoNuevo: "DIFERENCIAS_APROBADAS", detalle: { motivo } });
  });
}

export async function programarPago(u: UsuarioSesion, facturaId: string, fecha: Date) {
  exigeTesoreria(u);
  await prisma.$transaction(async (tx) => {
    const f = await tx.factura.findUniqueOrThrow({ where: { id: facturaId } });
    if (f.estadoControl === "CON_DIFERENCIAS") throw new ErrorNegocio("Hay diferencias sin aprobar: no se puede programar el pago.");
    if (f.estadoPago === "PAGADA" || f.estadoPago === "ANULADA") throw new ErrorNegocio("La factura ya está pagada o anulada.");
    await tx.factura.update({ where: { id: facturaId }, data: { estadoPago: "PROGRAMADA", fechaProgramada: fecha } });
    await auditar(tx, { entidad: "Factura", entidadId: facturaId, usuarioId: u.id, accion: "Programó el pago", estadoAnterior: f.estadoPago, estadoNuevo: "PROGRAMADA", detalle: { fecha: fecha.toISOString() } });
  });
}

export async function registrarPago(u: UsuarioSesion, facturaId: string, d: { fecha: Date; importe: number; medio: string; referencia: string | null }) {
  exigeTesoreria(u);
  if (!(d.importe > 0)) throw new ErrorNegocio("El importe tiene que ser mayor a cero.");
  if (!d.medio) throw new ErrorNegocio("Indicá el medio de pago.");
  await prisma.$transaction(async (tx) => {
    const f = await tx.factura.findUniqueOrThrow({ where: { id: facturaId }, include: { pagos: true } });
    if (f.estadoControl === "CON_DIFERENCIAS") throw new ErrorNegocio("Hay diferencias sin aprobar: no se puede pagar.");
    if (f.estadoPago === "PAGADA" || f.estadoPago === "ANULADA") throw new ErrorNegocio("La factura ya está pagada o anulada.");
    const pagado = f.pagos.reduce((a, p) => a + Number(p.importe), 0);
    const saldo = r2(Number(f.total) - pagado);
    if (d.importe > saldo + 0.01) throw new ErrorNegocio(`El importe supera el saldo de la factura (${money(saldo, f.moneda)}).`);
    await tx.pago.create({ data: { facturaId, fecha: d.fecha, importe: d.importe, medio: d.medio, referencia: d.referencia, usuarioId: u.id } });
    const cancelada = d.importe >= saldo - 0.01;
    await tx.factura.update({ where: { id: facturaId }, data: { estadoPago: cancelada ? "PAGADA" : f.estadoPago } });
    await auditar(tx, {
      entidad: "Factura", entidadId: facturaId, usuarioId: u.id, accion: `Registró pago de ${money(d.importe, f.moneda)} (${d.medio})`,
      estadoAnterior: f.estadoPago, estadoNuevo: cancelada ? "PAGADA" : f.estadoPago,
    });
  });
}

export async function anularFactura(u: UsuarioSesion, facturaId: string, motivo: string) {
  exigeTesoreria(u);
  if (!motivo.trim()) throw new ErrorNegocio("Indicá el motivo de la anulación.");
  await prisma.$transaction(async (tx) => {
    const f = await tx.factura.findUniqueOrThrow({ where: { id: facturaId }, include: { pagos: true } });
    if (f.pagos.length) throw new ErrorNegocio("La factura tiene pagos registrados: no se puede anular.");
    await tx.factura.update({ where: { id: facturaId }, data: { estadoPago: "ANULADA", motivoAnulacion: motivo.trim() } });
    await auditar(tx, { entidad: "Factura", entidadId: facturaId, usuarioId: u.id, accion: "Anuló la factura", estadoAnterior: f.estadoPago, estadoNuevo: "ANULADA", detalle: { motivo } });
  });
}
