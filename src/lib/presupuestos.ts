// Presupuestos (PDF o imagen) de cada cotización, comparativa y justificación de Compras.
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { ErrorNegocio } from "./solicitudes";
import { tieneRol, type UsuarioSesion } from "./permisos";
import { MAX_ADJUNTO, MAX_ADJUNTO_TEXTO, TIPOS_PRESUPUESTO, borrarArchivo, guardarArchivo, nombreSeguro, tipoPorNombre } from "./uploads";

/** Estados en los que Compras puede cargar presupuestos y definir la comparativa (antes de la OC). */
export const ESTADOS_PRESUPUESTO = ["APROBADA", "COMPRA_CRITICA", "EN_COTIZACION", "ADJUDICADA"] as const;
const editable = (estado: string) => (ESTADOS_PRESUPUESTO as readonly string[]).includes(estado);

export const MOTIVOS_SIN_COMPARATIVA = [
  "Proveedor único o exclusivo",
  "Urgencia operativa",
  "Monto menor",
  "Contrato o precio acordado vigente",
  "Repuesto o servicio oficial de la marca",
  "Otro",
] as const;

function exigeCompras(u: UsuarioSesion) {
  if (!tieneRol(u, "COMPRAS", "ADMIN")) throw new ErrorNegocio("Sólo Compras gestiona los presupuestos.");
}

/**
 * ¿Hace falta comparar presupuestos? Si Compras lo definió, manda eso; si no, la regla general:
 * no Crítica y monto estimado por encima del umbral.
 */
export function comparativaExigida(
  s: { comparativaRequerida: boolean | null; prioridad: string; montoEstimado: unknown },
  umbral: number,
): boolean {
  if (s.comparativaRequerida !== null) return s.comparativaRequerida;
  return s.prioridad !== "CRITICA" && Number(s.montoEstimado) > umbral;
}

export type ModoComparativa = "AUTO" | "SI" | "NO";

export async function definirComparativa(
  u: UsuarioSesion,
  solicitudId: string,
  d: { modo: ModoComparativa; motivo: string; justificacion: string },
) {
  exigeCompras(u);
  const justificacion = d.justificacion.trim();
  const motivo = d.motivo.trim();
  if (d.modo === "NO") {
    if (!motivo) throw new ErrorNegocio("Indicá el motivo por el que no se comparan presupuestos.");
    if (!justificacion) throw new ErrorNegocio("Sin comparativa, la justificación es obligatoria.");
  }
  await prisma.$transaction(async (tx) => {
    const s = await tx.solicitud.findUniqueOrThrow({ where: { id: solicitudId } });
    if (!editable(s.estado)) throw new ErrorNegocio("Con la OC emitida la comparativa ya no se modifica.");
    const comparativaRequerida = d.modo === "AUTO" ? null : d.modo === "SI";
    await tx.solicitud.update({
      where: { id: solicitudId },
      data: { comparativaRequerida, motivoSinComparativa: d.modo === "NO" ? motivo : null, justificacionCompra: justificacion || null },
    });
    const txt = d.modo === "AUTO" ? "según el monto" : d.modo === "SI" ? "requiere comparativa" : `sin comparativa (${motivo})`;
    await auditar(tx, {
      entidad: "Solicitud", entidadId: solicitudId, usuarioId: u.id, accion: `Definió la comparativa de presupuestos: ${txt}`,
      detalle: justificacion ? { justificacion } : undefined,
    });
  });
}

/** Guarda un presupuesto (PDF o imagen) en una cotización. */
export async function adjuntarPresupuesto(u: UsuarioSesion, cotizacionId: string, file: File) {
  exigeCompras(u);
  if (!file.size) throw new ErrorNegocio("Elegí el archivo del presupuesto.");
  if (file.size > MAX_ADJUNTO) throw new ErrorNegocio(`El archivo supera los ${MAX_ADJUNTO_TEXTO}.`);
  const tipo = tipoPorNombre(file.name, file.type);
  if (!TIPOS_PRESUPUESTO.includes(tipo)) throw new ErrorNegocio("El presupuesto tiene que ser PDF o imagen (JPG, PNG, WEBP o HEIC).");
  const c = await prisma.cotizacion.findUniqueOrThrow({ where: { id: cotizacionId }, include: { solicitud: true, proveedor: true } });
  if (!editable(c.solicitud.estado) && c.estado !== "ELEGIDA") throw new ErrorNegocio("La solicitud ya no admite presupuestos.");
  const nombre = nombreSeguro(file.name);
  const ruta = await guardarArchivo("Cotizacion", c.id, nombre, Buffer.from(await file.arrayBuffer()), tipo);
  const a = await prisma.adjunto.create({ data: { entidad: "Cotizacion", entidadId: c.id, nombre, ruta, tipo, tamano: file.size, subidoPorId: u.id } });
  await auditar(prisma, {
    entidad: "Solicitud", entidadId: c.solicitudId, usuarioId: u.id, accion: `Cargó el presupuesto de ${c.proveedor.razonSocial} (${nombre})`,
    detalle: { adjuntoId: a.id, cotizacionId: c.id },
  });
  return a;
}

export async function quitarPresupuesto(u: UsuarioSesion, adjuntoId: string) {
  exigeCompras(u);
  const a = await prisma.adjunto.findUniqueOrThrow({ where: { id: adjuntoId } });
  if (a.entidad !== "Cotizacion") throw new ErrorNegocio("No es un presupuesto.");
  const c = await prisma.cotizacion.findUniqueOrThrow({ where: { id: a.entidadId }, include: { solicitud: true, proveedor: true } });
  if (!editable(c.solicitud.estado) || c.estado === "ELEGIDA") throw new ErrorNegocio("El presupuesto de la cotización elegida queda como respaldo y no se puede quitar.");
  await prisma.adjunto.delete({ where: { id: a.id } });
  await borrarArchivo(a.ruta);
  await auditar(prisma, {
    entidad: "Solicitud", entidadId: c.solicitudId, usuarioId: u.id, accion: `Quitó el presupuesto ${a.nombre} de ${c.proveedor.razonSocial}`,
  });
  return c.solicitudId;
}

/** Presupuestos agrupados por cotización. */
export async function presupuestosPorCotizacion(cotizacionIds: string[]) {
  const adj = cotizacionIds.length
    ? await prisma.adjunto.findMany({ where: { entidad: "Cotizacion", entidadId: { in: cotizacionIds } }, orderBy: { createdAt: "asc" } })
    : [];
  const m = new Map<string, typeof adj>();
  for (const a of adj) m.set(a.entidadId, [...(m.get(a.entidadId) ?? []), a]);
  return m;
}
