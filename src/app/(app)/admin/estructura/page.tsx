import Link from "next/link";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { sedeAction, unidadAction, areaAction, centroCostoAction, categoriaAction, fusionarCategoriaAction } from "@/app/actions/admin";
import { OpcionesCategoria, agruparCategorias } from "@/components/OpcionesCategoria";
import { TIPO_SEDE, ESTADO_UNIDAD, GERENCIA_AREA } from "@/lib/labels";
import { ordenarAreas } from "@/lib/areas";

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
    prisma.area.findMany({ orderBy: { nombre: "asc" } }).then(ordenarAreas),
    prisma.centroCosto.findMany({ orderBy: { codigo: "asc" } }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
    prisma.usuario.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
  ]);
  const { grupos, sueltas } = agruparCategorias(categorias);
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
  const raices = areas.filter((a) => !a.esSector);
  const nombreDe = (id: string | null) => areas.find((x) => x.id === id)?.nombre;
  const FArea = ({ a, padreId }: { a?: (typeof areas)[number]; padreId?: string }) => {
    const padre = a ? a.padreId : padreId ?? null;
    const tieneSectores = !!a && areas.some((x) => x.padreId === a.id);
    return (
      <ActionForm action={areaAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[1.6fr_1.6fr_2fr_1.8fr_auto_auto]">
        {a && <input type="hidden" name="id" value={a.id} />}
        <input name="nombre" defaultValue={a?.nombre} placeholder={padre ? "Nombre del sector" : "Nombre del área"} className="input" required />
        {tieneSectores
          ? <span className="text-xs text-slate-500">Área con sectores</span>
          : (
            <select name="padreId" defaultValue={padre ?? ""} className="input" aria-label="Área de la que forma parte">
              <option value="">Es un área</option>
              {raices.filter((x) => x.id !== a?.id).map((x) => <option key={x.id} value={x.id}>Sector de {x.nombre}</option>)}
            </select>
          )}
        <select name="jefeId" defaultValue={a?.jefeId ?? ""} className="input">
          <option value="">{padre ? "Sin jefe (aprueba el jefe del área)" : "Sin jefe (aprueba la gerencia del área)"}</option><OpUsuarios />
        </select>
        {padre
          ? <><input type="hidden" name="gerencia" value={a?.gerencia ?? "GERENTE_OPERACIONES"} /><span className="text-xs text-slate-500">Depende de {GERENCIA_AREA[areas.find((x) => x.id === padre)?.gerencia ?? ""] ?? "la gerencia de su área"} (como {nombreDe(padre) ?? "su área"})</span></>
          : <select name="gerencia" defaultValue={a?.gerencia ?? "GERENTE_OPERACIONES"} className="input" aria-label="Gerencia de la que depende">{Object.entries(GERENCIA_AREA).map(([k, v]) => <option key={k} value={k}>Depende de {v}</option>)}</select>}
        <Check name="activa" label="Activa" def={a?.activa ?? true} />
        <Submit className="btn-secondary text-xs">{a ? "Guardar" : "Agregar"}</Submit>
      </ActionForm>
    );
  };
  const FCentro = ({ c }: { c?: (typeof centros)[number] }) => (
    <ActionForm action={centroCostoAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[0.8fr_2fr_1.3fr_1.3fr_1.6fr_auto_auto]">
      {c && <input type="hidden" name="id" value={c.id} />}
      <input name="codigo" defaultValue={c?.codigo} placeholder="Código" className="input" required />
      <input name="nombre" defaultValue={c?.nombre} placeholder="Nombre" className="input" required />
      <select name="areaId" defaultValue={c?.areaId ?? ""} className="input" required aria-label="Área o sector"><option value="">Área o sector…</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.etiqueta}{a.activa ? "" : " (inactiva)"}</option>)}</select>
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
      <select name="padreId" defaultValue={c?.padreId ?? ""} className="input"><option value="">Sin grupo (es un grupo o una suelta)</option>{categorias.filter((x) => x.id !== c?.id && !x.padreId).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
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
        <Seccion titulo="Áreas y sectores" cantidad={areas.length} ayuda="Cada área agrupa sus sectores (por ejemplo, Operaciones: Farmacia, Movilidad, Logística, Operativa y Sala de Radio). Los centros de costo se vinculan al sector, o al área si no tiene sectores. En el primer nivel aprueba el jefe del sector; si no tiene, el jefe del área. Desde $500.000 aprueba la gerencia de la que depende el área, y sus sectores dependen de la misma.">
          {raices.map((r) => (
            <div key={r.id} className="space-y-2">
              <FArea a={r} />
              <div className="space-y-2 border-l-2 border-slate-200 pl-3">
                {areas.filter((x) => x.padreId === r.id).map((s) => <FArea key={s.id} a={s} />)}
                <details><summary className="cursor-pointer text-xs text-slate-500">Agregar sector a {r.nombre}</summary><div className="mt-2"><FArea padreId={r.id} /></div></details>
              </div>
            </div>
          ))}
          <Nuevo><FArea /></Nuevo>
        </Seccion>
        <Seccion titulo="Centros de costo" cantidad={centros.length} ayuda="Cada centro de costo se vincula a un sector (o a un área sin sectores). El responsable aprueba todas las solicitudes del centro, después del jefe.">{centros.map((c) => <FCentro key={c.id} c={c} />)}<Nuevo><FCentro /></Nuevo></Seccion>
        <Seccion titulo="Categorías" cantidad={categorias.length} ayuda="Los grupos ordenan las listas y los filtros; productos, proveedores y reglas se asignan a la subcategoría, que es la que lleva las marcas. Las críticas exigen al menos dos proveedores aprobados y evaluación anual. Las que llevan lote piden lote y vencimiento al recibir.">
          {grupos.map(({ grupo, hijas }) => (
            <div key={grupo.id} className="space-y-2">
              <FCategoria c={grupo} />
              <div className="space-y-2 border-l-2 border-slate-200 pl-3">{hijas.map((c) => <FCategoria key={c.id} c={c} />)}</div>
            </div>
          ))}
          {sueltas.map((c) => <FCategoria key={c.id} c={c} />)}
          <Nuevo><FCategoria /></Nuevo>
          <div className="border-t border-slate-200 pt-3">
            <p className="mb-1 text-xs font-semibold text-slate-500">Fusionar categorías repetidas</p>
            <ActionForm action={fusionarCategoriaAction} mostrarOk className="grid items-center gap-2 sm:grid-cols-[2fr_auto_2fr_auto]">
              <select name="origenId" className="input" required defaultValue=""><option value="">Categoría que desaparece…</option><OpcionesCategoria categorias={categorias} grupos /></select>
              <span className="text-sm text-slate-500">pasa a</span>
              <select name="destinoId" className="input" required defaultValue=""><option value="">Categoría que queda…</option><OpcionesCategoria categorias={categorias} grupos /></select>
              <Submit className="btn-secondary text-xs">Fusionar</Submit>
            </ActionForm>
            <p className="mt-1 text-xs text-slate-500">Productos, rubros de proveedores, ítems de solicitudes y reglas de aprobación de la primera pasan a la segunda, y la primera se elimina. Queda registrado en la auditoría.</p>
          </div>
        </Seccion>
      </div>
    </>
  );
}
