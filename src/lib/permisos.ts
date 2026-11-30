import type { Rol } from "@prisma/client";

export type UsuarioSesion = {
  id: string;
  nombre: string;
  email: string;
  cargo: string | null;
  roles: { rol: Rol; sedeId: string | null }[];
};

export function tieneRol(u: UsuarioSesion, ...roles: Rol[]): boolean {
  return u.roles.some((r) => roles.includes(r.rol));
}

/** Rol válido para una sede concreta (rol sin sede = todas). */
export function tieneRolEnSede(u: UsuarioSesion, sedeId: string, ...roles: Rol[]): boolean {
  return u.roles.some((r) => roles.includes(r.rol) && (r.sedeId === null || r.sedeId === sedeId));
}

/** Roles que ven todas las sedes. */
const ROLES_GLOBALES: Rol[] = ["COMPRAS", "GERENTE_OPERACIONES", "DIRECCION", "GERENTE_AF", "TESORERIA", "ADMIN"];

/** null = todas las sedes; si no, la lista de sedes que puede ver. */
export function sedesVisibles(u: UsuarioSesion): string[] | null {
  if (u.roles.some((r) => ROLES_GLOBALES.includes(r.rol) || r.sedeId === null)) return null;
  return [...new Set(u.roles.map((r) => r.sedeId!).filter(Boolean))];
}

