// Secciones comunes a todos los documentos: adjuntos, comentarios e historial de auditoría.
import { prisma } from "@/lib/db";
import { fechaHora } from "@/lib/format";
import { ESTADO_SOLICITUD, ESTADO_OC } from "@/lib/labels";
import { ActionForm, Submit } from "./forms";
import { adjuntarAction, comentarAction } from "@/app/actions/solicitudes";

export async function Adjuntos({ entidad, entidadId, path, puedeSubir = true }: { entidad: string; entidadId: string; path: string; puedeSubir?: boolean }) {
  const adj = await prisma.adjunto.findMany({ where: { entidad, entidadId }, orderBy: { createdAt: "asc" } });
  return (
    <div className="card">
      <h2 className="h2">Adjuntos</h2>
      {adj.length ? (
        <ul className="mb-3 space-y-1 text-sm">
          {adj.map((a) => (
            <li key={a.id}>📎 <a className="link" href={`/adjuntos/${a.id}`}>{a.nombre}</a> <span className="text-xs text-slate-500">{fechaHora(a.createdAt)}</span></li>
          ))}
        </ul>
      ) : <p className="mb-3 text-sm text-slate-500">Sin adjuntos.</p>}
      {puedeSubir && (
        <ActionForm action={adjuntarAction} className="flex flex-col gap-2 sm:flex-row" resetOnOk>
          <input type="hidden" name="entidad" value={entidad} />
          <input type="hidden" name="entidadId" value={entidadId} />
          <input type="hidden" name="path" value={path} />
          <input type="file" name="archivo" className="input" />
          <Submit className="btn-secondary">Subir</Submit>
        </ActionForm>
      )}
    </div>
  );
}

export async function Comentarios({ entidad, entidadId, path }: { entidad: string; entidadId: string; path: string }) {
  const cs = await prisma.comentario.findMany({ where: { entidad, entidadId }, include: { autor: true }, orderBy: { createdAt: "asc" } });
  return (
    <div className="card">
      <h2 className="h2">Comentarios</h2>
      <div className="mb-3 space-y-2">
        {cs.length ? cs.map((c) => (
          <div key={c.id} className="rounded-lg bg-slate-50 p-2 text-sm">
            <div className="text-xs text-slate-500"><b className="text-slate-700">{c.autor.nombre}</b> · {fechaHora(c.createdAt)}</div>
            <div className="whitespace-pre-wrap">{c.texto}</div>
          </div>
        )) : <p className="text-sm text-slate-500">Sin comentarios.</p>}
      </div>
      <ActionForm action={comentarAction} className="space-y-2" resetOnOk>
        <input type="hidden" name="entidad" value={entidad} />
        <input type="hidden" name="entidadId" value={entidadId} />
        <input type="hidden" name="path" value={path} />
        <textarea name="texto" className="input" rows={2} placeholder="Escribí un comentario…" required />
        <Submit className="btn-secondary">Comentar</Submit>
      </ActionForm>
    </div>
  );
}

const ESTADOS: Record<string, string> = { ...ESTADO_OC, ...ESTADO_SOLICITUD };

export async function Historial({ entidad, entidadId }: { entidad: string; entidadId: string }) {
  const ev = await prisma.eventoAuditoria.findMany({ where: { entidad, entidadId }, include: { usuario: true }, orderBy: { createdAt: "desc" } });
  return (
    <div className="card">
      <h2 className="h2">Historial</h2>
      <ol className="relative space-y-3 border-l border-slate-200 pl-4">
        {ev.map((e) => {
          const d = (e.detalle ?? {}) as Record<string, unknown>;
          const extra = (d.comentario || d.motivo || d.justificacion) as string | undefined;
          return (
            <li key={e.id} className="text-sm">
              <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand-600" />
              <div className="text-xs text-slate-500">{fechaHora(e.createdAt)} · {e.usuario?.nombre ?? "Sistema"}</div>
              <div>{e.accion}</div>
              {e.estadoNuevo && e.estadoAnterior !== e.estadoNuevo && (
                <div className="text-xs text-slate-500">{e.estadoAnterior ? `${ESTADOS[e.estadoAnterior] ?? e.estadoAnterior} → ` : ""}{ESTADOS[e.estadoNuevo] ?? e.estadoNuevo}</div>
              )}
              {extra && <div className="text-xs italic text-slate-600">“{extra}”</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
