// Reglas de negocio de la solicitud de compra y su circuito de aprobación.
import type { Aprobacion, Prisma, Rol, Decision } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { notificar, usuariosConRol } from "./notificaciones";
import { numeroSolicitud } from "./secuencia";
import { tipoCambioVigente } from "./parametros";
import type { UsuarioSesion } from "./permisos";
import { ROLES_SOLICITANTES, rolesQueDeciden, tieneRol } from "./permisos";
import { GERENCIA_AREA, ROL } from "./labels";

type Tx = Prisma.TransactionClient;

export class ErrorNegocio extends Error {}

export const ESTADOS_CANCELABLES = [
  "BORRADOR", "EN_APROBACION", "OBSERVADA", "APROBADA", "COMPRA_CRITICA", "EN_COTIZACION", "ADJUDICADA",
] as const;

// ---------------------------------------------------------------------------
// Alta y edición
// ---------------------------------------------------------------------------

export type ItemInput = {
  productoId?: string | null;
  /** Obligatoria en los ítems genéricos (sin producto); en los de catálogo se toma del producto. */
  categoriaId?: string | null;
  descripcion: string;
  detalle?: string | null;
  cantidad: number;
  unidadMedida: string;
  precioEstimado?: number | null;
  moneda: "ARS" | "USD";
};

export type SolicitudInput = {
  sedeId: string;
  unidadId?: string | null;
  areaId: string;
  centroCostoId: string;
  prioridad: "NORMAL" | "URGENTE" | "CRITICA";
  origen: "PROGRAMADA" | "NECESIDAD_ACTUAL";
  justificacion: string;
  motivoCritico?: string | null;
  fechaNecesaria?: Date | null;
  items: ItemInput[];
};

function validarInput(d: SolicitudInput) {
  if (!d.items.length) throw new ErrorNegocio("Cargá al menos un ítem.");
  for (const it of d.items) {
    if (!it.descripcion.trim()) throw new ErrorNegocio("Todos los ítems necesitan descripción.");
    if (!(it.cantidad > 0)) throw new ErrorNegocio(`La cantidad de "${it.descripcion}" tiene que ser mayor a cero.`);
    if (!it.productoId && !it.categoriaId)
      throw new ErrorNegocio(`"${it.descripcion}" es un ítem genérico (fuera de catálogo): elegí su categoría.`);
    if (!it.productoId && !it.unidadMedida?.trim())
      throw new ErrorNegocio(`"${it.descripcion}": indicá la unidad de medida.`);
  }
  if (!d.justificacion.trim()) throw new ErrorNegocio("La justificación es obligatoria.");
}

async function montoEnPesos(items: ItemInput[]): Promise<{ monto: number; tc: number | null }> {
  const usaUsd = items.some((i) => i.moneda === "USD" && i.precioEstimado);
  const tc = usaUsd ? await tipoCambioVigente() : null;
  if (usaUsd && !tc) throw new ErrorNegocio("No hay tipo de cambio cargado para convertir los precios en dólares.");
  const monto = items.reduce(
    (acc, i) => acc + i.cantidad * (i.precioEstimado ?? 0) * (i.moneda === "USD" ? tc! : 1),
    0,
  );
  return { monto: Math.round(monto * 100) / 100, tc };
}

export async function guardarSolicitud(u: UsuarioSesion, d: SolicitudInput, id?: string): Promise<string> {
  validarInput(d);
  if (!tieneRol(u, ...ROLES_SOLICITANTES)) throw new ErrorNegocio("Sólo las jefaturas y las gerencias emiten solicitudes.");
  const { monto, tc } = await montoEnPesos(d.items);
  const idsProd = d.items.map((i) => i.productoId).filter(Boolean) as string[];
  const prods = new Map((await prisma.producto.findMany({ where: { id: { in: idsProd } }, select: { id: true, categoriaId: true } })).map((p) => [p.id, p]));
  if (prods.size !== new Set(idsProd).size) throw new ErrorNegocio("Hay un producto que ya no existe en el catálogo.");
  const idsCat = d.items.filter((i) => !i.productoId).map((i) => i.categoriaId!);
  if (idsCat.length && (await prisma.categoria.count({ where: { id: { in: [...new Set(idsCat)] } } })) !== new Set(idsCat).size)
    throw new ErrorNegocio("Hay una categoría inexistente.");
  return prisma.$transaction(async (tx) => {
    const data = {
      sedeId: d.sedeId,
      unidadId: d.unidadId || null,
      areaId: d.areaId,
      centroCostoId: d.centroCostoId,
      prioridad: d.prioridad,
      origen: d.origen,
      justificacion: d.justificacion.trim(),
      motivoCritico: d.motivoCritico?.trim() || null,
      fechaNecesaria: d.fechaNecesaria ?? null,
      montoEstimado: monto,
      tipoCambio: tc,
    };
    const items = d.items.map((i) => ({
      productoId: i.productoId || null,
      categoriaId: i.productoId ? prods.get(i.productoId)!.categoriaId : i.categoriaId!,
      descripcion: i.descripcion.trim(),
      detalle: i.detalle?.trim() || null,
      cantidad: i.cantidad,
      unidadMedida: i.unidadMedida || "unidad",
      precioEstimado: i.precioEstimado ?? null,
      moneda: i.moneda,
    }));
    if (id) {
      const s = await tx.solicitud.findUniqueOrThrow({ where: { id } });
      if (s.solicitanteId !== u.id) throw new ErrorNegocio("Sólo quien creó la solicitud puede editarla.");
      if (s.estado !== "BORRADOR" && s.estado !== "OBSERVADA")
        throw new ErrorNegocio("Sólo se editan solicitudes en borrador u observadas.");
      await tx.solicitudItem.deleteMany({ where: { solicitudId: id } });
      await tx.solicitud.update({ where: { id }, data: { ...data, items: { create: items } } });
      await auditar(tx, { entidad: "Solicitud", entidadId: id, usuarioId: u.id, accion: "Editó la solicitud", detalle: { montoEstimado: monto } });
      return id;
    }
    const numero = await numeroSolicitud(tx);
    const s = await tx.solicitud.create({ data: { ...data, numero, solicitanteId: u.id, items: { create: items } } });
    await auditar(tx, { entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: "Creó la solicitud", estadoNuevo: "BORRADOR" });
    return s.id;
  });
}

// ---------------------------------------------------------------------------
// Circuito de aprobación
// ---------------------------------------------------------------------------

/**
 * Arma los niveles de aprobación según las reglas activas:
 * aplica la regla si montoDesde < monto <= montoHasta (montoDesde 0 = siempre)
 * y, si tiene categoría, si algún ítem es de esa categoría.
 */
export async function armarCircuito(tx: Tx, solicitudId: string, monto: number, opts: { ronda: number; esPosterior: boolean }) {
  const s = await tx.solicitud.findUniqueOrThrow({
    where: { id: solicitudId },
    include: { area: { include: { padre: true } }, centroCosto: true, items: { include: { producto: true } } },
  });
  const categorias = new Set(s.items.map((i) => i.producto?.categoriaId ?? i.categoriaId).filter(Boolean) as string[]);
  const reglas = await tx.reglaAprobacion.findMany({ where: { activa: true }, orderBy: { nivel: "asc" } });
  const aplican = reglas.filter((r) => {
    const desde = Number(r.montoDesde);
    const hasta = r.montoHasta === null ? Infinity : Number(r.montoHasta);
    const enRango = (desde === 0 || monto > desde) && monto <= hasta;
    const enCategoria = !r.categoriaId || categorias.has(r.categoriaId);
    return enRango && enCategoria;
  });
  if (!aplican.length) throw new ErrorNegocio("No hay reglas de aprobación configuradas para este monto.");

  // Gerencia de la que depende el área (un sector usa la de su área): reemplaza al gerente de operaciones
  // en las reglas y como reemplazo del jefe.
  const gerencia: Rol = s.area.padre?.gerencia ?? s.area.gerencia;
  const creadas: Aprobacion[] = [];
  for (const r of aplican) {
    let roles: Rol[] = r.roles;
    let aprobadorId: string | null = null;
    let nombre = r.nombre;
    if (roles.includes("GERENTE_OPERACIONES") && gerencia !== "GERENTE_OPERACIONES") {
      // Si otro nivel que también aplica ya incluye a esa gerencia (p. ej. Dirección o GAF arriba de $2.000.000), no se repite.
      if (aplican.some((o) => o !== r && o.roles.includes(gerencia))) continue;
      roles = roles.map((x) => (x === "GERENTE_OPERACIONES" ? gerencia : x));
      nombre = `${r.nombre} (el área depende de ${GERENCIA_AREA[gerencia]})`;
    }
    if (roles.includes("RESPONSABLE_CC")) {
      const resp = s.centroCosto.responsableId;
      if (resp && resp !== s.solicitanteId) {
        aprobadorId = resp;
      } else {
        // Sin responsable cargado, o el responsable es quien pide: aprueba administración y finanzas (o Dirección).
        roles = ["GERENTE_AF", "DIRECCION"];
        nombre = `${r.nombre} (${resp ? "reemplazo" : "sin responsable cargado"}: GAF o Dirección)`;
      }
    } else if (roles.includes("JEFE_AREA")) {
      // Jefe del sector; si no tiene (o es quien pide), el jefe del área de la que forma parte.
      const jefe = [s.area.jefeId, s.area.padre?.jefeId].find((j) => j && j !== s.solicitanteId);
      if (jefe) {
        aprobadorId = jefe;
      } else {
        // El jefe es el propio solicitante (o no hay jefe): aprueba la gerencia de la que depende el área,
        // salvo que esa gerencia ya apruebe en otro nivel que también aplica (Dirección o GAF arriba de $2.000.000).
        if (gerencia !== "GERENTE_OPERACIONES" && aplican.some((o) => o !== r && o.roles.includes(gerencia))) continue;
        roles = [gerencia];
        nombre = `${r.nombre} (reemplazo: ${ROL[gerencia].toLowerCase()})`;
      }
    }
    // Nadie aprueba dos veces la misma solicitud: si este nivel lo decidiría exactamente la misma persona
    // o el mismo grupo que un nivel anterior (p. ej. el gerente de operaciones que ya reemplazó al jefe de área), se omite.
    const mismo = creadas.some((c) =>
      aprobadorId ? c.aprobadorId === aprobadorId : !c.aprobadorId && c.roles.length === roles.length && roles.every((x) => c.roles.includes(x)),
    );
    if (mismo) continue;
    creadas.push(
      await tx.aprobacion.create({
        data: { solicitudId, reglaId: r.id, nivel: r.nivel, nombre, roles, aprobadorId, ronda: opts.ronda, esPosterior: opts.esPosterior },
      }),
    );
  }
  return creadas;
}

/** Usuarios que pueden decidir una aprobación (nunca el solicitante). */
export async function aprobadoresDe(tx: Tx | typeof prisma, a: { aprobadorId: string | null; roles: Rol[]; esPosterior?: boolean }, solicitanteId: string) {
  if (a.aprobadorId) return [a.aprobadorId];
  const ids = await usuariosConRol(tx, rolesQueDeciden(a.roles, a.esPosterior));
  return ids.filter((id) => id !== solicitanteId);
}

export function puedeDecidir(u: UsuarioSesion, a: { aprobadorId: string | null; roles: Rol[]; decision: Decision; esPosterior?: boolean }, solicitanteId: string) {
  if (a.decision !== "PENDIENTE") return false;
  // El responsable de compras controla todo el proceso: decide cualquier nivel (también los asignados a una persona),
  // sus propias solicitudes y la ratificación de las compras críticas. Queda registrado en la auditoría.
  if (u.roles.some((r) => r.rol === "COMPRAS")) return true;
  if (u.id === solicitanteId) return false;
  if (a.aprobadorId) return a.aprobadorId === u.id;
  const roles = rolesQueDeciden(a.roles, a.esPosterior);
  return u.roles.some((r) => roles.includes(r.rol));
}

/** Aprobaciones pendientes del nivel en curso (el menor nivel pendiente de la ronda). */
export function nivelEnCurso<T extends { decision: Decision; nivel: number; ronda: number; esPosterior: boolean }>(
  aprobaciones: T[],
  esPosterior: boolean,
): T[] {
  const ronda = Math.max(0, ...aprobaciones.filter((a) => a.esPosterior === esPosterior).map((a) => a.ronda));
  const pend = aprobaciones.filter((a) => a.esPosterior === esPosterior && a.ronda === ronda && a.decision === "PENDIENTE");
  if (!pend.length) return [];
  const min = Math.min(...pend.map((a) => a.nivel));
  return pend.filter((a) => a.nivel === min);
}

async function notificarNivel(tx: Tx, solicitudId: string, esPosterior: boolean) {
  const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId }, include: { aprobaciones: true } });
  const nivel = nivelEnCurso(s.aprobaciones, esPosterior);
  const ids = (await Promise.all(nivel.map((a) => aprobadoresDe(tx, a, s.solicitanteId)))).flat();
  const urg = s.prioridad === "URGENTE" ? "URGENTE: " : s.prioridad === "CRITICA" ? "CRÍTICA: " : "";
  await notificar(
    tx,
    ids,
    `${urg}${s.numero} requiere tu ${esPosterior ? "ratificación" : "aprobación"}`,
    `La solicitud ${s.numero} espera tu decisión (nivel ${nivel[0]?.nivel ?? "-"}).`,
    `/solicitudes/${s.id}`,
  );
}

export async function enviarSolicitud(u: UsuarioSesion, id: string) {
  await prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id }, include: { items: true, aprobaciones: true } });
    if (s.solicitanteId !== u.id) throw new ErrorNegocio("Sólo quien creó la solicitud puede enviarla.");
    if (s.estado !== "BORRADOR" && s.estado !== "OBSERVADA") throw new ErrorNegocio("La solicitud ya fue enviada.");
    if (!s.items.length) throw new ErrorNegocio("La solicitud no tiene ítems.");
    const monto = Number(s.montoEstimado);
    const ronda = Math.max(0, ...s.aprobaciones.map((a) => a.ronda)) + 1;

    if (s.prioridad === "CRITICA") {
      if (!s.motivoCritico) throw new ErrorNegocio("Una compra Crítica necesita el motivo.");
      if (!s.unidadId) throw new ErrorNegocio("Una compra Crítica necesita la unidad móvil afectada.");
      await armarCircuito(tx, id, monto, { ronda, esPosterior: true });
      await tx.solicitud.update({
        where: { id },
        data: { estado: "COMPRA_CRITICA", estadoPosterior: "PENDIENTE", enviadaEl: new Date(), montoAprobado: s.montoEstimado },
      });
      await auditar(tx, {
        entidad: "Solicitud", entidadId: id, usuarioId: u.id, accion: "Envió como compra Crítica (aprobación posterior)",
        estadoAnterior: s.estado, estadoNuevo: "COMPRA_CRITICA", detalle: { motivo: s.motivoCritico },
      });
      const compras = await usuariosConRol(tx, ["COMPRAS"]);
      await notificar(tx, compras, `CRÍTICA: ${s.numero} para comprar ya`, `Unidad fuera de servicio. Motivo: ${s.motivoCritico}`, `/solicitudes/${id}`);
      await notificarNivel(tx, id, true);
      return;
    }

    await armarCircuito(tx, id, monto, { ronda, esPosterior: false });
    await tx.solicitud.update({ where: { id }, data: { estado: "EN_APROBACION", enviadaEl: new Date() } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: id, usuarioId: u.id, accion: s.estado === "OBSERVADA" ? "Reenvió la solicitud corregida" : "Envió la solicitud a aprobación",
      estadoAnterior: s.estado, estadoNuevo: "EN_APROBACION", detalle: { montoEstimado: monto, ronda },
    });
    await notificarNivel(tx, id, false);
  });
}

export async function decidirAprobacion(u: UsuarioSesion, aprobacionId: string, decision: "APROBADA" | "OBSERVADA" | "RECHAZADA", comentario: string) {
  if (decision !== "APROBADA" && !comentario.trim()) throw new ErrorNegocio("Para observar o rechazar tenés que dejar un comentario.");
  await prisma.$transaction(async (tx) => {
    const a = await tx.aprobacion.findUniqueOrThrow({ where: { id: aprobacionId }, include: { solicitud: { include: { aprobaciones: true, cotizaciones: true } } } });
    const s = a.solicitud;
    if (!puedeDecidir(u, a, s.solicitanteId)) throw new ErrorNegocio("No te corresponde decidir este nivel.");
    const enCurso = nivelEnCurso(s.aprobaciones, a.esPosterior);
    if (!enCurso.some((x) => x.id === a.id)) throw new ErrorNegocio("Este nivel todavía no está en curso.");
    if (!a.esPosterior && s.estado !== "EN_APROBACION") throw new ErrorNegocio("La solicitud no está en aprobación.");

    if (s.solicitanteId === u.id) {
      await auditar(tx, { entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: `Decidió su propia solicitud como Responsable de compras (nivel ${a.nivel}${a.esPosterior ? ", ratificación de compra crítica" : ""})` });
    } else if (a.aprobadorId && a.aprobadorId !== u.id) {
      const asignado = await tx.usuario.findUnique({ where: { id: a.aprobadorId }, select: { nombre: true } });
      await auditar(tx, { entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: `Decidió el nivel ${a.nivel} (${a.nombre}) en lugar de ${asignado?.nombre ?? "el aprobador asignado"}` });
    }
    await tx.aprobacion.update({ where: { id: a.id }, data: { decision, comentario: comentario.trim() || null, decididaEl: new Date(), aprobadorId: u.id } });
    const url = `/solicitudes/${s.id}`;

    if (a.esPosterior) {
      if (decision === "APROBADA") {
        const quedan = s.aprobaciones.some((x) => x.esPosterior && x.ronda === a.ronda && x.decision === "PENDIENTE" && x.id !== a.id);
        await auditar(tx, { entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: `Ratificó la compra Crítica (nivel ${a.nivel})`, detalle: { comentario } });
        if (quedan) {
          await notificarNivel(tx, s.id, true);
        } else {
          await tx.solicitud.update({ where: { id: s.id }, data: { estadoPosterior: "RATIFICADA" } });
          await notificar(tx, [s.solicitanteId], `${s.numero} ratificada`, "La compra Crítica fue ratificada.", url);
        }
      } else {
        await tx.aprobacion.deleteMany({ where: { solicitudId: s.id, esPosterior: true, ronda: a.ronda, decision: "PENDIENTE" } });
        await tx.solicitud.update({ where: { id: s.id }, data: { estadoPosterior: "OBJETADA" } });
        await auditar(tx, { entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: "Objetó la compra Crítica", detalle: { comentario } });
        const gaf = await usuariosConRol(tx, ["GERENTE_AF", "COMPRAS"]);
        await notificar(tx, [...gaf, s.solicitanteId], `${s.numero}: compra Crítica objetada`, `Motivo: ${comentario}`, url);
      }
      return;
    }

    if (decision === "APROBADA") {
      const quedan = s.aprobaciones.some((x) => !x.esPosterior && x.ronda === a.ronda && x.decision === "PENDIENTE" && x.id !== a.id);
      if (quedan) {
        await auditar(tx, { entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: `Aprobó el nivel ${a.nivel} (${a.nombre})`, detalle: { comentario } });
        await notificarNivel(tx, s.id, false);
        return;
      }
      // Si ya hay una cotización elegida, es una reaprobación por mayor monto: vuelve a Adjudicada.
      const reaprobacion = s.cotizaciones.some((c) => c.estado === "ELEGIDA");
      const nuevo = reaprobacion ? "ADJUDICADA" : "APROBADA";
      await tx.solicitud.update({ where: { id: s.id }, data: { estado: nuevo, aprobadaEl: new Date(), montoAprobado: s.montoEstimado } });
      await auditar(tx, {
        entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: `Aprobó el último nivel (${a.nombre})`,
        estadoAnterior: s.estado, estadoNuevo: nuevo, detalle: { comentario },
      });
      const compras = await usuariosConRol(tx, ["COMPRAS"]);
      await notificar(tx, [s.solicitanteId], `${s.numero} aprobada`, "Tu solicitud fue aprobada y pasa a Compras.", url);
      await notificar(tx, compras, `${s.numero} lista para ${reaprobacion ? "emitir OC" : "cotizar"}`, "Solicitud aprobada.", url);
      return;
    }

    // Observada o rechazada: se cierran los niveles pendientes de la ronda.
    await tx.aprobacion.deleteMany({ where: { solicitudId: s.id, esPosterior: false, ronda: a.ronda, decision: "PENDIENTE" } });
    await tx.solicitud.update({ where: { id: s.id }, data: { estado: decision } });
    await auditar(tx, {
      entidad: "Solicitud", entidadId: s.id, usuarioId: u.id, accion: decision === "OBSERVADA" ? "Observó la solicitud" : "Rechazó la solicitud",
      estadoAnterior: s.estado, estadoNuevo: decision, detalle: { comentario },
    });
    await notificar(tx, [s.solicitanteId], `${s.numero} ${decision === "OBSERVADA" ? "observada" : "rechazada"}`, comentario, url);
  });
}

export async function cancelarSolicitud(u: UsuarioSesion, id: string, motivo: string) {
  if (!motivo.trim()) throw new ErrorNegocio("Indicá el motivo de la cancelación.");
  await prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id }, include: { ordenes: { where: { estado: { not: "ANULADA" } } } } });
    if (s.solicitanteId !== u.id && !tieneRol(u, "COMPRAS", "ADMIN")) throw new ErrorNegocio("No podés cancelar esta solicitud.");
    if (!(ESTADOS_CANCELABLES as readonly string[]).includes(s.estado) || s.ordenes.length)
      throw new ErrorNegocio("Sólo se cancela antes de emitir la orden de compra.");
    await tx.aprobacion.deleteMany({ where: { solicitudId: id, decision: "PENDIENTE" } });
    await tx.solicitud.update({ where: { id }, data: { estado: "CANCELADA" } });
    await auditar(tx, { entidad: "Solicitud", entidadId: id, usuarioId: u.id, accion: "Canceló la solicitud", estadoAnterior: s.estado, estadoNuevo: "CANCELADA", detalle: { motivo } });
    if (s.solicitanteId !== u.id) await notificar(tx, [s.solicitanteId], `${s.numero} cancelada`, motivo, `/solicitudes/${id}`);
  });
}

export async function comentar(u: UsuarioSesion, entidad: string, entidadId: string, texto: string) {
  if (!texto.trim()) return;
  await prisma.comentario.create({ data: { entidad, entidadId, autorId: u.id, texto: texto.trim() } });
}
