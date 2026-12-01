// Notificaciones en la app y por email.
// Los emails no se mandan dentro de la operación: quedan como pendientes en la tabla Notificacion
// (bandeja de salida) y se envían apenas termina la respuesta (after) o en la corrida diaria, con reintentos.
import nodemailer, { type Transporter } from "nodemailer";
import type { Prisma, Rol } from "@prisma/client";
import { prisma } from "./db";
import { plantillaEmail } from "./emailPlantilla";

type Tx = Prisma.TransactionClient | typeof prisma;

const MAX_INTENTOS = 5;

let transport: Transporter | null | undefined;
function getTransport() {
  if (transport !== undefined) return transport;
  transport = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
  return transport;
}

export const smtpConfigurado = () => Boolean(process.env.SMTP_HOST);

export const appUrl = () =>
  process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");

export type ResultadoEmail = { ok: true; simulado: boolean } | { ok: false; error: string };

/** Envía un email ya armado. Sin SMTP configurado lo escribe en el log del servidor. */
export async function enviarEmailDetallado(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: { filename: string; content: Buffer }[];
}): Promise<ResultadoEmail> {
  const t = getTransport();
  if (!t) {
    if (process.env.SEED !== "1") console.log(`[email simulado] Para: ${opts.to} | Asunto: ${opts.subject}\n${opts.text}`);
    return { ok: true, simulado: true };
  }
  try {
    await t.sendMail({ from: process.env.SMTP_FROM, ...opts });
    return { ok: true, simulado: false };
  } catch (e) {
    console.error("Error enviando email", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Compatibilidad: devuelve sólo si salió bien (lo usan los emails a proveedores). */
export async function enviarEmail(opts: Parameters<typeof enviarEmailDetallado>[0]): Promise<boolean> {
  return (await enviarEmailDetallado(opts)).ok;
}

/** Crea la notificación en la app y deja el email en la bandeja de salida. */
export async function notificar(tx: Tx, usuarioIds: string[], titulo: string, mensaje: string, url?: string) {
  const ids = [...new Set(usuarioIds)];
  if (!ids.length) return;
  const usuarios = await tx.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, activo: true, recibeEmails: true } });
  const conEmail = new Set(usuarios.filter((u) => u.activo && u.recibeEmails).map((u) => u.id));
  const semilla = process.env.SEED === "1";
  await tx.notificacion.createMany({
    data: ids.map((usuarioId) => ({ usuarioId, titulo, mensaje, url, emailEstado: !semilla && conEmail.has(usuarioId) ? "PENDIENTE" : "NO_APLICA" })),
  });
  if (!semilla) programarEnvio();
}

/** Después de responder al usuario, procesa la bandeja (si no hay un request en curso, no hace nada: queda para la corrida diaria). */
function programarEnvio() {
  import("next/server")
    .then(({ after }) => after(() => procesarEmailsPendientes()))
    .catch(() => {});
}

/**
 * Envía los emails pendientes. Cada uno se "reserva" (ENVIANDO) antes de mandarlo para que dos procesos
 * en paralelo no lo dupliquen; si queda colgado más de 10 minutos vuelve a pendiente.
 */
export async function procesarEmailsPendientes(limite = 50) {
  await prisma.notificacion.updateMany({
    where: { emailEstado: "ENVIANDO", createdAt: { lt: new Date(Date.now() - 10 * 60_000) } },
    data: { emailEstado: "PENDIENTE" },
  });
  const pendientes = await prisma.notificacion.findMany({
    where: { emailEstado: "PENDIENTE", emailIntentos: { lt: MAX_INTENTOS } },
    include: { usuario: { select: { email: true, nombre: true } } },
    orderBy: { createdAt: "asc" },
    take: limite,
  });
  const res = { enviados: 0, errores: 0 };
  for (const n of pendientes) {
    const reservado = await prisma.notificacion.updateMany({ where: { id: n.id, emailEstado: "PENDIENTE" }, data: { emailEstado: "ENVIANDO", emailIntentos: { increment: 1 } } });
    if (!reservado.count) continue;
    const link = n.url ? `${appUrl()}${n.url}` : null;
    const { html, text } = await plantillaEmail({ titulo: n.titulo, saludo: n.usuario.nombre, parrafos: [n.mensaje], boton: link ? { texto: "Abrir en Compras", url: link } : null });
    const r = await enviarEmailDetallado({ to: n.usuario.email, subject: n.titulo, text, html });
    if (r.ok) {
      res.enviados++;
      await prisma.notificacion.update({ where: { id: n.id }, data: { emailEstado: r.simulado ? "SIMULADO" : "ENVIADO", emailEnviadoEl: new Date(), emailError: null } });
    } else {
      res.errores++;
      await prisma.notificacion.update({
        where: { id: n.id },
        data: { emailEstado: n.emailIntentos + 1 >= MAX_INTENTOS ? "ERROR" : "PENDIENTE", emailError: r.error.slice(0, 500) },
      });
    }
  }
  return res;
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
