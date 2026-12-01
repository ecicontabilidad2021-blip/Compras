// Stock por sede y lote: ingresos, egresos, transferencias, ajustes, bajas y reposición.
import type { Prisma, TipoMovimiento } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { notificar, usuariosConRol } from "./notificaciones";
import { ErrorNegocio } from "./solicitudes";
import { tieneRol, tieneRolEnSede, type UsuarioSesion } from "./permisos";
import { fecha, qty } from "./format";

type Tx = Prisma.TransactionClient;
const EPS = 1e-9;

export const TIPOS_SALIDA: TipoMovimiento[] = ["EGRESO_CONSUMO", "EGRESO_UNIDAD", "TRANSFERENCIA_SALIDA", "AJUSTE_NEGATIVO", "BAJA_VENCIMIENTO", "BAJA_ROTURA"];

export function exigeDeposito(u: UsuarioSesion, sedeId: string) {
  if (!tieneRolEnSede(u, sedeId, "DEPOSITO") && !tieneRol(u, "ADMIN")) throw new ErrorNegocio("Sólo depósito/farmacia de la sede puede mover stock.");
}

type Mov = {
  sedeId: string; productoId: string; loteId: string | null; cantidad: number; tipo: TipoMovimiento; usuarioId: string;
  unidadId?: string | null; recepcionId?: string | null; transferenciaId?: string | null; motivo?: string | null;
  paciente?: string | null; medico?: string | null; receta?: string | null;
};

/** Aplica un movimiento sobre un lote concreto. No permite saldos negativos. */
export async function mover(tx: Tx, m: Mov) {
  const sp = await tx.stockProducto.upsert({
    where: { sedeId_productoId: { sedeId: m.sedeId, productoId: m.productoId } },
    update: { cantidad: { increment: m.cantidad } },
    create: { sedeId: m.sedeId, productoId: m.productoId, cantidad: m.cantidad },
  });
  if (Number(sp.cantidad) < -EPS) throw new ErrorNegocio("No hay stock suficiente.");
  const sl = await tx.stockLote.findFirst({ where: { sedeId: m.sedeId, productoId: m.productoId, loteId: m.loteId } });
  const nuevo = (sl ? Number(sl.cantidad) : 0) + m.cantidad;
  if (nuevo < -EPS) throw new ErrorNegocio("No hay stock suficiente en ese lote.");
  if (sl) await tx.stockLote.update({ where: { id: sl.id }, data: { cantidad: nuevo } });
  else await tx.stockLote.create({ data: { sedeId: m.sedeId, productoId: m.productoId, loteId: m.loteId, cantidad: nuevo } });
  return tx.movimientoStock.create({ data: { ...m, saldo: sp.cantidad } });
}

/** Lotes con saldo, el que vence primero adelante (FEFO). Los vencidos van al final y no se usan para consumo. */
async function lotesFefo(tx: Tx, sedeId: string, productoId: string) {
  const ls = await tx.stockLote.findMany({ where: { sedeId, productoId, cantidad: { gt: 0 } }, include: { lote: true } });
  return ls.sort((a, b) => (a.lote?.vencimiento.getTime() ?? Infinity) - (b.lote?.vencimiento.getTime() ?? Infinity));
}

/** Saca una cantidad de un lote dado o, si no se indica, por FEFO salteando vencidos. */
async function sacar(tx: Tx, base: Omit<Mov, "cantidad" | "loteId">, cantidad: number, loteId: string | null | undefined, permitirVencidos = false) {
  if (!(cantidad > 0)) throw new ErrorNegocio("La cantidad tiene que ser mayor a cero.");
  const usados: { loteId: string | null; cantidad: number }[] = [];
  if (loteId !== undefined) {
    if (loteId && !permitirVencidos) {
      const l = await tx.lote.findUniqueOrThrow({ where: { id: loteId } });
      if (l.vencimiento.getTime() < Date.now()) throw new ErrorNegocio(`El lote ${l.numero} está vencido: dalo de baja en lugar de usarlo.`);
    }
    await mover(tx, { ...base, loteId, cantidad: -cantidad });
    usados.push({ loteId, cantidad });
    return usados;
  }
  let resta = cantidad;
  for (const l of await lotesFefo(tx, base.sedeId, base.productoId)) {
    if (resta <= EPS) break;
    if (!permitirVencidos && l.lote && l.lote.vencimiento.getTime() < Date.now()) continue;
    const toma = Math.min(resta, Number(l.cantidad));
    await mover(tx, { ...base, loteId: l.loteId, cantidad: -toma });
    usados.push({ loteId: l.loteId, cantidad: toma });
    resta -= toma;
  }
  if (resta > EPS) throw new ErrorNegocio(`No hay stock vigente suficiente: faltan ${qty(resta)}.`);
  return usados;
}

async function avisarSiBajo(tx: Tx, sedeId: string, productoId: string) {
  const sp = await tx.stockProducto.findUnique({ where: { sedeId_productoId: { sedeId, productoId } }, include: { producto: true, sede: true } });
  if (!sp || Number(sp.puntoPedido) <= 0 || Number(sp.cantidad) > Number(sp.puntoPedido)) return;
  const ids = await usuariosConRol(tx, ["DEPOSITO", "COMPRAS"], sedeId);
  await notificar(tx, ids, `Stock bajo: ${sp.producto.descripcion}`, `${sp.sede.nombre}: quedan ${qty(sp.cantidad)} (punto de pedido ${qty(sp.puntoPedido)}).`, `/stock/reposicion?sede=${sedeId}`);
}

// ---------------------------------------------------------------------------
// Operaciones
// ---------------------------------------------------------------------------

/** Ingreso de lo recibido (lo llama la recepción al aplicarse). */
export async function ingresarRecepcion(tx: Tx, recepcionId: string, usuarioId: string) {
  const r = await tx.recepcion.findUniqueOrThrow({ where: { id: recepcionId }, include: { items: { include: { ordenItem: true } }, orden: true } });
  for (const i of r.items) {
    if (!i.ordenItem.productoId || Number(i.cantidadRecibida) <= 0) continue;
    await mover(tx, {
      sedeId: r.sedeId, productoId: i.ordenItem.productoId, loteId: i.loteId, cantidad: Number(i.cantidadRecibida),
      tipo: "INGRESO_RECEPCION", usuarioId, recepcionId, motivo: `OC ${r.orden.numero}${r.numeroRemito ? ` · remito ${r.numeroRemito}` : ""}`,
    });
  }
}

export type EgresoInput = {
  sedeId: string; productoId: string; loteId?: string | null; cantidad: number;
  tipo: "EGRESO_CONSUMO" | "EGRESO_UNIDAD" | "BAJA_ROTURA" | "BAJA_VENCIMIENTO";
  unidadId?: string | null; motivo?: string | null; paciente?: string | null; medico?: string | null; receta?: string | null;
};

export async function registrarEgreso(u: UsuarioSesion, d: EgresoInput) {
  exigeDeposito(u, d.sedeId);
  await prisma.$transaction(async (tx) => {
    const p = await tx.producto.findUniqueOrThrow({ where: { id: d.productoId } });
    const controlado = p.controlado !== "NO";
    const esBaja = d.tipo === "BAJA_ROTURA" || d.tipo === "BAJA_VENCIMIENTO";
    if (d.tipo === "EGRESO_UNIDAD" && !d.unidadId) throw new ErrorNegocio("Indicá a qué unidad móvil se entrega.");
    if (esBaja && !d.motivo?.trim()) throw new ErrorNegocio("Indicá el motivo de la baja.");
    if (controlado && !esBaja && (!d.medico?.trim() || !d.receta?.trim() || !d.paciente?.trim()))
      throw new ErrorNegocio("Psicofármaco: médico, N° de receta o ficha y paciente/servicio son obligatorios (PES-03 6.3.2.6).");
    if (controlado && esBaja && !d.motivo?.trim()) throw new ErrorNegocio("Indicá el motivo de la baja del controlado.");
    await sacar(tx, {
      sedeId: d.sedeId, productoId: d.productoId, tipo: d.tipo, usuarioId: u.id, unidadId: d.unidadId || null,
      motivo: d.motivo?.trim() || null, paciente: d.paciente?.trim() || null, medico: d.medico?.trim() || null, receta: d.receta?.trim() || null,
    }, d.cantidad, d.loteId === "" ? undefined : d.loteId ?? undefined, d.tipo === "BAJA_VENCIMIENTO");
    await auditar(tx, { entidad: "Stock", entidadId: `${d.sedeId}:${d.productoId}`, usuarioId: u.id, accion: `${d.tipo} ${qty(d.cantidad)} ${p.descripcion}`, detalle: { motivo: d.motivo } });
    await avisarSiBajo(tx, d.sedeId, d.productoId);
  });
}

export async function transferir(u: UsuarioSesion, d: { origenId: string; destinoId: string; productoId: string; loteId?: string | null; cantidad: number; motivo?: string | null }) {
  exigeDeposito(u, d.origenId);
  if (d.origenId === d.destinoId) throw new ErrorNegocio("El origen y el destino son la misma sede.");
  await prisma.$transaction(async (tx) => {
    const p = await tx.producto.findUniqueOrThrow({ where: { id: d.productoId } });
    const destino = await tx.sede.findUniqueOrThrow({ where: { id: d.destinoId } });
    const transferenciaId = `TR-${Date.now()}`;
    const usados = await sacar(tx, { sedeId: d.origenId, productoId: d.productoId, tipo: "TRANSFERENCIA_SALIDA", usuarioId: u.id, transferenciaId, motivo: `A ${destino.nombre}${d.motivo ? ` · ${d.motivo}` : ""}` }, d.cantidad, d.loteId || undefined);
    const origen = await tx.sede.findUniqueOrThrow({ where: { id: d.origenId } });
    for (const x of usados)
      await mover(tx, { sedeId: d.destinoId, productoId: d.productoId, loteId: x.loteId, cantidad: x.cantidad, tipo: "TRANSFERENCIA_ENTRADA", usuarioId: u.id, transferenciaId, motivo: `Desde ${origen.nombre}${d.motivo ? ` · ${d.motivo}` : ""}` });
    await auditar(tx, { entidad: "Stock", entidadId: `${d.origenId}:${d.productoId}`, usuarioId: u.id, accion: `Transfirió ${qty(d.cantidad)} ${p.descripcion} a ${destino.nombre}` });
    const ids = await usuariosConRol(tx, ["DEPOSITO"], d.destinoId);
    await notificar(tx, ids, `Transferencia recibida: ${p.descripcion}`, `${qty(d.cantidad)} desde ${origen.nombre}.`, `/stock?sede=${d.destinoId}`);
    await avisarSiBajo(tx, d.origenId, d.productoId);
  });
}

/** Ajuste por recuento: lleva el lote a la cantidad contada (PES-03 6.3.2.9). */
export async function ajustarRecuento(u: UsuarioSesion, d: { sedeId: string; productoId: string; loteNumero?: string | null; vencimiento?: Date | null; contado: number; motivo: string; inicial?: boolean }) {
  exigeDeposito(u, d.sedeId);
  if (!d.motivo.trim()) throw new ErrorNegocio("Indicá el motivo del ajuste.");
  if (d.contado < 0) throw new ErrorNegocio("La cantidad contada no puede ser negativa.");
  await prisma.$transaction(async (tx) => {
    const p = await tx.producto.findUniqueOrThrow({ where: { id: d.productoId }, include: { categoria: true } });
    let loteId: string | null = null;
    if (d.loteNumero?.trim()) {
      const ex = await tx.lote.findUnique({ where: { productoId_numero: { productoId: d.productoId, numero: d.loteNumero.trim() } } });
      if (ex) loteId = ex.id;
      else {
        if (!d.vencimiento) throw new ErrorNegocio("Lote nuevo: indicá el vencimiento.");
        loteId = (await tx.lote.create({ data: { productoId: d.productoId, numero: d.loteNumero.trim(), vencimiento: d.vencimiento } })).id;
      }
    } else if (p.categoria.exigeLote) throw new ErrorNegocio("Este producto lleva control de lote: indicá el lote.");
    const sl = await tx.stockLote.findFirst({ where: { sedeId: d.sedeId, productoId: d.productoId, loteId } });
    const dif = d.contado - (sl ? Number(sl.cantidad) : 0);
    if (Math.abs(dif) < EPS) throw new ErrorNegocio("La cantidad contada coincide con el sistema: no hay nada que ajustar.");
    const tipo: TipoMovimiento = d.inicial ? "INVENTARIO_INICIAL" : dif > 0 ? "AJUSTE_POSITIVO" : "AJUSTE_NEGATIVO";
    await mover(tx, { sedeId: d.sedeId, productoId: d.productoId, loteId, cantidad: dif, tipo, usuarioId: u.id, motivo: d.motivo.trim() });
    await auditar(tx, { entidad: "Stock", entidadId: `${d.sedeId}:${d.productoId}`, usuarioId: u.id, accion: `Ajuste por recuento de ${p.descripcion}: ${dif > 0 ? "+" : ""}${qty(dif)}`, detalle: { motivo: d.motivo } });
    await avisarSiBajo(tx, d.sedeId, d.productoId);
  });
}

export async function configurarNiveles(u: UsuarioSesion, d: { sedeId: string; productoId: string; minimo: number; puntoPedido: number; objetivo: number | null }) {
  if (!tieneRolEnSede(u, d.sedeId, "DEPOSITO") && !tieneRol(u, "COMPRAS", "ADMIN")) throw new ErrorNegocio("Sin permiso.");
  if (d.minimo < 0 || d.puntoPedido < 0) throw new ErrorNegocio("Los niveles no pueden ser negativos.");
  if (d.puntoPedido < d.minimo) throw new ErrorNegocio("El punto de pedido tiene que ser mayor o igual al mínimo.");
  if (d.objetivo !== null && d.objetivo < d.puntoPedido) throw new ErrorNegocio("El stock objetivo tiene que ser mayor o igual al punto de pedido.");
  await prisma.stockProducto.upsert({
    where: { sedeId_productoId: { sedeId: d.sedeId, productoId: d.productoId } },
    update: { minimo: d.minimo, puntoPedido: d.puntoPedido, objetivo: d.objetivo },
    create: { sedeId: d.sedeId, productoId: d.productoId, minimo: d.minimo, puntoPedido: d.puntoPedido, objetivo: d.objetivo },
  });
  await auditar(prisma, { entidad: "Stock", entidadId: `${d.sedeId}:${d.productoId}`, usuarioId: u.id, accion: "Configuró mínimo y punto de pedido", detalle: d });
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

/** Cantidad pedida en OC vigentes y todavía no recibida, por sede y producto. */
export async function enTransito(sedeIds: string[] | null) {
  const items = await prisma.ordenCompraItem.findMany({
    where: { productoId: { not: null }, orden: { estado: { in: ["EMITIDA", "ENVIADA", "RECIBIDA_PARCIAL"] }, ...(sedeIds ? { sedeEntregaId: { in: sedeIds } } : {}) } },
    include: { orden: { select: { sedeEntregaId: true } } },
  });
  const m = new Map<string, number>();
  for (const i of items) {
    const k = `${i.orden.sedeEntregaId}:${i.productoId}`;
    m.set(k, (m.get(k) ?? 0) + Number(i.cantidad) - Number(i.cantidadRecibida));
  }
  // Solicitudes abiertas (antes de la OC) también cuentan como pedido en curso.
  const sol = await prisma.solicitudItem.findMany({
    where: { productoId: { not: null }, solicitud: { estado: { in: ["BORRADOR", "EN_APROBACION", "OBSERVADA", "APROBADA", "COMPRA_CRITICA", "EN_COTIZACION", "ADJUDICADA"] }, ...(sedeIds ? { sedeId: { in: sedeIds } } : {}) } },
    include: { solicitud: { select: { sedeId: true } } },
  });
  for (const i of sol) {
    const k = `${i.solicitud.sedeId}:${i.productoId}`;
    m.set(k, (m.get(k) ?? 0) + Number(i.cantidad));
  }
  return m;
}

export async function sugerenciasReposicion(sedeIds: string[] | null) {
  const [bajos, transito] = await Promise.all([
    prisma.stockProducto.findMany({
      where: { puntoPedido: { gt: 0 }, ...(sedeIds ? { sedeId: { in: sedeIds } } : {}) },
      include: { producto: { include: { categoria: true } }, sede: true },
      orderBy: [{ sede: { nombre: "asc" } }, { producto: { codigo: "asc" } }],
    }),
    enTransito(sedeIds),
  ]);
  return bajos
    .map((s) => {
      const pedido = transito.get(`${s.sedeId}:${s.productoId}`) ?? 0;
      const disponible = Number(s.cantidad) + pedido;
      const objetivo = s.objetivo ? Number(s.objetivo) : Number(s.puntoPedido) * 2;
      return { ...s, pedido, disponible, sugerida: Math.max(0, Math.ceil(objetivo - disponible)), bajoMinimo: Number(s.cantidad) < Number(s.minimo) };
    })
    .filter((s) => Number(s.cantidad) <= Number(s.puntoPedido) && s.sugerida > 0);
}

/** Lotes con saldo que vencen dentro de `dias` (incluye vencidos). */
export async function lotesPorVencer(sedeIds: string[] | null, dias = 60) {
  const limite = new Date(Date.now() + dias * 86_400_000);
  return prisma.stockLote.findMany({
    where: { cantidad: { gt: 0 }, lote: { vencimiento: { lte: limite } }, ...(sedeIds ? { sedeId: { in: sedeIds } } : {}) },
    include: { lote: true, producto: true, sede: true },
    orderBy: { lote: { vencimiento: "asc" } },
  });
}

export function rangoVencimiento(v: Date): "VENCIDO" | "30" | "60" | null {
  const d = (v.getTime() - Date.now()) / 86_400_000;
  if (d < 0) return "VENCIDO";
  if (d <= 30) return "30";
  if (d <= 60) return "60";
  return null;
}

export const etiquetaVencimiento = (v: Date) => {
  const r = rangoVencimiento(v);
  return r === "VENCIDO" ? `Vencido el ${fecha(v)}` : r ? `Vence en ≤ ${r} días (${fecha(v)})` : fecha(v);
};
