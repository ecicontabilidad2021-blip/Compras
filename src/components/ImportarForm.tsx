"use client";
import { startTransition, useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import type { EstadoImportacion } from "@/app/actions/importacion";

type Accion = (prev: EstadoImportacion, f: FormData) => Promise<EstadoImportacion>;

function Boton({ modo, children, className }: { modo: string; children: React.ReactNode; className: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" name="modo" value={modo} className={className} disabled={pending}>{pending ? "Procesando… (puede tardar un minuto)" : children}</button>;
}

export function ImportarForm({ action }: { action: Accion }) {
  const [state, formAction] = useActionState(action, undefined);
  const [reemplazar, setReemplazar] = useState(false);
  const r = state?.resultado;
  return (
    <div className="space-y-4">
      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          const data = new FormData(e.currentTarget, submitter);
          startTransition(() => formAction(data));
        }}
      >
        <h2 className="h2">2. Subí la planilla completa</h2>
        <input type="file" name="archivo" accept=".xlsx" required className="block text-sm" />
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="reemplazar" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} className="mt-1" />
          <span><b>Borrar los datos de ejemplo</b> y quedarme sólo con los de la planilla. Se borran todas las solicitudes, órdenes, recepciones, facturas, stock, proveedores, productos y usuarios de prueba. Se mantienen las reglas de aprobación y los parámetros.</span>
        </label>
        {reemplazar && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
            <p>Esto no se puede deshacer. La planilla tiene que incluir tu usuario con el rol Administrador: después de importar vas a tener que entrar de nuevo con ese usuario.</p>
            <label className="mt-2 block">Para importar, escribí <b>BORRAR</b>: <input name="confirmacion" className="input mt-1 max-w-40" autoComplete="off" /></label>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Boton modo="revisar" className="btn-secondary">Revisar sin guardar</Boton>
          <Boton modo="importar" className="btn-primary">Importar</Boton>
        </div>
        {state?.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</div>}
      </form>

      {r && (
        <div className="card space-y-3">
          {r.errores.length > 0 ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              Encontramos {r.errores.length >= 300 ? "300 o más" : r.errores.length} {r.errores.length === 1 ? "problema" : "problemas"}. <b>No se grabó nada.</b> Corregí la planilla y volvé a subirla. Conviene empezar por las primeras hojas: un error ahí puede generar otros más abajo.
            </div>
          ) : r.aplicado ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              Listo, se importaron {r.filas} filas.{r.reemplazo && <> Los datos de ejemplo se borraron. <a href="/login" className="font-semibold underline">Entrá de nuevo con tu usuario de la planilla</a>.</>}
            </div>
          ) : (
            <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
              La planilla está bien: {r.filas} filas sin errores. Todavía no se grabó nada; tocá <b>Importar</b> para cargarla.
            </div>
          )}
          {r.errores.length > 0 && (
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-500"><th className="pr-3">Hoja</th><th className="pr-3">Fila</th><th>Problema</th></tr></thead>
                <tbody>
                  {r.errores.map((e, i) => (
                    <tr key={i} className="border-t border-slate-100 align-top"><td className="pr-3 whitespace-nowrap">{e.hoja}</td><td className="pr-3">{e.fila ?? "–"}</td><td>{e.mensaje}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!r.avisos?.length && r.errores.length === 0 && (
            <details className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <summary className="cursor-pointer">{r.avisos.length} aviso(s) para revisar: no impiden la carga.</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{r.avisos.map((a, i) => <li key={i}>{a.hoja}, fila {a.fila}: {a.mensaje}</li>)}</ul>
            </details>
          )}
          {Object.keys(r.resumen).length > 0 && r.errores.length === 0 && (
            <table className="text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="pr-6">Hoja</th><th className="pr-6">Nuevos</th><th>Actualizados</th></tr></thead>
              <tbody>
                {Object.entries(r.resumen).map(([h, c]) => <tr key={h}><td className="pr-6">{h}</td><td className="pr-6">{c.nuevos}</td><td>{h === "Roles" ? "–" : c.actualizados}</td></tr>)}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
