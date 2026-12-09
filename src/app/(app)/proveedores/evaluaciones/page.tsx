import Link from "next/link";
import { OpcionesCategoria } from "@/components/OpcionesCategoria";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader, Badge, Filtros, Empty } from "@/components/ui";
import { comparativa } from "@/lib/evaluacionDatos";
import { CALIFICACION, COLOR_CALIFICACION, RANGOS_DESEMPENO, ultimoPeriodoCerrado } from "@/lib/evaluacion";

const TENDENCIA = { mejora: { t: "▲ Mejora", c: "text-emerald-700" }, empeora: { t: "▼ Empeora", c: "text-red-700" }, igual: { t: "= Igual", c: "text-slate-500" } };

export default async function EvaluacionesProveedores({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireUsuario();
  const [{ periodos, filas, resumen }, categorias] = await Promise.all([
    comparativa({ critico: !!sp.critico, categoriaId: sp.categoria, semestres: Number(sp.semestres) || 6 }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
  ]);
  const cerrado = ultimoPeriodoCerrado();
  const faltan = filas.filter((f) => f.estado === "APROBADO" && !f.porPeriodo[cerrado]).length;
  return (
    <>
      <PageHeader
        title="Evaluación de proveedores por semestre"
        subtitle={`Desempeño según el RI-12 · ${RANGOS_DESEMPENO}`}
        actions={<div className="flex gap-2"><Link href="/proveedores" className="btn-secondary">Proveedores</Link><a href={`/ri12-pdf?${new URLSearchParams({ ...(sp.categoria ? { categoria: sp.categoria } : {}), ...(sp.critico ? { critico: "1" } : {}) })}`} target="_blank" rel="noopener" className="btn-secondary">RI-12 (PDF)</a><a href="/evaluaciones-excel" className="btn-primary">Descargar Excel</a></div>}
      />
      <Filtros limpiar="/proveedores/evaluaciones">
        <div><label className="label">Categoría</label>
          <select className="input" name="categoria" defaultValue={sp.categoria ?? ""}><option value="">Todas</option><OpcionesCategoria categorias={categorias} grupos /></select>
        </div>
        <div><label className="label">Semestres a mostrar</label>
          <select className="input" name="semestres" defaultValue={sp.semestres ?? "6"}>{["2", "4", "6", "10"].map((n) => <option key={n}>{n}</option>)}</select>
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="critico" value="1" defaultChecked={!!sp.critico} /> Sólo críticos</label>
      </Filtros>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <div className="card overflow-x-auto lg:col-span-2">
          <h2 className="h2 mb-2">Resumen por período</h2>
          <table className="tbl">
            <thead><tr><th>Período</th><th className="text-right">Excelente</th><th className="text-right">Apto</th><th className="text-right">No apto</th><th className="text-right">Evaluados</th></tr></thead>
            <tbody>{resumen.map((r) => <tr key={r.periodo}><td>{r.periodo}</td><td className="text-right">{r.EXCELENTE}</td><td className="text-right">{r.APTO}</td><td className="text-right">{r.NO_APTO}</td><td className="text-right font-semibold">{r.evaluados}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="card text-sm">
          <h2 className="h2 mb-2">Semestre a evaluar: {cerrado}</h2>
          {faltan ? <p><b>{faltan}</b> proveedor(es) aprobado(s) todavía no tienen la evaluación de desempeño de {cerrado}. <Link className="link" href="/proveedores?evaluar=1">Ver cuáles</Link>.</p> : <p>Todos los proveedores aprobados tienen la evaluación de {cerrado}.</p>}
          <p className="mt-2 text-xs text-slate-500">Cada evaluación se carga desde la ficha del proveedor, en «Evaluaciones del comité». La tendencia compara las dos últimas evaluaciones de desempeño.</p>
        </div>
      </div>

      {!filas.length ? <Empty>No hay proveedores con esos filtros.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead>
              <tr><th>Proveedor</th><th>Inicial</th>{periodos.map((p) => <th key={p} className="text-center">{p}</th>)}<th>Tendencia</th></tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id}>
                  <td><Link className="link font-medium" href={`/proveedores/${f.id}`}>{f.razonSocial}</Link>{f.critico && <Badge color="ml-1 bg-red-600 text-white">Crítico</Badge>}<div className="text-xs text-slate-500">{f.rubros}</div></td>
                  <td className="whitespace-nowrap text-xs">{f.inicial?.calificacion ? <>P {f.inicial.total} <Badge color={COLOR_CALIFICACION[f.inicial.calificacion]}>{CALIFICACION[f.inicial.calificacion]}</Badge></> : <span className="text-slate-400">—</span>}</td>
                  {periodos.map((p) => {
                    const x = f.porPeriodo[p];
                    return <td key={p} className="text-center">{x?.calificacion ? <Badge color={COLOR_CALIFICACION[x.calificacion]}>{x.total ?? ""} {CALIFICACION[x.calificacion]}</Badge> : <span className="text-slate-300">—</span>}</td>;
                  })}
                  <td className={`whitespace-nowrap text-xs font-semibold ${f.tendencia ? TENDENCIA[f.tendencia].c : ""}`}>{f.tendencia ? TENDENCIA[f.tendencia].t : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
