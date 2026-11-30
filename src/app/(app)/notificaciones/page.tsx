import Link from "next/link";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fechaHora } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui";
import { marcarLeidasAction } from "@/app/actions/notificaciones";

export default async function Notificaciones() {
  const u = await requireUsuario();
  const ns = await prisma.notificacion.findMany({ where: { usuarioId: u.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <>
      <PageHeader title="Notificaciones" actions={<form action={marcarLeidasAction}><button className="btn-secondary">Marcar todas como leídas</button></form>} />
      {!ns.length ? <Empty>Sin notificaciones.</Empty> : (
        <div className="space-y-2">
          {ns.map((n) => (
            <Link key={n.id} href={n.url ?? "#"} className={`card block ${n.leida ? "opacity-70" : "border-sky-300"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={n.leida ? "" : "font-semibold"}>{n.titulo}</span>
                <span className="text-xs text-slate-500">{fechaHora(n.createdAt)}</span>
              </div>
              <div className="text-sm text-slate-600">{n.mensaje}</div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
