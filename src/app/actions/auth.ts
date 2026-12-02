"use server";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { auditar } from "@/lib/auditoria";
import { requireUsuario } from "@/lib/auth";
import type { Resultado } from "@/lib/actions";

export async function login(_: Resultado, f: FormData): Promise<Resultado> {
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const password = String(f.get("password") ?? "");
  const u = await prisma.usuario.findUnique({ where: { email } });
  if (!u || !u.activo || !(await bcrypt.compare(password, u.passwordHash))) return { error: "Email o contraseña incorrectos." };
  (await cookies()).set(SESSION_COOKIE, await signSession(u.id), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12,
  });
  await auditar(prisma, { entidad: "Usuario", entidadId: u.id, usuarioId: u.id, accion: "Inició sesión" });
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function cambiarPasswordAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const actual = String(f.get("actual") ?? ""), nueva = String(f.get("nueva") ?? ""), repetir = String(f.get("repetir") ?? "");
  const db = await prisma.usuario.findUniqueOrThrow({ where: { id: u.id } });
  if (!(await bcrypt.compare(actual, db.passwordHash))) return { error: "La contraseña actual no es correcta." };
  if (nueva.length < 8) return { error: "La nueva contraseña tiene que tener al menos 8 caracteres." };
  if (nueva !== repetir) return { error: "Las dos contraseñas nuevas no coinciden." };
  if (nueva === actual) return { error: "La nueva contraseña tiene que ser distinta de la actual." };
  await prisma.usuario.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(nueva, 10) } });
  await auditar(prisma, { entidad: "Usuario", entidadId: u.id, usuarioId: u.id, accion: "Cambió su contraseña" });
  return { ok: "Contraseña cambiada." };
}
