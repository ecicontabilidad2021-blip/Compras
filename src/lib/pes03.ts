// Controles del PES-03 sobre proveedores:
// - 6.2.1.2 evaluación periódica por el comité (semestral, RI-12 v4), con datos objetivos de desempeño.
// - 6.5.2.1 insumos y servicios críticos "duplicados": al menos dos proveedores aprobados por categoría crítica.
import { prisma } from "./db";
import { puntosNoConformidades, rangoPeriodo, ultimoPeriodoCerrado } from "./evaluacion";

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
  cotizaciones: number; // cotizaciones recibidas
  cotizacionesGanadas: number;
  sugerido: { calidad: number } | null; // criterio "Calidad" del desempeño RI-12 (0 a 2)
};

/** Desempeño del proveedor en los últimos `meses` meses, a partir de OC, recepciones y facturas. */
export async function desempenoProveedor(proveedorId: string, meses = MESES_EVALUACION): Promise<Desempeno> {
  return desempenoEnRango(proveedorId, new Date(Date.now() - meses * 30 * DIA), new Date(Date.now() + DIA));
}

/** Desempeño en un semestre ("2026-S1"): base objetiva de la evaluación de desempeño. */
export async function desempenoPeriodo(proveedorId: string, periodo: string): Promise<Desempeno> {
  const { desde, hasta } = rangoPeriodo(periodo);
  return desempenoEnRango(proveedorId, desde, hasta);
}

async function desempenoEnRango(proveedorId: string, desde: Date, hasta: Date): Promise<Desempeno> {
  const [ocs, facturas, cotizaciones] = await Promise.all([
    prisma.ordenCompra.findMany({
      where: { proveedorId, estado: { not: "ANULADA" }, emitidaEl: { gte: desde, lt: hasta } },
      include: { recepciones: { include: { items: true }, orderBy: { fecha: "asc" } } },
    }),
    prisma.factura.findMany({ where: { proveedorId, estadoPago: { not: "ANULADA" }, fecha: { gte: desde, lt: hasta } }, select: { estadoControl: true } }),
    prisma.cotizacion.findMany({ where: { proveedorId, estado: { in: ["RECIBIDA", "ELEGIDA", "DESCARTADA"] }, pedidaEl: { gte: desde, lt: hasta } }, select: { estado: true } }),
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
  const sugerido = entregas ? { calidad: puntosNoConformidades(noConformes) } : null;
  return {
    ocs: ocs.length, monto, entregas, aTiempo, pctATiempo, demoraPromedio: tarde ? atrasoTotal / tarde : null,
    unidadesRecibidas: recibidas, unidadesRechazadas: rechazadas, pctRechazo, noConformes,
    facturas: facturas.length, facturasConDiferencias: facturas.filter((f) => f.estadoControl !== "OK").length,
    cotizaciones: cotizaciones.length, cotizacionesGanadas: cotizaciones.filter((c) => c.estado === "ELEGIDA").length, sugerido,
  };
}

/**
 * Proveedores que tienen que tener la evaluación de desempeño del último semestre cerrado y no la tienen:
 * los aprobados, y los demás (salvo baja) que tuvieron órdenes de compra en ese semestre.
 */
export async function evaluacionesVencidas() {
  const periodo = ultimoPeriodoCerrado();
  const { desde, hasta } = rangoPeriodo(periodo);
  const provs = await prisma.proveedor.findMany({
    where: {
      evaluaciones: { none: { tipo: "DESEMPENO", periodo } },
      OR: [{ estado: "APROBADO" }, { estado: { not: "BAJA" }, ordenes: { some: { emitidaEl: { gte: desde, lt: hasta }, estado: { not: "ANULADA" } } } }],
    },
    include: { evaluaciones: { where: { tipo: "DESEMPENO" }, orderBy: { periodo: "desc" }, take: 1 } },
    orderBy: [{ esCritico: "desc" }, { razonSocial: "asc" }],
  });
  return provs.map((p) => ({
    id: p.id, razonSocial: p.razonSocial, estado: p.estado, periodo, critico: p.esCritico,
    ultima: p.evaluaciones[0]?.fecha ?? null, ultimoPeriodo: p.evaluaciones[0]?.periodo ?? null,
  }));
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
