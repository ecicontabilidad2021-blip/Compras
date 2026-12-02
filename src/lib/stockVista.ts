import { prisma } from "./db";
import { sedesVisibles, tieneRol, tieneRolEnSede, type UsuarioSesion } from "./permisos";

/** Sedes cuyo stock puede ver el usuario (depósito, solicitantes de la sede, o todas para roles globales). */
export async function sedesStock(u: UsuarioSesion) {
  const ids = sedesVisibles(u);
  return prisma.sede.findMany({ where: { activa: true, ...(ids ? { id: { in: ids } } : {}) }, orderBy: [{ tipo: "asc" }, { nombre: "asc" }] });
}

/** Sedes donde puede mover stock. */
export function sedesDeposito(u: UsuarioSesion, sedes: { id: string }[]) {
  if (tieneRol(u, "ADMIN")) return sedes.map((s) => s.id);
  return sedes.filter((s) => tieneRolEnSede(u, s.id, "DEPOSITO")).map((s) => s.id);
}
