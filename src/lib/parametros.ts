import { cache } from "react";
import { prisma } from "./db";

export const PARAMETROS_DEFAULT: Record<string, { valor: string; descripcion: string; opciones?: Record<string, string> }> = {
  MODULO_FACTURACION: {
    valor: "NO",
    descripcion: "Módulo de facturas y pagos (control de 3 vías, tesorería)",
    opciones: { NO: "Desactivado: la compra termina en la recepción", SI: "Activado" },
  },
  MIN_COTIZACIONES: { valor: "2", descripcion: "Cotizaciones mínimas cuando el monto supera el umbral" },
  MONTO_MIN_COTIZACIONES: { valor: "500000", descripcion: "Monto (ARS) a partir del cual se exige el mínimo de cotizaciones" },
  TOLERANCIA_REAPROBACION: { valor: "10", descripcion: "% que puede superar la adjudicación al monto aprobado sin volver a aprobar" },
  TOLERANCIA_PRECIO_FACTURA: { valor: "1", descripcion: "% de diferencia de precio factura vs. OC que se acepta sin alerta" },
  HORAS_SLA_URGENTE: { valor: "24", descripcion: "Horas para resolver la aprobación de una solicitud Urgente" },
  PUNTO_VENTA_OC: { valor: "0001", descripcion: "Prefijo de numeración de órdenes de compra" },
  EMPRESA_NOMBRE: { valor: "ECI Emergencias Médicas", descripcion: "Nombre en la OC" },
  EMPRESA_CUIT: { valor: "30-00000000-0", descripcion: "CUIT de la empresa en la OC" },
  EMPRESA_DOMICILIO: { valor: "Mendoza, Argentina", descripcion: "Domicilio en la OC" },
  RI12_VERSION: { valor: "4", descripcion: "Versión vigente del registro RI-12 (Evaluación de proveedores)" },
  RI12_FECHA_VERSION: { valor: "29/09/2020", descripcion: "Fecha de la versión vigente del RI-12 (dd/mm/aaaa)" },
};

export async function getParametro(clave: string): Promise<string> {
  const p = await prisma.parametro.findUnique({ where: { clave } });
  return p?.valor ?? PARAMETROS_DEFAULT[clave]?.valor ?? "";
}

/**
 * Interruptor del módulo de facturas y pagos. Apagado, se ocultan menús, pantallas,
 * alertas, reportes y etapas del dashboard ligados a facturas; el código y los datos quedan.
 */
export const facturacionActiva = cache(async (): Promise<boolean> => (await getParametro("MODULO_FACTURACION")) === "SI");

export async function getParametroNum(clave: string): Promise<number> {
  return Number(await getParametro(clave)) || 0;
}

/** Tipo de cambio vigente (el último cargado hasta hoy). */
export async function tipoCambioVigente(): Promise<number | null> {
  const tc = await prisma.tipoCambio.findFirst({ where: { fecha: { lte: new Date() } }, orderBy: { fecha: "desc" } });
  return tc ? Number(tc.valor) : null;
}
