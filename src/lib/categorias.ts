import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { ErrorNegocio } from "./solicitudes";

type Tx = Prisma.TransactionClient | typeof prisma;

/** La categoría y sus subcategorías: para que filtrar por un grupo traiga todo lo de adentro. */
export async function idsConHijas(id: string): Promise<string[]> {
  const hijas = await prisma.categoria.findMany({ where: { padreId: id }, select: { id: true } });
  return [id, ...hijas.map((h) => h.id)];
}

/**
 * Fusiona una categoría en otra: productos, rubros de proveedores, ítems de solicitudes, reglas de
 * aprobación y subcategorías pasan al destino, y la de origen se elimina. Queda en la auditoría.
 */
export async function fusionarCategoria(tx: Tx, origenId: string, destinoId: string, usuarioId: string | null) {
  if (origenId === destinoId) throw new ErrorNegocio("Elegí dos categorías distintas.");
  const [origen, destino] = await Promise.all([
    tx.categoria.findUnique({ where: { id: origenId }, include: { proveedores: { select: { id: true } } } }),
    tx.categoria.findUnique({ where: { id: destinoId } }),
  ]);
  if (!origen || !destino) throw new ErrorNegocio("La categoría no existe.");
  if (destino.padreId === origen.id) throw new ErrorNegocio("No se puede fusionar un grupo en una de sus propias subcategorías.");
  const [productos, items, reglas, hijas] = await Promise.all([
    tx.producto.updateMany({ where: { categoriaId: origenId }, data: { categoriaId: destinoId } }),
    tx.solicitudItem.updateMany({ where: { categoriaId: origenId }, data: { categoriaId: destinoId } }),
    tx.reglaAprobacion.updateMany({ where: { categoriaId: origenId }, data: { categoriaId: destinoId } }),
    tx.categoria.updateMany({ where: { padreId: origenId }, data: { padreId: destinoId } }),
  ]);
  if (origen.proveedores.length)
    await tx.categoria.update({ where: { id: destinoId }, data: { proveedores: { connect: origen.proveedores } } });
  await tx.categoria.delete({ where: { id: origenId } });
  await auditar(tx, {
    entidad: "Categoria", entidadId: destinoId, usuarioId,
    accion: `Fusionó la categoría «${origen.nombre}» en «${destino.nombre}»`,
    detalle: { origen: origen.nombre, origenId, productos: productos.count, items: items.count, reglas: reglas.count, subcategorias: hijas.count, proveedores: origen.proveedores.length },
  });
}
