// Archivos de presupuesto (PDF o imagen) de una cotización: ver, agregar y quitar.
import type { Adjunto } from "@prisma/client";
import { fechaHora } from "@/lib/format";
import { ACCEPT_PRESUPUESTO, MAX_ADJUNTO_TEXTO } from "@/lib/uploads";
import { ActionForm, Submit } from "./forms";
import { adjuntarPresupuestoAction, quitarPresupuestoAction } from "@/app/actions/presupuestos";

const esImagen = (a: Adjunto) => (a.tipo ?? "").startsWith("image/") && !/hei[cf]/.test(a.tipo ?? "");
const icono = (a: Adjunto) => ((a.tipo ?? "").startsWith("image/") ? "🖼️" : "📄");

/** Enlaces compactos para la tabla comparativa. */
export function LinksPresupuesto({ adjuntos }: { adjuntos: Adjunto[] }) {
  if (!adjuntos.length) return <span className="text-xs font-semibold text-amber-700">Sin presupuesto</span>;
  return (
    <div className="flex flex-col items-end gap-0.5">
      {adjuntos.map((a) => (
        <a key={a.id} href={`/adjuntos/${a.id}?ver=1`} target="_blank" rel="noopener" className="link text-xs" title={a.nombre}>
          {icono(a)} {a.nombre.length > 22 ? `${a.nombre.slice(0, 20)}…` : a.nombre}
        </a>
      ))}
    </div>
  );
}

export function ArchivosPresupuesto({
  cotizacionId, adjuntos, path, puedeEditar,
}: { cotizacionId: string; adjuntos: Adjunto[]; path: string; puedeEditar: boolean }) {
  return (
    <div className="space-y-2">
      {adjuntos.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {adjuntos.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2 text-sm">
              <a href={`/adjuntos/${a.id}?ver=1`} target="_blank" rel="noopener" className="shrink-0">
                {esImagen(a)
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={`/adjuntos/${a.id}?ver=1`} alt={a.nombre} className="h-14 w-14 rounded object-cover" />
                  : <span className="flex h-14 w-14 items-center justify-center rounded bg-slate-100 text-2xl">{icono(a)}</span>}
              </a>
              <div className="min-w-0 flex-1">
                <a href={`/adjuntos/${a.id}?ver=1`} target="_blank" rel="noopener" className="link block truncate">{a.nombre}</a>
                <span className="text-xs text-slate-500">{fechaHora(a.createdAt)} · {Math.max(1, Math.round(a.tamano / 1024))} KB</span>
              </div>
              {puedeEditar && (
                <ActionForm action={quitarPresupuestoAction}>
                  <input type="hidden" name="adjuntoId" value={a.id} />
                  <input type="hidden" name="path" value={path} />
                  <Submit className="text-xs text-red-700 hover:underline" confirmar={`¿Quitar ${a.nombre}?`}>Quitar</Submit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-amber-700">Todavía no se cargó el presupuesto de este proveedor.</p>}
      {puedeEditar && (
        <ActionForm action={adjuntarPresupuestoAction} className="flex flex-col gap-2 sm:flex-row sm:items-center" resetOnOk>
          <input type="hidden" name="cotizacionId" value={cotizacionId} />
          <input type="hidden" name="path" value={path} />
          <input type="file" name="archivo" accept={ACCEPT_PRESUPUESTO} className="input" required />
          <Submit className="btn-secondary whitespace-nowrap">Subir presupuesto</Submit>
          <span className="text-xs text-slate-500">PDF o imagen, hasta {MAX_ADJUNTO_TEXTO}.</span>
        </ActionForm>
      )}
    </div>
  );
}
