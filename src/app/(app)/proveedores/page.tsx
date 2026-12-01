import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ESTADO_PROVEEDOR } from "@/lib/labels";
import { cuitFmt } from "@/lib/format";
import { PageHeader, Filtros, Empty, Badge, Alerta } from "@/components/ui";
import { evaluacionesVencidas, criticasSinRespaldo } from "@/lib/pes03";

const COLOR: Record<string, string> = { APROBADO: "bg-emerald-100 text-emerald-800", POTENCIAL: "bg-amber-100 text-amber-800", SUSPENDIDO: "bg-red-100 text-red-800", BAJA: "bg-slate-100 text-slate-500" };

export default async function Proveedores({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const en30 = new Date(Date.now() + 30 * 86_400_000);
  const where: Prisma.ProveedorWhereInput = {
    ...(sp.q ? { OR: [{ razonSocial: { contains: sp.q, mode: "insensitive" } }, { nombreFantasia: { contains: sp.q, mode: "insensitive" } }, { cuit: { contains: sp.q.replace(/\D/g, "") || sp.q } }] } : {}),
    ...(sp.estado ? { estado: sp.estado as never } : {}),
    ...(sp.categoria ? { categorias: { some: { id: sp.categoria } } } : {}),
    ...(sp.docs ? { documentos: { some: { venceEl: { lte: en30 } } } } : {}),
  };
  const [aEvaluar, sinRespaldo] = await Promise.all([evaluacionesVencidas(), criticasSinRespaldo()]);
  const idsEvaluar = new Set(aEvaluar.map((x) => x.id));
  if (sp.evaluar) where.id = { in: [...idsEvaluar] };
  const [provs, categorias] = await Promise.all([
    prisma.proveedor.findMany({
      where, orderBy: { razonSocial: "asc" },
      include: { categorias: true, documentos: { where: { venceEl: { lte: en30 } } }, evaluaciones: { orderBy: { fecha: "desc" }, take: 1 } },
    }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Proveedores" subtitle="Registro de proveedores (RI-11)" actions={tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF") && <Link href="/proveedores/nuevo" className="btn-primary">+ Nuevo proveedor</Link>} />
      <Filtros limpiar="/proveedores">
        <div><label className="label">Buscar</label><input className="input" name="q" defaultValue={sp.q} placeholder="Razón social o CUIT" /></div>
        <div><label className="label">Estado</label>
          <select className="input" name="estado" defaultValue={sp.estado ?? ""}><option value="">Todos</option>{Object.entries(ESTADO_PROVEEDOR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div><label className="label">Categoría</label>
          <select className="input" name="categoria" defaultValue={sp.categoria ?? ""}><option value="">Todas</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        </div>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="docs" value="1" defaultChecked={!!sp.docs} /> Con documentación vencida o por vencer</label>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="evaluar" value="1" defaultChecked={!!sp.evaluar} /> Sin evaluación anual</label>
      </Filtros>
      {(aEvaluar.length > 0 || sinRespaldo.length > 0) && (
        <div className="mb-4 space-y-2">
          {aEvaluar.length > 0 && <Alerta tipo="warn"><Link className="link" href="/proveedores?evaluar=1">{aEvaluar.length} proveedor(es)</Link> sin evaluación del comité en los últimos 12 meses (PES-03 6.2.1.2){aEvaluar.some((x) => x.critico) && `, ${aEvaluar.filter((x) => x.critico).length} de categorías críticas`}.</Alerta>}
          {sinRespaldo.length > 0 && <Alerta tipo="warn">Categorías críticas con menos de dos proveedores aprobados (PES-03 6.5.2.1): {sinRespaldo.map((c) => `${c.nombre} (${c.aprobados.length})`).join(", ")}.</Alerta>}
        </div>
      )}
      {!provs.length ? <Empty>No hay proveedores con esos filtros.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Proveedor</th><th>CUIT</th><th>Categorías</th><th>Evaluación</th><th>Documentación</th><th>Estado</th></tr></thead>
            <tbody>
              {provs.map((p) => {
                const vencidos = p.documentos.filter((d) => d.venceEl! < new Date()).length;
                return (
                  <tr key={p.id}>
                    <td><Link className="link font-medium" href={`/proveedores/${p.id}`}>{p.razonSocial}</Link>{p.esFarmacia && <Badge color="ml-1 bg-sky-100 text-sky-800">Farmacia</Badge>}<div className="text-xs text-slate-500">{p.localidad}</div></td>
                    <td className="whitespace-nowrap">{cuitFmt(p.cuit)}</td>
                    <td className="text-xs">{p.categorias.map((c) => c.nombre).join(", ")}</td>
                    <td>{p.evaluaciones[0] ? `${Number(p.evaluaciones[0].puntaje).toFixed(1)} / 5` : <span className="text-slate-400">—</span>}{idsEvaluar.has(p.id) && <Badge color="ml-1 bg-amber-100 text-amber-800">Evaluar</Badge>}</td>
                    <td>{vencidos ? <Badge color="bg-red-100 text-red-800">{vencidos} vencido(s)</Badge> : p.documentos.length ? <Badge color="bg-amber-100 text-amber-800">{p.documentos.length} por vencer</Badge> : <span className="text-slate-400">Al día</span>}</td>
                    <td><Badge color={COLOR[p.estado]}>{ESTADO_PROVEEDOR[p.estado]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
