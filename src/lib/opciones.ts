import { prisma } from "./db";
import { ROLES_SOLICITANTES, sedesVisibles, tieneRol, type UsuarioSesion } from "./permisos";
import { tipoCambioVigente } from "./parametros";
import { ordenarAreas } from "./areas";

/** Opciones para el formulario de solicitud, limitadas a las sedes del usuario. */
export async function opcionesSolicitud(u: UsuarioSesion) {
  const sedesU = tieneRol(u, ...ROLES_SOLICITANTES) ? sedesVisibles(u) : [];
  const where = sedesU ? { id: { in: sedesU } } : {};
  const [sedes, unidades, areas, centros, productos, categorias, tc] = await Promise.all([
    prisma.sede.findMany({ where: { activa: true, ...where }, orderBy: [{ tipo: "asc" }, { nombre: "asc" }], select: { id: true, nombre: true } }),
    prisma.unidadMovil.findMany({ orderBy: { codigo: "asc" }, select: { id: true, codigo: true, sedeId: true, tipo: true, estado: true } }),
    prisma.area.findMany({ where: { activa: true }, select: { id: true, nombre: true, padreId: true, gerencia: true, jefeId: true, jefe: { select: { nombre: true } } } }),
    prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, select: { id: true, codigo: true, nombre: true, areaId: true, sedeId: true, responsableId: true, responsable: { select: { nombre: true } } } }),
    prisma.producto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, include: { categoria: true } }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true, padreId: true, esServicio: true, exigeLote: true } }),
    tipoCambioVigente(),
  ]);
  const reglas = await prisma.reglaAprobacion.findMany({ where: { activa: true, categoriaId: null }, orderBy: { nivel: "asc" } });
  return {
    sedes, unidades, usuarioId: u.id,
    centros: centros.map(({ responsable, ...c }) => ({ ...c, responsable: responsable?.nombre ?? null })),
    // Áreas (padreId vacío) y sectores, para los dos desplegables y la línea de autorización.
    areas: ordenarAreas(areas).map((a) => ({ id: a.id, nombre: a.nombre, padreId: a.esSector ? a.padreId : null, gerencia: a.gerencia, jefeId: a.jefeId, jefe: a.jefe?.nombre ?? null })),
    reglas: reglas.map((r) => ({ nombre: r.nombre, montoDesde: Number(r.montoDesde), montoHasta: r.montoHasta === null ? null : Number(r.montoHasta), roles: r.roles as string[] })), categorias, tipoCambio: tc,
    productos: productos.map((p) => ({
      id: p.id, codigo: p.codigo, descripcion: p.descripcion, unidadMedida: p.unidadMedida,
      precio: p.ultimoPrecio ? Number(p.ultimoPrecio) : null, moneda: (p.ultimaMoneda ?? "ARS") as "ARS" | "USD",
      controlado: p.controlado, categoria: p.categoria.nombre,
    })),
  };
}
