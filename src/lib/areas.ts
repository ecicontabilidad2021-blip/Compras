// Áreas y sectores: un sector es un Area con padreId. Funciones puras (sirven en el servidor y en el cliente).

type ConPadre = { nombre: string; padre?: { nombre: string } | null };

/** «Operaciones › Farmacia» para un sector; el nombre solo para un área. */
export function nombreArea(a: ConPadre) {
  return a.padre ? `${a.padre.nombre} › ${a.nombre}` : a.nombre;
}

/**
 * Ordena áreas y sectores para listas: cada área seguida de sus sectores.
 * Devuelve también la etiqueta completa («Operaciones › Farmacia») y si es sector.
 */
export function ordenarAreas<T extends { id: string; nombre: string; padreId: string | null }>(lista: T[]) {
  const porNombre = (a: T, b: T) => a.nombre.localeCompare(b.nombre, "es");
  const ids = new Set(lista.map((a) => a.id));
  const raices = lista.filter((a) => !a.padreId || !ids.has(a.padreId)).sort(porNombre);
  const res: (T & { etiqueta: string; esSector: boolean })[] = [];
  for (const r of raices) {
    res.push({ ...r, etiqueta: r.nombre, esSector: false });
    for (const s of lista.filter((x) => x.padreId === r.id).sort(porNombre)) res.push({ ...s, etiqueta: `${r.nombre} › ${s.nombre}`, esSector: true });
  }
  return res;
}
