import { redirect } from "next/navigation";
import { requireUsuario, sedesVisibles } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isoDate } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { filtroDesde, puedeVerAnalitica, reportesDisponibles } from "@/lib/analitica";

export default async function Reportes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  if (!puedeVerAnalitica(u)) redirect("/");
  const f = filtroDesde(u, sp);
  const visibles = sedesVisibles(u);
  const sedes = await prisma.sede.findMany({ where: visibles ? { id: { in: visibles } } : {}, orderBy: { nombre: "asc" } });
  const qs = (formato: string) => new URLSearchParams({ desde: isoDate(f.desde), hasta: isoDate(f.hasta), ...(sp.sede ? { sede: sp.sede } : {}), formato }).toString();
  return (
    <>
      <PageHeader title="Reportes" subtitle="Elegí el período y la sede, y descargá cada reporte en Excel (con filtros y totales) o en PDF para imprimir." />
      <form className="card mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm"><span className="label">Desde</span><input type="date" name="desde" defaultValue={isoDate(f.desde)} className="input w-auto" /></label>
        <label className="text-sm"><span className="label">Hasta</span><input type="date" name="hasta" defaultValue={isoDate(f.hasta)} className="input w-auto" /></label>
        <label className="text-sm"><span className="label">Sede</span>
          <select name="sede" defaultValue={sp.sede ?? ""} className="input w-auto">
            <option value="">{visibles ? "Mis sedes" : "Todas las sedes"}</option>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <button className="btn-primary">Aplicar</button>
      </form>
      <div className="grid gap-3 md:grid-cols-2">
        {(await reportesDisponibles()).map(([k, r]) => (
          <div key={k} className="card flex flex-col justify-between gap-3">
            <div>
              <h2 className="h2">{r.titulo}</h2>
              <p className="text-sm text-slate-600">{r.descripcion}</p>
              {!r.usaPeriodo && <p className="mt-1 text-xs text-slate-500">Foto actual: no usa el período, sí la sede.</p>}
            </div>
            <div className="flex gap-2">
              <a href={`/reportes/${k}?${qs("xlsx")}`} className="btn-primary">Excel</a>
              <a href={`/reportes/${k}?${qs("pdf")}`} target="_blank" className="btn-secondary">PDF</a>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
