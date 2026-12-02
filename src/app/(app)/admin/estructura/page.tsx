import Link from "next/link";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { sedeAction, unidadAction, areaAction, centroCostoAction, categoriaAction } from "@/app/actions/admin";
import { TIPO_SEDE, ESTADO_UNIDAD } from "@/lib/labels";

const TIPOS_UNIDAD = ["UTIM", "UCM", "UMA", "CMD"];

function Seccion({ titulo, ayuda, cantidad, children }: { titulo: string; ayuda: string; cantidad: number; children: React.ReactNode }) {
  return (
    <details className="card" open={false}>
      <summary className="cursor-pointer"><span className="h2 inline">{titulo}</span> <span className="text-sm text-slate-500">({cantidad})</span></summary>
      <p className="mt-2 text-sm text-slate-600">{ayuda}</p>
      <div className="mt-3 space-y-2">{children}</div>
    </details>
  );
}

const Check = ({ name, label, def }: { name: string; label: string; def: boolean }) => (
  <label className="flex items-center gap-1 text-xs whitespace-nowrap"><input type="checkbox" name={name} defaultChecked={def} /> {label}</label>
);
const Nuevo = ({ children }: { children: React.ReactNode }) => <div className="border-t border-slate-200 pt-3"><p className="mb-1 text-xs font-semibold text-slate-500">Agregar</p>{children}</div>;

export default async function Estructura() {
  await requireRol("ADMIN");
  const [sedes, unidades, areas, centros, categorias, usuarios] = await Promise.all([
    prisma.sede.findMany({ orderBy: [{ tipo: "asc" }, { nombre: "asc" }] }),
    prisma.unidadMovil.findMany({ orderBy: { codigo: "asc" } }),
    prisma.area.findMany({ orderBy: { nombre: "asc" } }),
    prisma.centroCosto.findMany({ orderBy: { codigo: "asc" } }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
    prisma.usuario.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
  ]);
  const OpUsuarios = () => usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>);
  const OpSedes = () => sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>);

  const FSede = ({ s }: { s?: (typeof sedes)[number] }) => (
    <ActionForm action={sedeAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[2fr_1fr_3fr_auto_auto]">
      {s && <input type="hidden" name="id" value={s.id} />}
      <input name="nombre" defaultValue={s?.nombre} placeholder="Nombre" className="input" required />
      <select name="tipo" defaultValue={s?.tipo ?? "BASE"} className="input">{Object.entries(TIPO_SEDE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <input name="direccion" defaultValue={s?.direccion ?? ""} placeholder="Dirección" className="input" />
      <Check name="activa" label="Activa" def={s?.activa ?? true} />
      <Submit className="btn-secondary text-xs">{s ? "Guardar" : "Agregar"}</Submit>
    </ActionForm>
  );
  const FUnidad = ({ x }: { x?: (typeof unidades)[number] }) => (
    <ActionForm action={unidadAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_0.8fr_1.6fr_1.3fr_1.3fr_1.6fr_0.8fr_auto]">
      {x && <input type="hidden" name="id" value={x.id} />}
      <input name="codigo" defaultValue={x?.codigo} placeholder="Código (UTIM 03)" className="input" required />
      <input name="dominio" defaultValue={x?.dominio} placeholder="Patente" className="input" required />
      <select name="tipo" defaultValue={x?.tipo ?? "UTIM"} className="input">{TIPOS_UNIDAD.map((t) => <option key={t}>{t}</option>)}</select>
      <select name="sedeId" defaultValue={x?.sedeId ?? ""} className="input" required><option value="">Sede…</option><OpSedes /></select>
      <select name="estado" defaultValue={x?.estado ?? "OPERATIVA"} className="input">{Object.entries(ESTADO_UNIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <input name="marca" defaultValue={x?.marca ?? ""} placeholder="Marca" className="input" />
      <input name="modelo" defaultValue={x?.modelo ?? ""} placeholder="Modelo" className="input" />
      <input name="anio" type="number" defaultValue={x?.anio ?? ""} placeholder="Año" className="input" />
      <Submit className="btn-secondary text-xs">{x ? "Guardar" : "Agregar"}</Submit>
    </ActionForm>
  );
  const FArea = ({ a }: { a?: (typeof areas)[number] }) => (
    <ActionForm action={areaAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[2fr_2fr_auto]">
      {a && <input type="hidden" name="id" value={a.id} />}
      <input name="nombre" defaultValue={a?.nombre} placeholder="Nombre del área" className="input" required />
      <select name="jefeId" defaultValue={a?.jefeId ?? ""} className="input"><option value="">Sin jefe (aprueba el gerente de operaciones)</option><OpUsuarios /></select>
      <Submit className="btn-secondary text-xs">{a ? "Guardar" : "Agregar"}</Submit>
    </ActionForm>
  );
  const FCentro = ({ c }: { c?: (typeof centros)[number] }) => (
    <ActionForm action={centroCostoAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[0.8fr_2fr_1.3fr_1.3fr_1.6fr_auto_auto]">
      {c && <input type="hidden" name="id" value={c.id} />}
      <input name="codigo" defaultValue={c?.codigo} placeholder="Código" className="input" required />
      <input name="nombre" defaultValue={c?.nombre} placeholder="Nombre" className="input" required />
      <select name="areaId" defaultValue={c?.areaId ?? ""} className="input" required><option value="">Área…</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}</select>
      <select name="sedeId" defaultValue={c?.sedeId ?? ""} className="input"><option value="">Sin sede</option><OpSedes /></select>
      <select name="responsableId" defaultValue={c?.responsableId ?? ""} className="input"><option value="">Sin responsable (GAF o Dirección)</option><OpUsuarios /></select>
      <Check name="activo" label="Activo" def={c?.activo ?? true} />
      <Submit className="btn-secondary text-xs">{c ? "Guardar" : "Agregar"}</Submit>
    </ActionForm>
  );
  const FCategoria = ({ c }: { c?: (typeof categorias)[number] }) => (
    <ActionForm action={categoriaAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[2fr_1.5fr_auto_auto_auto_auto]">
      {c && <input type="hidden" name="id" value={c.id} />}
      <input name="nombre" defaultValue={c?.nombre} placeholder="Nombre" className="input" required />
      <select name="padreId" defaultValue={c?.padreId ?? ""} className="input"><option value="">Sin categoría padre</option>{categorias.filter((x) => x.id !== c?.id).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
      <Check name="esCritica" label="Crítica" def={c?.esCritica ?? false} />
      <Check name="exigeLote" label="Lote y vencimiento" def={c?.exigeLote ?? false} />
      <Check name="esServicio" label="Servicio" def={c?.esServicio ?? false} />
      <Submit className="btn-secondary text-xs">{c ? "Guardar" : "Agregar"}</Submit>
    </ActionForm>
  );

  return (
    <>
      <PageHeader title="Sedes, unidades, áreas, centros de costo y categorías" actions={<Link href="/admin" className="btn-secondary">Volver a Administración</Link>} />
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Tocá cada sección para abrirla, cambiá lo que necesites y tocá Guardar en esa fila. Para dejar de usar algo, desmarcá Activa/Activo en vez de borrarlo: así se conserva el historial.</p>
        <Seccion titulo="Sedes" cantidad={sedes.length} ayuda="Casa Central y bases.">{sedes.map((s) => <FSede key={s.id} s={s} />)}<Nuevo><FSede /></Nuevo></Seccion>
        <Seccion titulo="Unidades móviles" cantidad={unidades.length} ayuda="Código, patente, tipo, sede y estado. Las unidades fuera de servicio habilitan la compra crítica.">{unidades.map((x) => <FUnidad key={x.id} x={x} />)}<Nuevo><FUnidad /></Nuevo></Seccion>
        <Seccion titulo="Áreas" cantidad={areas.length} ayuda="El jefe del área aprueba en el primer nivel las solicitudes del área.">{areas.map((a) => <FArea key={a.id} a={a} />)}<Nuevo><FArea /></Nuevo></Seccion>
        <Seccion titulo="Centros de costo" cantidad={centros.length} ayuda="El responsable aprueba todas las solicitudes del centro, después del jefe de área.">{centros.map((c) => <FCentro key={c.id} c={c} />)}<Nuevo><FCentro /></Nuevo></Seccion>
        <Seccion titulo="Categorías" cantidad={categorias.length} ayuda="Las críticas exigen al menos dos proveedores aprobados y evaluación anual. Las que llevan lote piden lote y vencimiento al recibir.">{categorias.map((c) => <FCategoria key={c.id} c={c} />)}<Nuevo><FCategoria /></Nuevo></Seccion>
      </div>
    </>
  );
}
