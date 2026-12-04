import Link from "next/link";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fechaHora } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui";
import { marcarLeidasAction, preferenciasAction, resumenAhoraAction } from "@/app/actions/notificaciones";
import { ActionForm, Submit } from "@/components/forms";

const ESTADO_EMAIL: Record<string, string> = { PENDIENTE: "email pendiente", ENVIANDO: "enviando email", ENVIADO: "email enviado", SIMULADO: "email simulado", ERROR: "email con error" };

export default async function Notificaciones() {
  const u = await requireUsuario();
  const [ns, pref] = await Promise.all([
    prisma.notificacion.findMany({ where: { usuarioId: u.id }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.usuario.findUniqueOrThrow({ where: { id: u.id }, select: { recibeEmails: true, resumenDiario: true, email: true } }),
  ]);
  return (
    <>
      <PageHeader title="Notificaciones" actions={<form action={marcarLeidasAction}><button className="btn-secondary">Marcar todas como leídas</button></form>} />
      <details className="card mb-4">
        <summary className="cursor-pointer font-semibold">Preferencias de email</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <ActionForm action={preferenciasAction} className="space-y-2 text-sm">
            <p className="text-slate-600">Los emails llegan a <b>{pref.email}</b>.</p>
            <label className="flex items-start gap-2"><input type="checkbox" name="recibeEmails" defaultChecked={pref.recibeEmails} className="mt-1" /><span><b>Avisos al momento</b>: cuando algo necesita tu acción (aprobar, cotizar, recibir, pagar) o cambia una solicitud tuya.</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" name="resumenDiario" defaultChecked={pref.resumenDiario} className="mt-1" /><span><b>Resumen diario</b> (lunes a sábado, 7 h): todo lo que tenés pendiente según tu rol. Si no hay nada, no se manda.</span></label>
            <Submit className="btn-primary">Guardar</Submit>
          </ActionForm>
          <ActionForm action={resumenAhoraAction} className="space-y-2 text-sm">
            <p className="text-slate-600">¿Querés ver cómo se ve el resumen? Te lo mandamos ahora con lo que tenés pendiente.</p>
            <Submit className="btn-secondary">Enviarme el resumen ahora</Submit>
          </ActionForm>
        </div>
      </details>
      {!ns.length ? <Empty>Sin notificaciones.</Empty> : (
        <div className="space-y-2">
          {ns.map((n) => (
            <Link key={n.id} href={n.url ?? "#"} className={`card block ${n.leida ? "opacity-70" : "border-brand-300"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={n.leida ? "" : "font-semibold"}>{n.titulo}</span>
                <span className="text-xs text-slate-500">{fechaHora(n.createdAt)}{ESTADO_EMAIL[n.emailEstado] && ` · ${ESTADO_EMAIL[n.emailEstado]}`}</span>
              </div>
              <div className="text-sm text-slate-600">{n.mensaje}</div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
