// Controles del PES-03 sobre proveedores:
// - 6.2.1.2 evaluación anual por el comité, con datos objetivos de desempeño (RI-12 "Validación de compras").
// - 6.5.2.1 insumos y servicios críticos "duplicados": al menos dos proveedores aprobados por categoría crítica.
import { prisma } from "./db";

const DIA = 86_400_000;
export const MESES_EVALUACION = 12;

export type Desempeno = {
  ocs: number;
  monto: number;
  entregas: number;
  aTiempo: number;
  pctATiempo: number | null;
  demoraPromedio: number | null; // días de atraso promedio de las entregas tarde
  unidadesRecibidas: number;
  unidadesRechazadas: number;
  pctRechazo: number | null;
  noConformes: number; // renglones recibidos con estado distinto de conforme
  facturas: number;
  facturasConDiferencias: number;
  sugerido: { plazos: number; calidad: number } | null;
};

/** Desempeño del proveedor en los últimos `meses` meses, a partir de OC, recepciones y facturas. */
export async function desempenoProveedor(proveedorId: string, meses = MESES_EVALUACION): Promise<Desempeno> {
  const desde = new Date(Date.now() - meses * 30 * DIA);
  const [ocs, facturas] = await Promise.all([
    prisma.ordenCompra.findMany({
      where: { proveedorId, estado: { not: "ANULADA" }, emitidaEl: { gte: desde } },
      include: { recepciones: { include: { items: true }, orderBy: { fecha: "asc" } } },
    }),
    prisma.factura.findMany({ where: { proveedorId, estadoPago: { not: "ANULADA" }, fecha: { gte: desde } }, select: { estadoControl: true } }),
  ]);
  let entregas = 0, aTiempo = 0, atrasoTotal = 0, tarde = 0, recibidas = 0, rechazadas = 0, noConformes = 0, monto = 0;
  for (const oc of ocs) {
    monto += Number(oc.total) * (oc.tipoCambio ? Number(oc.tipoCambio) : 1);
    const limite = oc.plazoEntregaDias !== null ? oc.emitidaEl.getTime() + (oc.plazoEntregaDias + 1) * DIA : null;
    for (const r of oc.recepciones) {
      entregas++;
      if (limite === null || r.fecha.getTime() <= limite) aTiempo++;
      else { tarde++; atrasoTotal += (r.fecha.getTime() - limite) / DIA + 1; }
      for (const i of r.items) {
        recibidas += Number(i.cantidadRecibida);
        rechazadas += Number(i.cantidadRechazada);
        if (i.estadoProducto !== "CONFORME") noConformes++;
      }
    }
  }
  const pctATiempo = entregas ? (aTiempo / entregas) * 100 : null;
  const totalU = recibidas + rechazadas;
  const pctRechazo = totalU ? (rechazadas / totalU) * 100 : null;
  // Escala orientativa 1–5 para el comité (no reemplaza su criterio).
  const escala = (v: number, cortes: [number, number, number, number], mayorEsMejor: boolean) => {
    const [a, b, c, d] = cortes;
    if (mayorEsMejor) return v >= a ? 5 : v >= b ? 4 : v >= c ? 3 : v >= d ? 2 : 1;
    return v <= a ? 5 : v <= b ? 4 : v <= c ? 3 : v <= d ? 2 : 1;
  };
  const sugerido = entregas
    ? { plazos: escala(pctATiempo!, [95, 85, 70, 50], true), calidad: Math.max(1, escala(pctRechazo ?? 0, [0.5, 2, 5, 10], false) - (noConformes > 2 ? 1 : 0)) }
    : null;
  return {
    ocs: ocs.length, monto, entregas, aTiempo, pctATiempo, demoraPromedio: tarde ? atrasoTotal / tarde : null,
    unidadesRecibidas: recibidas, unidadesRechazadas: rechazadas, pctRechazo, noConformes,
    facturas: facturas.length, facturasConDiferencias: facturas.filter((f) => f.estadoControl !== "OK").length, sugerido,
  };
}

/** Proveedores aprobados (o potenciales con compras en el año) sin evaluación del comité en los últimos 12 meses. */
export async function evaluacionesVencidas() {
  const limite = new Date(Date.now() - MESES_EVALUACION * 30 * DIA);
  const provs = await prisma.proveedor.findMany({
    where: {
      OR: [{ estado: "APROBADO" }, { estado: "POTENCIAL", ordenes: { some: { emitidaEl: { gte: limite }, estado: { not: "ANULADA" } } } }],
    },
    include: { evaluaciones: { orderBy: { fecha: "desc" }, take: 1 }, categorias: { select: { esCritica: true } } },
    orderBy: { razonSocial: "asc" },
  });
  return provs
    .filter((p) => !p.evaluaciones[0] || p.evaluaciones[0].fecha < limite)
    .map((p) => ({ id: p.id, razonSocial: p.razonSocial, estado: p.estado, ultima: p.evaluaciones[0]?.fecha ?? null, critico: p.categorias.some((c) => c.esCritica) }));
}

/** Categorías críticas con menos de dos proveedores aprobados (PES-03 6.5.2.1). */
export async function criticasSinRespaldo() {
  const cats = await prisma.categoria.findMany({
    where: { esCritica: true },
    include: { proveedores: { where: { estado: "APROBADO" }, select: { id: true, razonSocial: true } } },
    orderBy: { nombre: "asc" },
  });
  return cats.filter((c) => c.proveedores.length < 2).map((c) => ({ id: c.id, nombre: c.nombre, aprobados: c.proveedores }));
}
