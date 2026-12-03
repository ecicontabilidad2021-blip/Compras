// Datos para comparar las evaluaciones de los proveedores entre semestres (pantalla y Excel).
import { idsConHijas } from "./categorias";
import ExcelJS from "exceljs";
import type { Calificacion, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { CALIFICACION, CRITERIOS_DESEMPENO, CRITERIOS_INICIAL, periodoAnterior, ultimoPeriodoCerrado } from "./evaluacion";
import { cuitFmt, fecha } from "./format";

export type FilaComparativa = {
  id: string; razonSocial: string; cuit: string; critico: boolean; estado: string; rubros: string;
  inicial: { periodo: string; total: number | null; calificacion: Calificacion | null } | null;
  porPeriodo: Record<string, { total: number | null; calificacion: Calificacion | null } | undefined>;
  tendencia: "mejora" | "empeora" | "igual" | null;
};

export async function comparativa(filtro: { critico?: boolean; categoriaId?: string; semestres?: number }) {
  const where: Prisma.ProveedorWhereInput = {
    OR: [{ estado: { not: "BAJA" } }, { evaluaciones: { some: {} } }],
    ...(filtro.critico ? { esCritico: true } : {}),
    ...(filtro.categoriaId ? { categorias: { some: { id: { in: await idsConHijas(filtro.categoriaId) } } } } : {}),
  };
  const provs = await prisma.proveedor.findMany({ where, include: { categorias: { select: { nombre: true } }, evaluaciones: true }, orderBy: [{ esCritico: "desc" }, { razonSocial: "asc" }] });
  const set = new Set<string>([ultimoPeriodoCerrado()]);
  for (const p of provs) for (const e of p.evaluaciones) if (e.tipo === "DESEMPENO") set.add(e.periodo);
  let periodos = [...set].sort();
  // Se completan los semestres intermedios para que la comparación no saltee períodos.
  const lista: string[] = [periodos[periodos.length - 1]];
  while (lista.length < (filtro.semestres ?? 6) && lista[lista.length - 1] > periodos[0]) lista.push(periodoAnterior(lista[lista.length - 1]));
  periodos = lista.reverse();
  const orden: Calificacion[] = ["NO_APTO", "APTO_SEGUIMIENTO", "APTO", "EXCELENTE"];
  const filas: FilaComparativa[] = provs.map((p) => {
    const des = p.evaluaciones.filter((e) => e.tipo === "DESEMPENO").sort((a, b) => a.periodo.localeCompare(b.periodo));
    const ini = p.evaluaciones.filter((e) => e.tipo === "INICIAL").sort((a, b) => b.periodo.localeCompare(a.periodo))[0];
    const porPeriodo: FilaComparativa["porPeriodo"] = {};
    for (const e of des) porPeriodo[e.periodo] = { total: e.total, calificacion: e.calificacion };
    let tendencia: FilaComparativa["tendencia"] = null;
    if (des.length >= 2) {
      const [a, b] = des.slice(-2);
      const va = a.total ?? (a.calificacion ? orden.indexOf(a.calificacion) : null), vb = b.total ?? (b.calificacion ? orden.indexOf(b.calificacion) : null);
      if (va !== null && vb !== null) tendencia = vb > va ? "mejora" : vb < va ? "empeora" : "igual";
    }
    return {
      id: p.id, razonSocial: p.razonSocial, cuit: p.cuit, critico: p.esCritico, estado: p.estado, rubros: p.categorias.map((c) => c.nombre).join(", "),
      inicial: ini ? { periodo: ini.periodo, total: ini.total, calificacion: ini.calificacion } : null, porPeriodo, tendencia,
    };
  });
  const resumen = periodos.map((per) => {
    const c = { periodo: per, EXCELENTE: 0, APTO: 0, APTO_SEGUIMIENTO: 0, NO_APTO: 0, evaluados: 0 };
    for (const f of filas) {
      const x = f.porPeriodo[per];
      if (x?.calificacion) { c[x.calificacion]++; c.evaluados++; }
    }
    return c;
  });
  return { periodos, filas, resumen };
}

/** Excel con el histórico consolidado (una fila por proveedor y período) y el resumen por período. */
export async function comparativaExcel(empresa: string): Promise<Buffer> {
  const { periodos, filas, resumen } = await comparativa({ semestres: 40 });
  const evals = await prisma.evaluacionProveedor.findMany({ include: { proveedor: { include: { categorias: { select: { nombre: true } } } } }, orderBy: [{ periodo: "asc" }, { proveedor: { razonSocial: "asc" } }] });
  const wb = new ExcelJS.Workbook();
  wb.creator = empresa;
  const azul = (ws: ExcelJS.Worksheet, fila: number) => ws.getRow(fila).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0369A1" } }; c.alignment = { wrapText: true, vertical: "middle" }; });

  const r = wb.addWorksheet("Resumen por período");
  r.addRow([`${empresa} · Evaluación de desempeño de proveedores (RI-12)`]).font = { bold: true, size: 14 };
  r.addRow([`Generado el ${fecha(new Date())}`]);
  r.addRow([]);
  r.addRow(["Período", "Excelente", "Apto", "No apto", "Evaluados"]);
  azul(r, 4);
  for (const x of resumen) r.addRow([x.periodo, x.EXCELENTE, x.APTO, x.NO_APTO, x.evaluados]);
  r.columns.forEach((c, i) => (c.width = i ? 12 : 14));

  const m = wb.addWorksheet("Comparativa", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  m.addRow(["Proveedor", "CUIT", "Crítico", "Rubros", "Inicial (P)", "Calificación inicial", ...periodos.flatMap((p) => [`${p} total`, `${p} calificación`]), "Tendencia"]);
  azul(m, 1);
  for (const f of filas)
    m.addRow([
      f.razonSocial, cuitFmt(f.cuit), f.critico ? "Sí" : "No", f.rubros, f.inicial?.total ?? null, f.inicial?.calificacion ? CALIFICACION[f.inicial.calificacion] : null,
      ...periodos.flatMap((p) => [f.porPeriodo[p]?.total ?? null, f.porPeriodo[p]?.calificacion ? CALIFICACION[f.porPeriodo[p]!.calificacion!] : null]),
      f.tendencia === "mejora" ? "Mejora" : f.tendencia === "empeora" ? "Empeora" : f.tendencia === "igual" ? "Igual" : null,
    ]);
  m.columns.forEach((c, i) => (c.width = i === 0 ? 34 : i === 3 ? 30 : 13));

  const h = wb.addWorksheet("Histórico detallado", { views: [{ state: "frozen", ySplit: 1 }] });
  const crit = [...CRITERIOS_INICIAL.map((c) => ({ ...c, tipo: "INICIAL" })), ...CRITERIOS_DESEMPENO.map((c) => ({ ...c, tipo: "DESEMPENO" }))];
  h.addRow(["Período", "Tipo", "Proveedor", "CUIT", "Crítico", "Rubros", "Puntaje", "Calificación", ...crit.map((c) => `${c.tipo === "INICIAL" ? "Ini" : "Des"}: ${c.nombre}`), "Requiere visita", "Comité", "Observaciones", "Fecha"]);
  azul(h, 1);
  for (const e of evals) {
    const v = (e.criterios as Record<string, number> | null) ?? {};
    h.addRow([
      e.periodo, e.tipo === "INICIAL" ? "Inicial" : "Desempeño", e.proveedor.razonSocial, cuitFmt(e.proveedor.cuit), e.proveedor.esCritico ? "Sí" : "No",
      e.proveedor.categorias.map((c) => c.nombre).join(", "), e.total ?? (e.puntaje ? Number(e.puntaje) : null), e.calificacion ? CALIFICACION[e.calificacion] : null,
      ...crit.map((c) => (c.tipo === e.tipo ? v[c.clave] ?? null : null)),
      e.requiereVisita === null ? null : e.requiereVisita ? "Sí" : "No", e.comite, e.observaciones, fecha(e.fecha),
    ]);
  }
  h.columns.forEach((c, i) => (c.width = i === 2 ? 34 : i === 5 ? 30 : 12));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
