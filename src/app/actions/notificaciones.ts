"use server";
import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { Resultado } from "@/lib/actions";

export async function marcarLeidasAction() {
  const u = await requireUsuario();
  await prisma.notificacion.updateMany({ where: { usuarioId: u.id, leida: false }, data: { leida: true } });
  revalidatePath("/", "layout");
}

export async function preferenciasAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  await prisma.usuario.update({ where: { id: u.id }, data: { recibeEmails: f.get("recibeEmails") === "on", resumenDiario: f.get("resumenDiario") === "on" } });
  revalidatePath("/notificaciones");
  return { ok: "Preferencias guardadas." };
}

export async function resumenAhoraAction(_: Resultado, _f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const { enviarResumen } = await import("@/lib/resumenDiario");
  const r = await enviarResumen(u.id, true);
  if (!r || !r.ok) return { error: `No se pudo enviar: ${r && !r.ok ? r.error : "sin datos"}` };
  return { ok: r.simulado ? "No hay servidor de correo configurado: el resumen se escribió en el log del servidor." : `Te mandamos el resumen a ${u.email}.` };
}

export async function procesarEmailsAction(_: Resultado, _f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  if (!u.roles.some((r) => r.rol === "ADMIN")) return { error: "Sólo administradores." };
  const { procesarEmailsPendientes } = await import("@/lib/notificaciones");
  const r = await procesarEmailsPendientes(200);
  revalidatePath("/admin");
  return { ok: `Procesados: ${r.enviados} enviados, ${r.errores} con error.` };
}

export async function emailPruebaAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  if (!u.roles.some((r) => r.rol === "ADMIN")) return { error: "Sólo administradores." };
  const to = String(f.get("to") ?? "").trim() || u.email;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { error: "Email inválido." };
  const { enviarEmailDetallado } = await import("@/lib/notificaciones");
  const { plantillaEmail } = await import("@/lib/emailPlantilla");
  const { html, text } = await plantillaEmail({ titulo: "Email de prueba", saludo: u.nombre, parrafos: ["Si leés esto, el envío de emails del sistema de compras funciona."] });
  const r = await enviarEmailDetallado({ to, subject: "Compras: email de prueba", text, html });
  if (!r.ok) return { error: `El servidor de correo respondió: ${r.error}` };
  return { ok: r.simulado ? "No hay servidor de correo configurado (SMTP_HOST): el email se escribió en el log." : `Enviado a ${to}. Revisá también la carpeta de spam.` };
}
