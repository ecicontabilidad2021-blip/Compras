import nodemailer, { type Transporter } from "nodemailer";
import type { Prisma, Rol } from "@prisma/client";
import { prisma } from "./db";

type Tx = Prisma.TransactionClient | typeof prisma;

let transport: Transporter | null | undefined;
function getTransport() {
  if (transport !== undefined) return transport;
  transport = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
  return transport;
}

const appUrl = () =>
  process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");

export async function enviarEmail(opts: {
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
}): Promise<boolean> {
  const t = getTransport();
  if (!t) {
    if (process.env.SEED === "1") return true;
    console.log(`[email simulado] Para: ${opts.to} | Asunto: ${opts.subject}\n${opts.text}`);
    return true;
  }
  try {
    await t.sendMail({ from: process.env.SMTP_FROM, ...opts });
    return true;
  } catch (e) {
    console.error("Error enviando email", e);
    return false;
  }
}

/** Crea la notificación en la app y manda el email (fuera de la transacción). */
export async function notificar(tx: Tx, usuarioIds: string[], titulo: string, mensaje: string, url?: string) {
  const ids = [...new Set(usuarioIds)];
  if (!ids.length) return;
  await tx.notificacion.createMany({ data: ids.map((usuarioId) => ({ usuarioId, titulo, mensaje, url })) });
  const usuarios = await tx.usuario.findMany({ where: { id: { in: ids }, activo: true }, select: { email: true } });
  const link = url ? `${appUrl()}${url}` : "";
  // El email no bloquea la operación.
  void Promise.all(usuarios.map((u) => enviarEmail({ to: u.email, subject: titulo, text: `${mensaje}\n\n${link}` })));
}

/** Usuarios activos con alguno de los roles (opcionalmente válidos para una sede). */
export async function usuariosConRol(tx: Tx, roles: Rol[], sedeId?: string): Promise<string[]> {
  const rs = await tx.usuarioRol.findMany({
    where: {
      rol: { in: roles },
      usuario: { activo: true },
      ...(sedeId ? { OR: [{ sedeId: null }, { sedeId }] } : {}),
    },
    select: { usuarioId: true },
  });
  return [...new Set(rs.map((r) => r.usuarioId))];
}
