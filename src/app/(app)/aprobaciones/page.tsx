import Link from "next/link";
import { requireUsuario } from "@/lib/auth";
import { aprobacionesPendientesDe } from "@/lib/consultas";
import { fecha, money } from "@/lib/format";
import { PageHeader, PrioridadBadge, Empty, Badge } from "@/components/ui";
import { getParametroNum } from "@/lib/parametros";
import { nombreArea } from "@/lib/areas";

export default async function Aprobaciones() {
  const u = await requireUsuario();
  const pend = await aprobacionesPendientesDe(u);
  const sla = await getParametroNum("HORAS_SLA_URGENTE");
  pend.sort((a, b) => ["CRITICA", "URGENTE", "NORMAL"].indexOf(a.solicitud.prioridad) - ["CRITICA", "URGENTE", "NORMAL"].indexOf(b.solicitud.prioridad));
  return (
    <>
      <PageHeader title="Aprobaciones pendientes" subtitle="Solicitudes que esperan tu decisión. Las urgentes y críticas van primero." />
      {!pend.length ? <Empty>No tenés aprobaciones pendientes.</Empty> : (
        <div className="space-y-2">
          {pend.map(({ aprobacion: a, solicitud: s }) => {
            const horas = s.enviadaEl ? (Date.now() - s.enviadaEl.getTime()) / 3_600_000 : 0;
            return (
              <Link key={a.id} href={`/solicitudes/${s.id}`} className="card flex flex-col gap-2 hover:border-brand-400 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{s.numero}</span>
                    <PrioridadBadge prioridad={s.prioridad} corta />
                    {a.esPosterior && <Badge color="bg-red-100 text-red-800">Ratificación posterior</Badge>}
                    {s.prioridad === "URGENTE" && horas > sla && <Badge color="bg-red-600 text-white">Vencida ({Math.floor(horas)} h)</Badge>}
                  </div>
                  <div className="mt-1 line-clamp-1 text-sm text-slate-600">{s.justificacion}</div>
                  <div className="text-xs text-slate-500">{s.solicitante.nombre} · {s.sede.nombre} · {nombreArea(s.area)} · enviada {fecha(s.enviadaEl)}</div>
                </div>
                <div className="text-right">
                  <div className="font-bold">{money(s.montoEstimado)}</div>
                  <div className="text-xs text-slate-500">Nivel {a.nivel} · {a.nombre}</div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
