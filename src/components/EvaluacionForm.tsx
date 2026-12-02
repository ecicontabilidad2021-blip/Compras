"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./forms";
import { evaluacionAction } from "@/app/actions/proveedores";
import { CALIFICACION, COLOR_CALIFICACION, CRITERIOS_DESEMPENO, CRITERIOS_INICIAL, RANGOS_DESEMPENO, RANGOS_INICIAL, calificacionDesempeno, calificacionInicial } from "@/lib/evaluacion";
import { ESTADO_PROVEEDOR } from "@/lib/labels";

type Props = {
  proveedorId: string;
  tipo: "INICIAL" | "DESEMPENO";
  periodo: string;
  periodos: string[];
  sugeridos: Record<string, number | undefined>;
  notas?: Record<string, string>;
};

export function EvaluacionForm({ proveedorId, tipo, periodo, periodos, sugeridos, notas = {} }: Props) {
  const criterios = tipo === "INICIAL" ? CRITERIOS_INICIAL : CRITERIOS_DESEMPENO;
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(criterios.map((c) => [c.clave, sugeridos[c.clave] !== undefined ? String(sugeridos[c.clave]) : ""])));
  const completos = criterios.every((c) => v[c.clave] !== "");
  const total = criterios.reduce((a, c) => a + (Number(v[c.clave]) || 0), 0);
  const calif = tipo === "INICIAL" ? calificacionInicial(total) : calificacionDesempeno(total);
  return (
    <ActionForm action={evaluacionAction} mostrarOk className="space-y-3">
      <input type="hidden" name="proveedorId" value={proveedorId} />
      <input type="hidden" name="tipo" value={tipo} />
      <div className="grid gap-2 sm:grid-cols-2">
        {criterios.map((c, i) => (
          <label key={c.clave} className="text-sm">
            <span className="label">{i + 1}. {c.nombre}{c.ayuda && <span className="font-normal text-slate-500"> · {c.ayuda}</span>}</span>
            {c.opciones ? (
              <select name={`c_${c.clave}`} value={v[c.clave]} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })} className="input" required>
                <option value="">Elegí…</option>
                {c.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto} ({o.valor})</option>)}
              </select>
            ) : (
              <input name={`c_${c.clave}`} type="number" min="0" max={c.max} value={v[c.clave]} onChange={(e) => setV({ ...v, [c.clave]: e.target.value })} className="input" required />
            )}
            {notas[c.clave] && <span className="mt-0.5 block text-xs text-slate-500">{notas[c.clave]}</span>}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <span>Puntaje {tipo === "INICIAL" ? "P" : "total"}: <b className="text-lg">{total}</b>{tipo === "DESEMPENO" && " / 8"}</span>
        {completos && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COLOR_CALIFICACION[calif]}`}>{CALIFICACION[calif]}</span>}
        <span className="text-xs text-slate-500">{tipo === "INICIAL" ? RANGOS_INICIAL : RANGOS_DESEMPENO}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <div><label className="label">Período</label>
          <select name="periodo" defaultValue={periodo} className="input">{periodos.map((p) => <option key={p}>{p}</option>)}</select>
        </div>
        <div><label className="label">Estado en el registro</label>
          <select name="resultado" defaultValue="" className="input">
            <option value="">No cambiar</option>
            {Object.entries(ESTADO_PROVEEDOR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2"><label className="label">Comité</label><input name="comite" className="input" placeholder="Integrantes" /></div>
        <div className="sm:col-span-4"><label className="label">Observaciones</label><input name="observaciones" className="input" /></div>
        {tipo === "INICIAL" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiereVisita" /> Requiere visita</label>}
      </div>
      <p className="text-xs text-slate-500">Si ya hay una evaluación {tipo === "INICIAL" ? "inicial" : "de desempeño"} de ese período, se reemplaza.</p>
      <Submit className="btn-primary">Registrar evaluación</Submit>
    </ActionForm>
  );
}
