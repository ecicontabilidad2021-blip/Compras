// Cotizaciones, adjudicación y órdenes de compra.
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { enviarEmail, notificar, usuariosConRol } from "./notificaciones";
import { numeroOC } from "./secuencia";
import { getParametro, getParametroNum, tipoCambioVigente } from "./parametros";
import { ErrorNegocio, armarCircuito } from "./solicitudes";
import { rolesQueDeciden, tieneRol, type UsuarioSesion } from "./permisos";
import { fecha, money, qty } from "./format";
import { comparativaExigida } from "./presupuestos";

type Tx = Prisma.TransactionClient;

function exigeCompras(u: UsuarioSesion) {
  if (!tieneRol(u, "COMPRAS", "ADMIN")) throw new ErrorNegocio("Sólo el responsable de compras puede hacer esto.");
}

const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Pedido y carga de cotizaciones
// ---------------------------------------------------------------------------

export async function pedirCotizaciones(u: UsuarioSesion, solicitudId: string, proveedorIds: string[], enviarMail: boolean) {
  exigeCompras(u);
  if (!proveedorIds.length) throw new ErrorNegocio("Elegí al menos un proveedor.");
  const s = await prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId }, include: { items: true, cotizaciones: true } });
    if (!["APROBADA", "COMPRA_CRITICA", "EN_COTIZACION"].includes(s.estado))
      throw new ErrorNegocio("La solicitud tiene que estar aprobada (o ser Crítica) para cotizar.");
    const provs = await tx.proveedor.findMany({ where: { id: { in: proveedorIds } } });
    for (const p of provs) {
      if (p.estado === "SUSPENDIDO" || p.estado === "BAJA") throw new ErrorNegocio(`${p.razonSocial} está ${p.estado.toLowerCase()} en el registro.`);
    }
    const nuevos = provs.filter((p) => !s.cotizaciones.some((c) => c.proveedorId === p.id));
    for (const p of nuevos) {
      await tx.cotizacion.create({
        data: {
          solicitudId, proveedorId: p.id, condicionPago: p.condicionPago,
          items: { create: s.items.map((i) => ({ solicitudItemId: i.id, cantidad: i.cantidad, precioUnitario: 0 })) },
        },
      });
    }
    if (s.estado !== "EN_COTIZACION") await tx.solicitud.update({ where: { id: solicitudId }, data: { estado: "EN_COTIZACION" } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: solicitudId, usuarioId: u.id, accion: `Pidió cotización a ${nuevos.map((p) => p.razonSocial).join(", ") || "(ya pedidas)"}`,
      estadoAnterior: s.estado, estadoNuevo: "EN_COTIZACION",
    });
    return { ...s, nuevos };
  });
  if (enviarMail) {
    const empresa = await getParametro("EMPRESA_NOMBRE");
    const detalle = s.items.map((i) => `- ${qty(i.cantidad)} ${i.unidadMedida} · ${i.descripcion}${i.detalle ? `\n  ${i.detalle.replace(/\n/g, "\n  ")}` : ""}`).join("\n");
    for (const p of s.nuevos) {
      if (!p.emailOC) continue;
      await enviarEmail({
        to: p.emailOC,
        subject: `Pedido de cotización ${s.numero} – ${empresa}`,
        text: `Estimados ${p.razonSocial}:\n\nLes pedimos cotización por:\n${detalle}\n\nIndicar precio unitario sin IVA, plazo de entrega, condición de pago y validez de la oferta.\n\nSaludos,\nCompras – ${empresa}`,
      });
    }
  }
}

export type CotizacionInput = {
  moneda: "ARS" | "USD";
  plazoEntregaDias: number | null;
  condicionPago: string | null;
  validezDias: number | null;
  numeroProveedor: string | null;
  items: { id: string; precioUnitario: number; alicuotaIva: number; cantidad: number }[];
};

export async function cargarCotizacion(u: UsuarioSesion, cotizacionId: string, d: CotizacionInput) {
  exigeCompras(u);
  await prisma.$transaction(async (tx) => {
    const c = await tx.cotizacion.findUniqueOrThrow({ where: { id: cotizacionId }, include: { solicitud: true, proveedor: true } });
    if (c.solicitud.estado !== "EN_COTIZACION") throw new ErrorNegocio("La solicitud ya no está en cotización.");
    if (c.estado === "ELEGIDA") throw new ErrorNegocio("La cotización ya fue elegida.");
    if (!d.items.some((i) => i.precioUnitario > 0)) throw new ErrorNegocio("Cargá al menos un precio.");
    let total = 0, neto = 0;
    for (const i of d.items) {
      if (i.precioUnitario < 0 || i.cantidad < 0) throw new ErrorNegocio("Los precios y cantidades no pueden ser negativos.");
      await tx.cotizacionItem.update({ where: { id: i.id }, data: { precioUnitario: i.precioUnitario, alicuotaIva: i.alicuotaIva, cantidad: i.cantidad } });
      total += i.cantidad * i.precioUnitario * (1 + i.alicuotaIva / 100);
      neto += i.cantidad * i.precioUnitario;
    }
    await tx.cotizacion.update({
      where: { id: cotizacionId },
      data: {
        estado: "RECIBIDA", recibidaEl: new Date(), total: r2(total), neto: r2(neto), moneda: d.moneda, plazoEntregaDias: d.plazoEntregaDias,
        condicionPago: d.condicionPago, validezDias: d.validezDias, numeroProveedor: d.numeroProveedor,
      },
    });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: c.solicitudId, usuarioId: u.id, accion: `Cargó la cotización de ${c.proveedor.razonSocial}`,
      detalle: { total: r2(total), moneda: d.moneda },
    });
  });
}

export async function descartarCotizacion(u: UsuarioSesion, cotizacionId: string) {
  exigeCompras(u);
  await prisma.$transaction(async (tx) => {
    const c = await tx.cotizacion.findUniqueOrThrow({ where: { id: cotizacionId }, include: { proveedor: true } });
    if (c.estado === "ELEGIDA") throw new ErrorNegocio("No se puede descartar la cotización elegida.");
    await tx.cotizacion.update({ where: { id: cotizacionId }, data: { estado: "DESCARTADA" } });
    await auditar(tx, { entidad: "Solicitud", entidadId: c.solicitudId, usuarioId: u.id, accion: `Descartó la cotización de ${c.proveedor.razonSocial}` });
  });
}

/** Neto (sin IVA) en pesos de una cotización: es lo que se compara y se aprueba. */
export function totalPesos(c: { neto: Prisma.Decimal | number | null; moneda: string }, tc: number | null): number {
  const t = Number(c.neto ?? 0);
  return c.moneda === "USD" ? t * (tc ?? 0) : t;
}

// ---------------------------------------------------------------------------
// Validaciones de proveedor (PES-03: registro de proveedores y psicofármacos)
// ---------------------------------------------------------------------------

async function validarProveedorParaCompra(tx: Tx, solicitudId: string, proveedorId: string) {
  const s = await tx.solicitud.findUniqueOrThrow({
    where: { id: solicitudId },
    include: { items: { include: { producto: { include: { categoria: true } }, categoria: true } } },
  });
  const p = await tx.proveedor.findUniqueOrThrow({ where: { id: proveedorId } });
  if (p.estado === "SUSPENDIDO" || p.estado === "BAJA") throw new ErrorNegocio(`${p.razonSocial} está ${p.estado.toLowerCase()} en el registro.`);
  const critica = s.items.some((i) => (i.producto?.categoria ?? i.categoria)?.esCritica);
  if (critica && p.estado !== "APROBADO")
    throw new ErrorNegocio(`Hay insumos críticos: sólo se compra a proveedores aprobados en el registro, y ${p.razonSocial} está como potencial.`);
  const controlados = s.items.some((i) => i.producto && i.producto.controlado !== "NO");
  if (controlados) {
    if (!p.esFarmacia) throw new ErrorNegocio("Los psicofármacos se compran sólo en farmacias (PES-03 6.3.2.6).");
    const receta = await tx.adjunto.count({ where: { entidad: "Solicitud", entidadId: solicitudId } });
    if (!receta) throw new ErrorNegocio("Hay medicamentos controlados: adjuntá la receta a la solicitud antes de comprar.");
  }
  return { s, p };
}

// ---------------------------------------------------------------------------
// Adjudicación
// ---------------------------------------------------------------------------

export async function adjudicar(u: UsuarioSesion, cotizacionId: string, justificacion: string) {
  exigeCompras(u);
  const minCot = await getParametroNum("MIN_COTIZACIONES");
  const umbral = await getParametroNum("MONTO_MIN_COTIZACIONES");
  const tol = await getParametroNum("TOLERANCIA_REAPROBACION");
  const tc = await tipoCambioVigente();
  return prisma.$transaction(async (tx) => {
    const c = await tx.cotizacion.findUniqueOrThrow({ where: { id: cotizacionId }, include: { proveedor: true } });
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id: c.solicitudId }, include: { cotizaciones: true, aprobaciones: true } });
    if (s.estado !== "EN_COTIZACION") throw new ErrorNegocio("La solicitud no está en cotización.");
    if (c.estado !== "RECIBIDA") throw new ErrorNegocio("Sólo se adjudica una cotización recibida.");
    if (c.moneda === "USD" && !tc) throw new ErrorNegocio("No hay tipo de cambio cargado.");
    await validarProveedorParaCompra(tx, s.id, c.proveedorId);

    const recibidas = s.cotizaciones.filter((x) => x.estado === "RECIBIDA");
    const totalAdj = totalPesos(c, tc);
    // Comparativa: la define Compras en la solicitud; si no, rige el monto (el adjudicado o el estimado, el mayor).
    const exigida = comparativaExigida({ ...s, montoEstimado: Math.max(totalAdj, Number(s.montoEstimado)) }, umbral);
    if (exigida) {
      if (recibidas.length < minCot)
        throw new ErrorNegocio(`Esta compra requiere comparativa: hacen falta al menos ${minCot} cotizaciones recibidas (hay ${recibidas.length}). Si no corresponde comparar, registralo con su motivo en "Comparativa y justificación".`);
      const conArchivo = await tx.adjunto.findMany({
        where: { entidad: "Cotizacion", entidadId: { in: recibidas.map((x) => x.id) } }, select: { entidadId: true }, distinct: ["entidadId"],
      });
      if (conArchivo.length < minCot)
        throw new ErrorNegocio(`Para la comparativa cargá el presupuesto (PDF o imagen) de al menos ${minCot} cotizaciones recibidas (hay ${conArchivo.length}).`);
    } else if (s.comparativaRequerida === false && !s.justificacionCompra) {
      throw new ErrorNegocio("Sin comparativa, cargá la justificación en \"Comparativa y justificación\".");
    }
    const masBarata = Math.min(...recibidas.map((x) => totalPesos(x, tc)));
    if (totalAdj > masBarata + 0.01 && !justificacion.trim())
      throw new ErrorNegocio("No es la cotización más barata: escribí la justificación de la elección.");

    await tx.cotizacion.update({ where: { id: c.id }, data: { estado: "ELEGIDA", justificacionEleccion: justificacion.trim() || null } });

    // ¿Supera lo aprobado más la tolerancia? Vuelve a aprobación con el nuevo monto.
    const aprobado = Number(s.montoAprobado ?? s.montoEstimado);
    const supera = s.prioridad !== "CRITICA" && totalAdj > aprobado * (1 + tol / 100);
    if (supera) {
      const ronda = Math.max(0, ...s.aprobaciones.filter((a) => !a.esPosterior).map((a) => a.ronda)) + 1;
      await tx.solicitud.update({ where: { id: s.id }, data: { estado: "EN_APROBACION", montoEstimado: r2(totalAdj) } });
      await armarCircuito(tx, s.id, totalAdj, { ronda, esPosterior: false });
      await auditar(tx, {
        entidad: "Solicitud", entidadId: s.id, usuarioId: u.id,
        accion: `Adjudicó a ${c.proveedor.razonSocial} por ${money(totalAdj)} sin IVA: supera lo aprobado (${money(aprobado)}) en más del ${tol}% y vuelve a aprobación`,
        estadoAnterior: s.estado, estadoNuevo: "EN_APROBACION",
      });
      const s2 = await tx.solicitud.findUniqueOrThrow({ where: { id: s.id }, include: { aprobaciones: true } });
      const primeros = s2.aprobaciones.filter((a) => a.ronda === ronda && !a.esPosterior);
      const min = Math.min(...primeros.map((a) => a.nivel));
      const ids: string[] = [];
      for (const a of primeros.filter((a) => a.nivel === min)) {
        ids.push(...(a.aprobadorId ? [a.aprobadorId] : await usuariosConRol(tx, rolesQueDeciden(a.roles))));
      }
      await notificar(tx, ids.filter((id) => id !== s.solicitanteId), `${s.numero} requiere reaprobación`, `La adjudicación (${money(totalAdj)}) supera el monto aprobado.`, `/solicitudes/${s.id}`);
      return { reaprobacion: true };
    }
    await tx.solicitud.update({ where: { id: s.id }, data: { estado: "ADJUDICADA" } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: `Adjudicó a ${c.proveedor.razonSocial} por ${money(totalAdj)} sin IVA`,
      estadoAnterior: s.estado, estadoNuevo: "ADJUDICADA", detalle: { justificacion },
    });
    return { reaprobacion: false };
  });
}

// ---------------------------------------------------------------------------
// Orden de compra
// ---------------------------------------------------------------------------

async function crearOC(tx: Tx, u: UsuarioSesion, solicitudId: string, cotizacionId: string, observaciones: string | null) {
  const pv = await getParametro("PUNTO_VENTA_OC");
  const tc = await tipoCambioVigente();
  const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId } });
  const c = await tx.cotizacion.findUniqueOrThrow({
    where: { id: cotizacionId },
    include: { proveedor: true, items: { include: { solicitudItem: true } } },
  });
  const items = c.items.filter((i) => Number(i.cantidad) > 0 && Number(i.precioUnitario) > 0);
  if (!items.length) throw new ErrorNegocio("La cotización no tiene renglones con precio.");
  let subtotal = 0, iva = 0;
  for (const i of items) {
    const neto = Number(i.cantidad) * Number(i.precioUnitario);
    subtotal += neto;
    iva += neto * Number(i.alicuotaIva) / 100;
  }
  const numero = await numeroOC(tx, pv);
  const oc = await tx.ordenCompra.create({
    data: {
      numero, solicitudId, cotizacionId, proveedorId: c.proveedorId, sedeEntregaId: s.sedeId, moneda: c.moneda,
      tipoCambio: c.moneda === "USD" ? tc : null, subtotal: r2(subtotal), iva: r2(iva), total: r2(subtotal + iva),
      condicionPago: c.condicionPago, plazoEntregaDias: c.plazoEntregaDias, observaciones,
      items: {
        create: items.map((i) => ({
          solicitudItemId: i.solicitudItemId, productoId: i.solicitudItem.productoId, descripcion: i.solicitudItem.descripcion, detalle: i.solicitudItem.detalle,
          unidadMedida: i.solicitudItem.unidadMedida, cantidad: i.cantidad, precioUnitario: i.precioUnitario, alicuotaIva: i.alicuotaIva,
        })),
      },
    },
  });
  // Último precio en catálogo y en el proveedor habitual.
  for (const i of items) {
    const productoId = i.solicitudItem.productoId;
    if (!productoId) continue;
    await tx.producto.update({ where: { id: productoId }, data: { ultimoPrecio: i.precioUnitario, ultimaMoneda: c.moneda } });
    await tx.productoProveedor.upsert({
      where: { productoId_proveedorId: { productoId, proveedorId: c.proveedorId } },
      update: { ultimoPrecio: i.precioUnitario, moneda: c.moneda, fechaPrecio: new Date() },
      create: { productoId, proveedorId: c.proveedorId, ultimoPrecio: i.precioUnitario, moneda: c.moneda, fechaPrecio: new Date() },
    });
  }
  await tx.solicitud.update({ where: { id: solicitudId }, data: { estado: "OC_EMITIDA" } });
  await auditar(tx, { entidad: "OrdenCompra", entidadId: oc.id, usuarioId: u.id, accion: `Emitió la OC ${numero}`, estadoNuevo: "EMITIDA" });
  await auditar(tx, {
    entidad: "Solicitud", entidadId: solicitudId, usuarioId: u.id, accion: `Emitió la OC ${numero} a ${c.proveedor.razonSocial}`,
    estadoAnterior: s.estado, estadoNuevo: "OC_EMITIDA",
  });
  const deposito = await usuariosConRol(tx, ["DEPOSITO"], s.sedeId);
  await notificar(tx, [s.solicitanteId], `${s.numero}: OC ${numero} emitida`, `Proveedor: ${c.proveedor.razonSocial}.`, `/solicitudes/${s.id}`);
  await notificar(tx, deposito, `Mercadería a recibir: OC ${numero}`, `${c.proveedor.razonSocial} entrega en tu sede.`, `/ordenes/${oc.id}`);
  return oc;
}

export async function emitirOC(u: UsuarioSesion, solicitudId: string, observaciones: string | null) {
  exigeCompras(u);
  return prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId }, include: { cotizaciones: true } });
    if (s.estado !== "ADJUDICADA") throw new ErrorNegocio("La solicitud tiene que estar adjudicada para emitir la OC.");
    const elegida = s.cotizaciones.find((c) => c.estado === "ELEGIDA");
    if (!elegida) throw new ErrorNegocio("No hay cotización elegida.");
    return crearOC(tx, u, solicitudId, elegida.id, observaciones);
  });
}

/** Compra Crítica directa: registra el precio del proveedor y emite la OC en un paso. */
export async function compraDirectaCritica(
  u: UsuarioSesion,
  solicitudId: string,
  proveedorId: string,
  d: CotizacionInput,
  observaciones: string | null,
) {
  exigeCompras(u);
  return prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId }, include: { items: true, cotizaciones: true } });
    if (s.estado !== "COMPRA_CRITICA") throw new ErrorNegocio("La compra directa es sólo para solicitudes Críticas.");
    await validarProveedorParaCompra(tx, solicitudId, proveedorId);
    if (s.cotizaciones.some((c) => c.proveedorId === proveedorId)) throw new ErrorNegocio("Ese proveedor ya tiene una cotización en esta solicitud.");
    let total = 0, neto = 0;
    const precios = new Map(d.items.map((i) => [i.id, i]));
    const items = s.items.map((it) => {
      const p = precios.get(it.id);
      const precio = p?.precioUnitario ?? 0, alic = p?.alicuotaIva ?? 21, cant = p?.cantidad ?? Number(it.cantidad);
      total += cant * precio * (1 + alic / 100);
      neto += cant * precio;
      return { solicitudItemId: it.id, cantidad: cant, precioUnitario: precio, alicuotaIva: alic };
    });
    if (!items.some((i) => i.precioUnitario > 0)) throw new ErrorNegocio("Cargá al menos un precio.");
    const c = await tx.cotizacion.create({
      data: {
        solicitudId, proveedorId, estado: "ELEGIDA", moneda: d.moneda, plazoEntregaDias: d.plazoEntregaDias,
        condicionPago: d.condicionPago, numeroProveedor: d.numeroProveedor, total: r2(total), neto: r2(neto), recibidaEl: new Date(),
        justificacionEleccion: "Compra directa por prioridad Crítica", items: { create: items },
      },
    });
    return crearOC(tx, u, solicitudId, c.id, observaciones);
  });
}

export async function marcarOCEnviada(u: UsuarioSesion, ocId: string) {
  await prisma.$transaction(async (tx) => {
    const oc = await tx.ordenCompra.findUniqueOrThrow({ where: { id: ocId } });
    if (oc.estado !== "EMITIDA" && oc.estado !== "ENVIADA") return;
    await tx.ordenCompra.update({ where: { id: ocId }, data: { estado: oc.estado === "EMITIDA" ? "ENVIADA" : oc.estado, enviadaEl: new Date() } });
    await auditar(tx, { entidad: "OrdenCompra", entidadId: ocId, usuarioId: u.id, accion: "Envió la OC por email al proveedor", estadoAnterior: oc.estado, estadoNuevo: "ENVIADA" });
  });
}

export async function enviarOCPorEmail(u: UsuarioSesion, ocId: string, pdf: Buffer) {
  exigeCompras(u);
  const oc = await prisma.ordenCompra.findUniqueOrThrow({ where: { id: ocId }, include: { proveedor: true, sedeEntrega: true } });
  if (oc.estado === "ANULADA") throw new ErrorNegocio("La OC está anulada.");
  if (!oc.proveedor.emailOC) throw new ErrorNegocio("El proveedor no tiene email para órdenes de compra.");
  const empresa = await getParametro("EMPRESA_NOMBRE");
  const ok = await enviarEmail({
    to: oc.proveedor.emailOC,
    subject: `Orden de compra ${oc.numero} – ${empresa}`,
    text: `Estimados ${oc.proveedor.razonSocial}:\n\nAdjuntamos la orden de compra ${oc.numero} del ${fecha(oc.emitidaEl)} por ${money(oc.total, oc.moneda)}.\nLugar de entrega: ${oc.sedeEntrega.nombre}${oc.sedeEntrega.direccion ? ` (${oc.sedeEntrega.direccion})` : ""}.\n\nPor favor, indicar el número de OC en el remito y la factura.\n\nSaludos,\nCompras – ${empresa}`,
    attachments: [{ filename: `${oc.numero}.pdf`, content: pdf }],
  });
  if (!ok) throw new ErrorNegocio("No se pudo enviar el email. Revisá la configuración SMTP.");
  await marcarOCEnviada(u, ocId);
}

export async function anularOC(u: UsuarioSesion, ocId: string, motivo: string) {
  exigeCompras(u);
  if (!motivo.trim()) throw new ErrorNegocio("Indicá el motivo de la anulación.");
  await prisma.$transaction(async (tx) => {
    const oc = await tx.ordenCompra.findUniqueOrThrow({ where: { id: ocId }, include: { recepciones: true, solicitud: true } });
    if (oc.estado === "ANULADA") return;
    if (oc.recepciones.length) throw new ErrorNegocio("La OC ya tiene recepciones: no se puede anular.");
    await tx.ordenCompra.update({ where: { id: ocId }, data: { estado: "ANULADA", motivoAnulacion: motivo } });
    if (oc.cotizacionId) await tx.cotizacion.update({ where: { id: oc.cotizacionId }, data: { estado: "RECIBIDA" } });
    await tx.solicitud.update({ where: { id: oc.solicitudId }, data: { estado: "EN_COTIZACION" } });
    await auditar(tx, { entidad: "OrdenCompra", entidadId: ocId, usuarioId: u.id, accion: "Anuló la OC", estadoAnterior: oc.estado, estadoNuevo: "ANULADA", detalle: { motivo } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: oc.solicitudId, usuarioId: u.id, accion: `Anuló la OC ${oc.numero}; vuelve a cotización`,
      estadoAnterior: oc.solicitud.estado, estadoNuevo: "EN_COTIZACION", detalle: { motivo },
    });
  });
}

export async function cerrarSolicitud(u: UsuarioSesion, solicitudId: string, motivo: string) {
  exigeCompras(u);
  await prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId } });
    if (s.estado !== "RECIBIDA" && s.estado !== "RECIBIDA_PARCIAL") throw new ErrorNegocio("Sólo se cierran solicitudes recibidas.");
    if (s.estado === "RECIBIDA_PARCIAL" && !motivo.trim()) throw new ErrorNegocio("Para cerrar con saldo pendiente indicá el motivo.");
    await tx.solicitud.update({ where: { id: solicitudId }, data: { estado: "CERRADA" } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: solicitudId, usuarioId: u.id, accion: s.estado === "RECIBIDA_PARCIAL" ? "Cerró con saldo pendiente" : "Cerró la solicitud",
      estadoAnterior: s.estado, estadoNuevo: "CERRADA", detalle: motivo ? { motivo } : undefined,
    });
  });
}

// ---------------------------------------------------------------------------
// Ítems genéricos (sin código): vincular a un producto del catálogo
// ---------------------------------------------------------------------------

/**
 * Compras vincula un ítem genérico de una solicitud con un producto del catálogo.
 * Se actualizan los renglones de OC vigentes y, si ya hay precio de compra, el
 * último precio del producto y del proveedor. Lo que ya se recibió antes de vincular
 * no se suma al stock (se informa en el historial).
 */
export async function vincularItemCatalogo(u: UsuarioSesion, solicitudItemId: string, productoId: string, tx0?: Tx) {
  if (!tieneRol(u, "COMPRAS", "ADMIN")) throw new ErrorNegocio("Sólo Compras puede vincular ítems al catálogo.");
  const run = async (tx: Tx) => {
    const it = await tx.solicitudItem.findUniqueOrThrow({ where: { id: solicitudItemId }, include: { solicitud: true } });
    if (it.productoId) throw new ErrorNegocio("Este ítem ya está vinculado a un producto del catálogo.");
    if (["CANCELADA", "RECHAZADA"].includes(it.solicitud.estado)) throw new ErrorNegocio("La solicitud está cerrada sin compra.");
    const p = await tx.producto.findUnique({ where: { id: productoId } });
    if (!p || !p.activo) throw new ErrorNegocio("Elegí un producto activo del catálogo.");
    await tx.solicitudItem.update({ where: { id: it.id }, data: { productoId: p.id, categoriaId: p.categoriaId } });
    const renglones = await tx.ordenCompraItem.findMany({
      where: { solicitudItemId: it.id, orden: { estado: { not: "ANULADA" } } },
      include: { orden: true },
    });
    let yaRecibido = 0;
    for (const r of renglones) {
      await tx.ordenCompraItem.update({ where: { id: r.id }, data: { productoId: p.id } });
      yaRecibido += Number(r.cantidadRecibida);
      await tx.producto.update({ where: { id: p.id }, data: { ultimoPrecio: r.precioUnitario, ultimaMoneda: r.orden.moneda } });
      await tx.productoProveedor.upsert({
        where: { productoId_proveedorId: { productoId: p.id, proveedorId: r.orden.proveedorId } },
        update: { ultimoPrecio: r.precioUnitario, moneda: r.orden.moneda, fechaPrecio: r.orden.emitidaEl },
        create: { productoId: p.id, proveedorId: r.orden.proveedorId, ultimoPrecio: r.precioUnitario, moneda: r.orden.moneda, fechaPrecio: r.orden.emitidaEl },
      });
    }
    await auditar(tx, {
      entidad: "Solicitud", entidadId: it.solicitudId, usuarioId: u.id,
      accion: `Vinculó el ítem genérico "${it.descripcion}" con el producto ${p.codigo} – ${p.descripcion}`,
      detalle: { solicitudItemId: it.id, productoId: p.id, renglonesOC: renglones.length, recibidoAntes: yaRecibido },
    });
    return { producto: p, yaRecibido };
  };
  return tx0 ? run(tx0) : prisma.$transaction(run);
}
