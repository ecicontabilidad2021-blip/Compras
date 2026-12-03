// Recepción de mercadería contra OC, con lote/vencimiento y doble validación de controlados.
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { notificar, usuariosConRol } from "./notificaciones";
import { ErrorNegocio } from "./solicitudes";
import { tieneRol, tieneRolEnSede, type UsuarioSesion } from "./permisos";
import { fecha, qty } from "./format";
import { ingresarRecepcion } from "./stock";

type Tx = Prisma.TransactionClient;

export type RecepcionItemInput = {
  ordenItemId: string;
  cantidadRecibida: number;
  cantidadRechazada: number;
  motivoRechazo: string | null;
  estadoProducto: "CONFORME" | "DANADO" | "CADENA_FRIO_ROTA" | "VENCIDO" | "OTRO";
  lote: string | null;
  vencimiento: Date | null;
};

export async function registrarRecepcion(
  u: UsuarioSesion,
  ordenId: string,
  d: { numeroRemito: string | null; observaciones: string | null; items: RecepcionItemInput[] },
) {
  return prisma.$transaction(async (tx) => {
    const oc = await tx.ordenCompra.findUniqueOrThrow({
      where: { id: ordenId },
      include: { items: { include: { producto: { include: { categoria: true } }, solicitudItem: { include: { categoria: true } } } } },
    });
    if (!tieneRolEnSede(u, oc.sedeEntregaId, "DEPOSITO") && !tieneRol(u, "ADMIN"))
      throw new ErrorNegocio("Sólo depósito/farmacia de la sede de entrega puede recibir esta OC.");
    if (!["EMITIDA", "ENVIADA", "RECIBIDA_PARCIAL"].includes(oc.estado)) throw new ErrorNegocio("La OC no está pendiente de recepción.");
    const pendVal = await tx.recepcion.count({ where: { ordenId, requiereValidacion: true, validoId: null } });
    if (pendVal) throw new ErrorNegocio("Hay una recepción de controlados esperando la segunda validación.");

    const lineas = d.items.filter((i) => i.cantidadRecibida > 0 || i.cantidadRechazada > 0);
    if (!lineas.length) throw new ErrorNegocio("Cargá al menos una cantidad recibida o rechazada.");

    let controlados = false;
    const items: Prisma.RecepcionItemUncheckedCreateWithoutRecepcionInput[] = [];
    for (const l of lineas) {
      const oi = oc.items.find((x) => x.id === l.ordenItemId);
      if (!oi) throw new ErrorNegocio("Renglón inexistente en la OC.");
      if (l.cantidadRecibida < 0 || l.cantidadRechazada < 0) throw new ErrorNegocio("Las cantidades no pueden ser negativas.");
      const pendiente = Number(oi.cantidad) - Number(oi.cantidadRecibida);
      if (l.cantidadRecibida > pendiente + 1e-9)
        throw new ErrorNegocio(`"${oi.descripcion}": se reciben ${qty(l.cantidadRecibida)} y quedan pendientes ${qty(pendiente)}.`);
      if (l.cantidadRechazada > 0 && !l.motivoRechazo?.trim()) throw new ErrorNegocio(`"${oi.descripcion}": indicá el motivo del rechazo.`);
      if (l.cantidadRecibida > 0 && l.estadoProducto !== "CONFORME" && !l.motivoRechazo?.trim())
        throw new ErrorNegocio(`"${oi.descripcion}": describí la diferencia en el estado del producto.`);

      let loteId: string | null = null;
      const exige = (oi.producto?.categoria ?? oi.solicitudItem?.categoria)?.exigeLote ?? false;
      if (exige && l.cantidadRecibida > 0) {
        if (!l.lote?.trim() || !l.vencimiento) throw new ErrorNegocio(`"${oi.descripcion}": el lote y el vencimiento son obligatorios.`);
        if (l.vencimiento.getTime() < Date.now()) throw new ErrorNegocio(`"${oi.descripcion}": el lote ${l.lote} está vencido (${fecha(l.vencimiento)}). Registralo como rechazo.`);
      }
      if (oi.productoId && l.lote?.trim() && l.vencimiento) {
        const lote = await tx.lote.upsert({
          where: { productoId_numero: { productoId: oi.productoId, numero: l.lote.trim() } },
          update: {},
          create: { productoId: oi.productoId, numero: l.lote.trim(), vencimiento: l.vencimiento },
        });
        if (lote.vencimiento.toDateString() !== l.vencimiento.toDateString())
          throw new ErrorNegocio(`El lote ${lote.numero} ya está registrado con vencimiento ${fecha(lote.vencimiento)}.`);
        loteId = lote.id;
      }
      if (oi.producto && oi.producto.controlado !== "NO" && l.cantidadRecibida > 0) controlados = true;
      items.push({
        ordenItemId: oi.id, cantidadRecibida: l.cantidadRecibida, cantidadRechazada: l.cantidadRechazada,
        motivoRechazo: l.motivoRechazo?.trim() || null, estadoProducto: l.estadoProducto, loteId,
        // Genéricos: sin producto no hay Lote ni stock, pero queda la trazabilidad en la recepción.
        ...(!oi.productoId && l.lote?.trim() ? { loteNumero: l.lote.trim(), loteVencimiento: l.vencimiento } : {}),
      });
    }

    const rec = await tx.recepcion.create({
      data: {
        ordenId, sedeId: oc.sedeEntregaId, numeroRemito: d.numeroRemito, observaciones: d.observaciones,
        recibioId: u.id, requiereValidacion: controlados, items: { create: items },
      },
    });
    await auditar(tx, {
      entidad: "OrdenCompra", entidadId: ordenId, usuarioId: u.id,
      accion: controlados ? "Registró recepción con controlados (espera segunda validación)" : "Registró recepción",
      detalle: { recepcionId: rec.id, remito: d.numeroRemito },
    });
    if (controlados) {
      const otros = (await usuariosConRol(tx, ["DEPOSITO"], oc.sedeEntregaId)).filter((id) => id !== u.id);
      await notificar(tx, otros, `Validar recepción de controlados: OC ${oc.numero}`, "Hace falta un segundo usuario que confirme la recepción.", `/ordenes/${ordenId}`);
    } else {
      await aplicarRecepcion(tx, u, rec.id);
    }
    return rec.id;
  });
}

export async function validarRecepcion(u: UsuarioSesion, recepcionId: string) {
  await prisma.$transaction(async (tx) => {
    const r = await tx.recepcion.findUniqueOrThrow({ where: { id: recepcionId } });
    if (!r.requiereValidacion || r.validoId) throw new ErrorNegocio("Esta recepción no espera validación.");
    if (r.recibioId === u.id) throw new ErrorNegocio("La segunda validación la tiene que hacer otro usuario.");
    if (!tieneRolEnSede(u, r.sedeId, "DEPOSITO")) throw new ErrorNegocio("Sólo depósito/farmacia de la sede puede validar.");
    await tx.recepcion.update({ where: { id: recepcionId }, data: { validoId: u.id, validadaEl: new Date() } });
    await auditar(tx, { entidad: "OrdenCompra", entidadId: r.ordenId, usuarioId: u.id, accion: "Validó la recepción de controlados (segunda firma)", detalle: { recepcionId } });
    await aplicarRecepcion(tx, u, recepcionId);
  });
}

/** Suma las cantidades a la OC y actualiza estados de OC y solicitud. */
async function aplicarRecepcion(tx: Tx, u: UsuarioSesion, recepcionId: string) {
  const r = await tx.recepcion.findUniqueOrThrow({ where: { id: recepcionId }, include: { items: true } });
  await ingresarRecepcion(tx, recepcionId, u.id);
  for (const i of r.items) {
    if (Number(i.cantidadRecibida) > 0)
      await tx.ordenCompraItem.update({ where: { id: i.ordenItemId }, data: { cantidadRecibida: { increment: i.cantidadRecibida } } });
  }
  const oc = await tx.ordenCompra.findUniqueOrThrow({ where: { id: r.ordenId }, include: { items: true, solicitud: true } });
  const completa = oc.items.every((i) => Number(i.cantidadRecibida) >= Number(i.cantidad) - 1e-9);
  const algo = oc.items.some((i) => Number(i.cantidadRecibida) > 0);
  const estadoOC = completa ? "RECIBIDA" : algo ? "RECIBIDA_PARCIAL" : oc.estado;
  if (estadoOC !== oc.estado) {
    await tx.ordenCompra.update({ where: { id: oc.id }, data: { estado: estadoOC } });
    await auditar(tx, { entidad: "OrdenCompra", entidadId: oc.id, usuarioId: u.id, accion: "Cambió de estado por recepción", estadoAnterior: oc.estado, estadoNuevo: estadoOC });
  }
  const ocs = await tx.ordenCompra.findMany({ where: { solicitudId: oc.solicitudId, estado: { not: "ANULADA" } } });
  const todas = ocs.every((o) => o.estado === "RECIBIDA");
  const alguna = ocs.some((o) => o.estado === "RECIBIDA" || o.estado === "RECIBIDA_PARCIAL");
  const estadoSol = todas ? "RECIBIDA" : alguna ? "RECIBIDA_PARCIAL" : oc.solicitud.estado;
  if (estadoSol !== oc.solicitud.estado) {
    await tx.solicitud.update({ where: { id: oc.solicitudId }, data: { estado: estadoSol } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: oc.solicitudId, usuarioId: u.id, accion: `Recepción de la OC ${oc.numero}`,
      estadoAnterior: oc.solicitud.estado, estadoNuevo: estadoSol,
    });
    await notificar(tx, [oc.solicitud.solicitanteId], `${oc.solicitud.numero}: mercadería ${todas ? "recibida" : "recibida en parte"}`, `OC ${oc.numero}.`, `/solicitudes/${oc.solicitudId}`);
  }
}
