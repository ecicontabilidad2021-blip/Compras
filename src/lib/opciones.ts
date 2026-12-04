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
    prisma.area.findMany({ where: { activa: true }, select: { id: true, nombre: true, padreId: true } }),
    prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, select: { id: true, codigo: true, nombre: true, areaId: true, sedeId: true } }),
    prisma.producto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, include: { categoria: true } }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true, padreId: true, esServicio: true, exigeLote: true } }),
    tipoCambioVigente(),
  ]);
  return {
    sedes, unidades, centros,
    // Cada área seguida de sus sectores, con la etiqueta «Operaciones › Farmacia».
    areas: ordenarAreas(areas).map((a) => ({ id: a.id, nombre: a.etiqueta })), categorias, tipoCambio: tc,
    productos: productos.map((p) => ({
      id: p.id, codigo: p.codigo, descripcion: p.descripcion, unidadMedida: p.unidadMedida,
      precio: p.ultimoPrecio ? Number(p.ultimoPrecio) : null, moneda: (p.ultimaMoneda ?? "ARS") as "ARS" | "USD",
      controlado: p.controlado, categoria: p.categoria.nombre,
    })),
  };
}
