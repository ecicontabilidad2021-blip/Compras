import { CATEGORIAS_ESTANDAR } from "@/lib/categoriasEstandar";

export type CategoriaOpcion = { id: string; nombre: string; padreId: string | null; esServicio?: boolean };

const ordenEstandar = new Map(CATEGORIAS_ESTANDAR.map((g, i) => [g.nombre, i]));
const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");

/** Agrupa las categorías: grupos (con sus subcategorías) en el orden estándar y, al final, las sueltas. */
export function agruparCategorias<T extends CategoriaOpcion>(categorias: T[]) {
  const padres = new Set(categorias.map((c) => c.padreId).filter(Boolean));
  const raiz = categorias.filter((c) => !c.padreId || !categorias.some((x) => x.id === c.padreId));
  const grupos = raiz
    .filter((c) => padres.has(c.id))
    .sort((a, b) => (ordenEstandar.get(a.nombre) ?? 99) - (ordenEstandar.get(b.nombre) ?? 99) || porNombre(a, b))
    .map((g) => ({ grupo: g, hijas: categorias.filter((c) => c.padreId === g.id).sort(porNombre) }));
  const sueltas = raiz.filter((c) => !padres.has(c.id)).sort(porNombre);
  return { grupos, sueltas };
}

/**
 * Opciones de un <select> de categorías, con un <optgroup> por grupo.
 * Con `grupos` (filtros) también se puede elegir el grupo entero; sin él (cargas) sólo subcategorías.
 */
export function OpcionesCategoria({ categorias, grupos: elegirGrupo = false, servicio = false }: { categorias: CategoriaOpcion[]; grupos?: boolean; servicio?: boolean }) {
  const { grupos, sueltas } = agruparCategorias(categorias);
  const op = (c: CategoriaOpcion) => <option key={c.id} value={c.id}>{c.nombre}{servicio && c.esServicio ? " (servicio)" : ""}</option>;
  return (
    <>
      {grupos.map(({ grupo, hijas }) => (
        <optgroup key={grupo.id} label={grupo.nombre}>
          {elegirGrupo && <option value={grupo.id}>Todo {grupo.nombre}</option>}
          {hijas.map(op)}
        </optgroup>
      ))}
      {sueltas.length > 0 && (grupos.length ? <optgroup label="Otras">{sueltas.map(op)}</optgroup> : sueltas.map(op))}
    </>
  );
}
