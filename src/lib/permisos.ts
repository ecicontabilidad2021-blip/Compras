import type { Rol } from "@prisma/client";

export type UsuarioSesion = {
  id: string;
  nombre: string;
  email: string;
  cargo: string | null;
  roles: { rol: Rol; sedeId: string | null }[];
};

/**
 * El Responsable de compras tiene también las competencias de los demás roles operativos, en todas las sedes.
 * No incluye Administrador (usuarios, reglas y parámetros). Las aprobaciones se rigen por `puedeDecidir`.
 */
export const ROLES_QUE_CUBRE_COMPRAS: Rol[] = ["JEFE_AREA", "GERENTE_OPERACIONES", "DIRECCION", "GERENTE_AF", "DEPOSITO", "TESORERIA"];

function rolesEfectivos(u: UsuarioSesion): { rol: Rol; sedeId: string | null }[] {
  if (!u.roles.some((r) => r.rol === "COMPRAS")) return u.roles;
  return [...u.roles, ...ROLES_QUE_CUBRE_COMPRAS.map((rol) => ({ rol, sedeId: null }))];
}

export function tieneRol(u: UsuarioSesion, ...roles: Rol[]): boolean {
  return rolesEfectivos(u).some((r) => roles.includes(r.rol));
}

/** Rol válido para una sede concreta (rol sin sede = todas). */
export function tieneRolEnSede(u: UsuarioSesion, sedeId: string, ...roles: Rol[]): boolean {
  return rolesEfectivos(u).some((r) => roles.includes(r.rol) && (r.sedeId === null || r.sedeId === sedeId));
}

/**
 * Compras aprueba y rechaza junto con Dirección y la GAF: en esos niveles cuenta como uno más del grupo (y recibe el aviso).
 * Además puede decidir cualquier otro nivel de la aprobación previa (ver `puedeDecidir`), para darle fluidez al proceso.
 * No ratifica las compras críticas (aprobación posterior), porque esa ratificación controla lo que hizo Compras.
 */
export const ROLES_CON_COMPRAS: Rol[] = ["DIRECCION", "GERENTE_AF"];
export function rolesQueDeciden(roles: Rol[], esPosterior = false): Rol[] {
  if (esPosterior || roles.includes("COMPRAS") || !roles.some((r) => ROLES_CON_COMPRAS.includes(r))) return roles;
  return [...roles, "COMPRAS"];
}

/** Roles que emiten solicitudes: las jefaturas y las gerencias (y Compras y el administrador). */
export const ROLES_SOLICITANTES: Rol[] = ["JEFE_AREA", "GERENTE_OPERACIONES", "DIRECCION", "GERENTE_AF", "COMPRAS", "ADMIN"];

/** Roles que ven todas las sedes: se guardan siempre sin sede. */
export const ROLES_GLOBALES: Rol[] = ["COMPRAS", "GERENTE_OPERACIONES", "DIRECCION", "GERENTE_AF", "TESORERIA", "ADMIN"];

/** null = todas las sedes; si no, la lista de sedes que puede ver. */
export function sedesVisibles(u: UsuarioSesion): string[] | null {
  if (u.roles.some((r) => ROLES_GLOBALES.includes(r.rol) || r.sedeId === null)) return null;
  return [...new Set(u.roles.map((r) => r.sedeId!).filter(Boolean))];
}

