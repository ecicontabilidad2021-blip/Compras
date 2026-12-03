import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Rol } from "@prisma/client";
import { prisma } from "./db";
import { SESSION_COOKIE, verifySession } from "./session";
import { tieneRol, type UsuarioSesion } from "./permisos";

export * from "./permisos";

export const getUsuario = cache(async (): Promise<UsuarioSesion | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = await verifySession(token);
  if (!id) return null;
  const u = await prisma.usuario.findUnique({
    where: { id },
    select: { id: true, nombre: true, email: true, cargo: true, activo: true, roles: { select: { rol: true, sedeId: true } }, _count: { select: { areasQueDirige: true } } },
  });
  if (!u || !u.activo) return null;
  // Jefatura: el jefe de un área (hoja Áreas / Datos de la empresa) la tiene en todas las sedes, sin cargarla a mano.
  const roles = u._count.areasQueDirige && !u.roles.some((r) => r.rol === "JEFE_AREA" && r.sedeId === null)
    ? [...u.roles, { rol: "JEFE_AREA" as Rol, sedeId: null }]
    : u.roles;
  return { id: u.id, nombre: u.nombre, email: u.email, cargo: u.cargo, roles };
});

export async function requireUsuario(): Promise<UsuarioSesion> {
  const u = await getUsuario();
  if (!u) redirect("/login");
  return u;
}

export async function requireRol(...roles: Rol[]): Promise<UsuarioSesion> {
  const u = await requireUsuario();
  if (!tieneRol(u, ...roles, "ADMIN")) redirect("/?error=permiso");
  return u;
}
