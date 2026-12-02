// Evaluación de proveedores según el RI-12 (versión 4): evaluación inicial (12 criterios, puntaje "P")
// y evaluación de desempeño semestral (4 criterios de 0 a 2). Los períodos son semestres: "2026-S1", "2026-S2".
import type { Calificacion } from "@prisma/client";

export type Opcion = { valor: number; texto: string };
export type Criterio = { clave: string; nombre: string; ayuda: string; opciones?: Opcion[]; max?: number };

const MB_MALO: Opcion[] = [{ valor: 3, texto: "Muy bueno" }, { valor: 2, texto: "Bueno" }, { valor: 1, texto: "Regular" }, { valor: 0, texto: "Malo" }];

export const CRITERIOS_INICIAL: Criterio[] = [
  { clave: "antiguedad", nombre: "Antigüedad", ayuda: "1 punto cada 5 años como proveedor de la organización", max: 20 },
  { clave: "sgc", nombre: "S.G.C.", ayuda: "Sistema de gestión de la calidad", opciones: [{ valor: 2, texto: "Certificado (copia vigente)" }, { valor: 1, texto: "Algunos requisitos implementados" }, { valor: 0, texto: "Sin SGC" }] },
  { clave: "calidad", nombre: "Calidad de producto", ayuda: "", opciones: MB_MALO },
  { clave: "disponibilidad", nombre: "Disponibilidad de producto", ayuda: "", opciones: [{ valor: 1, texto: "Inmediata" }, { valor: 0, texto: "Con demora" }] },
  { clave: "precio", nombre: "Precio", ayuda: "", opciones: MB_MALO },
  { clave: "condicionesPago", nombre: "Condiciones de pago", ayuda: "", opciones: MB_MALO },
  { clave: "actitud", nombre: "Actitud", ayuda: "", opciones: MB_MALO },
  { clave: "rapidez", nombre: "Rapidez de respuesta", ayuda: "", opciones: MB_MALO },
  { clave: "entrega", nombre: "Entrega a domicilio", ayuda: "", opciones: [{ valor: 3, texto: "Muy buena" }, { valor: 2, texto: "Buena" }, { valor: 1, texto: "Regular" }, { valor: 0, texto: "Ausente" }] },
  { clave: "experiencia", nombre: "Experiencia", ayuda: "En el rubro", opciones: [{ valor: 2, texto: "Gran experiencia" }, { valor: 1, texto: "Media" }, { valor: 0, texto: "Poca" }] },
  { clave: "instalaciones", nombre: "Instalaciones", ayuda: "", opciones: MB_MALO },
  { clave: "referencias", nombre: "Referencias", ayuda: "", opciones: MB_MALO },
];

export const CRITERIOS_DESEMPENO: Criterio[] = [
  { clave: "calidad", nombre: "Calidad", ayuda: "No conformidades del semestre", opciones: [{ valor: 2, texto: "Sin no conformidades" }, { valor: 1, texto: "1 o 2 no conformidades" }, { valor: 0, texto: "Más de 2 no conformidades" }] },
  { clave: "precio", nombre: "Precio", ayuda: "Comparativa de precios", opciones: [{ valor: 2, texto: "Cumple la comparativa" }, { valor: 1, texto: "No cumple, pero es único proveedor" }, { valor: 0, texto: "No cumple" }] },
  { clave: "condicionesPago", nombre: "Condiciones de pago", ayuda: "", opciones: [{ valor: 2, texto: "Muy buenas" }, { valor: 1, texto: "Adecuadas" }, { valor: 0, texto: "No adecuadas" }] },
  { clave: "actitud", nombre: "Actitud", ayuda: "", opciones: [{ valor: 2, texto: "Excelente / muy buena" }, { valor: 1, texto: "Buena" }, { valor: 0, texto: "Ineficiente" }] },
];

export const CALIFICACION: Record<Calificacion, string> = {
  EXCELENTE: "Excelente",
  APTO: "Apto",
  APTO_SEGUIMIENTO: "Apto con seguimiento",
  NO_APTO: "No apto",
};

export const COLOR_CALIFICACION: Record<Calificacion, string> = {
  EXCELENTE: "bg-emerald-100 text-emerald-800",
  APTO: "bg-sky-100 text-sky-800",
  APTO_SEGUIMIENTO: "bg-amber-100 text-amber-800",
  NO_APTO: "bg-red-100 text-red-800",
};

/** Evaluación inicial: Excelente P > 29 · Apto 15 a 29 · Apto con seguimiento 10 a 14 · No apto hasta 9. */
export function calificacionInicial(p: number): Calificacion {
  if (p >= 30) return "EXCELENTE";
  if (p >= 15) return "APTO";
  if (p >= 10) return "APTO_SEGUIMIENTO";
  return "NO_APTO";
}

/** Desempeño: Excelente 7 u 8 · Apto 5 o 6 · No apto hasta 4. */
export function calificacionDesempeno(t: number): Calificacion {
  if (t >= 7) return "EXCELENTE";
  if (t >= 5) return "APTO";
  return "NO_APTO";
}

export const RANGOS_INICIAL = "Excelente: 30 o más · Apto: 15 a 29 · Apto con seguimiento: 10 a 14 · No apto: 9 o menos";
export const RANGOS_DESEMPENO = "Excelente: 7 u 8 · Apto: 5 o 6 · No apto: 4 o menos";

export const antiguedadPuntos = (anioAlta: number | null | undefined, anio = new Date().getFullYear()) =>
  anioAlta && anioAlta <= anio ? Math.floor((anio - anioAlta) / 5) : 0;

// ---------------------------------------------------------------------------
// Períodos semestrales
// ---------------------------------------------------------------------------

const TZ_OFFSET = "-03:00";

export function periodoDe(d: Date): string {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit" }).format(d).split("-").map(Number);
  return `${y}-S${m <= 6 ? 1 : 2}`;
}

export function periodoValido(p: string): boolean {
  return /^\d{4}-S[12]$/.test(p);
}

export function periodoAnterior(p: string): string {
  const [y, s] = [Number(p.slice(0, 4)), p.slice(-1)];
  return s === "1" ? `${y - 1}-S2` : `${y}-S1`;
}

/** Desde (inclusive) y hasta (exclusive) del semestre. */
export function rangoPeriodo(p: string): { desde: Date; hasta: Date } {
  const y = Number(p.slice(0, 4));
  const s1 = p.endsWith("1");
  return {
    desde: new Date(`${y}-${s1 ? "01" : "07"}-01T00:00:00${TZ_OFFSET}`),
    hasta: new Date(s1 ? `${y}-07-01T00:00:00${TZ_OFFSET}` : `${y + 1}-01-01T00:00:00${TZ_OFFSET}`),
  };
}

/** Último semestre terminado: es el que tiene que estar evaluado. */
export function ultimoPeriodoCerrado(hoy = new Date()): string {
  return periodoAnterior(periodoDe(hoy));
}

export function etiquetaPeriodo(p: string): string {
  return `${p.endsWith("1") ? "1.er" : "2.º"} semestre ${p.slice(0, 4)}`;
}

/**
 * Suma los puntajes de los criterios; devuelve el primer error de validación si lo hay.
 * Con `tolerante` (evaluaciones históricas importadas) acepta hasta 3 puntos aunque la rúbrica diga menos,
 * y lista esos casos en `fueraDeRubrica` para avisar.
 */
export function sumar(criterios: Criterio[], valores: Record<string, number | null>, tolerante = false): { total: number; error?: string; fueraDeRubrica: string[] } {
  let total = 0;
  const fueraDeRubrica: string[] = [];
  for (const c of criterios) {
    const v = valores[c.clave];
    if (v === null || v === undefined) return { total, error: `Falta el puntaje de «${c.nombre}».`, fueraDeRubrica };
    if (!Number.isInteger(v)) return { total, error: `El puntaje de «${c.nombre}» tiene que ser un número entero.`, fueraDeRubrica };
    const max = c.opciones ? Math.max(...c.opciones.map((o) => o.valor)) : c.max ?? 99;
    if (v < 0 || v > (tolerante && c.opciones ? Math.max(max, 3) : max)) return { total, error: `«${c.nombre}» va de 0 a ${max}.`, fueraDeRubrica };
    if (v > max) fueraDeRubrica.push(`${c.nombre} ${v} (máximo ${max})`);
    total += v;
  }
  return { total, fueraDeRubrica };
}

export const puntosNoConformidades = (n: number) => (n === 0 ? 2 : n <= 2 ? 1 : 0);
