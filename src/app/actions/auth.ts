"use server";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { auditar } from "@/lib/auditoria";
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
