"use client";
import { useState } from "react";
import { ActionForm, Submit } from "./forms";
import type { Resultado } from "@/lib/actions";

type Op = { id: string; nombre: string };
type Prod = { id: string; codigo: string; descripcion: string; controlado: string; exigeLote: boolean };
type LoteStock = { sedeId: string; productoId: string; loteId: string | null; numero: string | null; vencimiento: string | null; vencido: boolean; cantidad: number };
type Unidad = { id: string; codigo: string; sedeId: string };

const TIPOS = [
  ["EGRESO_UNIDAD", "Entrega a unidad móvil (reposición de caja)"],
  ["EGRESO_CONSUMO", "Consumo / uso en la base"],
  ["TRANSFERENCIA", "Transferencia a otra sede"],
  ["RECUENTO", "Recuento / ajuste de inventario"],
  ["BAJA_VENCIMIENTO", "Baja por vencimiento"],
  ["BAJA_ROTURA", "Baja por rotura o pérdida"],
] as const;

export function MovimientoForm({ action, sedes, todasSedes, productos, lotes, unidades, inicial }: {
  action: (p: Resultado, f: FormData) => Promise<Resultado>;
  sedes: Op[]; todasSedes: Op[]; productos: Prod[]; lotes: LoteStock[]; unidades: Unidad[];
  inicial: { tipo?: string; sedeId?: string; productoId?: string };
}) {
  const [tipo, setTipo] = useState(inicial.tipo ?? "EGRESO_UNIDAD");
  const [sedeId, setSede] = useState(inicial.sedeId ?? (sedes.length === 1 ? sedes[0].id : ""));
  const [productoId, setProd] = useState(inicial.productoId ?? "");
  const [texto, setTexto] = useState(() => {
    const p = productos.find((x) => x.id === inicial.productoId);
    return p ? `${p.codigo} – ${p.descripcion}` : "";
  });
  const prod = productos.find((p) => p.id === productoId);
  const ls = lotes.filter((l) => l.sedeId === sedeId && l.productoId === productoId);
  const total = ls.reduce((a, l) => a + l.cantidad, 0);
  const controlado = prod && prod.controlado !== "NO";
  const esBaja = tipo.startsWith("BAJA");

  return (
    <ActionForm action={action} className="card space-y-4">
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="productoId" value={productoId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label">Tipo de movimiento</label>
          <div className="grid gap-2 sm:grid-cols-3">
            {TIPOS.map(([v, t]) => (
              <label key={v} className={`cursor-pointer rounded-lg border p-2 text-sm ${tipo === v ? "border-brand-600 bg-brand-50 font-semibold" : "border-slate-200"}`}>
                <input type="radio" className="mr-2" checked={tipo === v} onChange={() => setTipo(v)} />{t}
              </label>
            ))}
          </div>
        </div>
        <div>
          <label className="label">{tipo === "TRANSFERENCIA" ? "Sede de origen" : "Sede"}</label>
          <select name="sedeId" className="input" value={sedeId} onChange={(e) => setSede(e.target.value)} required>
            <option value="">Elegí…</option>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Producto</label>
          <input className="input" list="prods" value={texto} placeholder="Código o descripción"
            onChange={(e) => { setTexto(e.target.value); const p = productos.find((x) => `${x.codigo} – ${x.descripcion}` === e.target.value); setProd(p?.id ?? ""); }} />
          <datalist id="prods">{productos.map((p) => <option key={p.id} value={`${p.codigo} – ${p.descripcion}`} />)}</datalist>
          {prod && sedeId && tipo !== "RECUENTO" && <p className="mt-1 text-xs text-slate-500">Stock en la sede: <b>{total}</b></p>}
        </div>

        {tipo === "TRANSFERENCIA" && (
          <div>
            <label className="label">Sede de destino</label>
            <select name="destinoId" className="input" required>
              <option value="">Elegí…</option>
              {todasSedes.filter((s) => s.id !== sedeId).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </div>
        )}

        {tipo !== "RECUENTO" ? (
          <div>
            <label className="label">Lote</label>
            <select name="loteId" className="input" defaultValue="">
              <option value="">{esBaja ? "Elegí el lote…" : "Automático (vence primero)"}</option>
              {ls.map((l) => <option key={l.loteId ?? "sin"} value={l.loteId ?? ""}>{l.numero ? `${l.numero} · vto. ${l.vencimiento}${l.vencido ? " (VENCIDO)" : ""}` : "Sin lote"} · {l.cantidad} u.</option>)}
            </select>
          </div>
        ) : (
          <>
            <div><label className="label">Lote {prod?.exigeLote && "(obligatorio)"}</label><input name="loteNumero" className="input" list="lotesExist" />
              <datalist id="lotesExist">{ls.map((l) => l.numero && <option key={l.numero} value={l.numero}>{`saldo ${l.cantidad}`}</option>)}</datalist>
            </div>
            <div><label className="label">Vencimiento (sólo lote nuevo)</label><input name="vencimiento" type="date" className="input" /></div>
          </>
        )}

        <div>
          <label className="label">{tipo === "RECUENTO" ? "Cantidad contada en el lote" : "Cantidad"}</label>
          <input name="cantidad" type="number" step="any" min="0" className="input" required />
        </div>

        {tipo === "EGRESO_UNIDAD" && (
          <div>
            <label className="label">Unidad móvil</label>
            <select name="unidadId" className="input" required>
              <option value="">Elegí…</option>
              {unidades.filter((x) => !sedeId || x.sedeId === sedeId).map((x) => <option key={x.id} value={x.id}>{x.codigo}</option>)}
            </select>
          </div>
        )}

        {controlado && !esBaja && tipo !== "RECUENTO" && tipo !== "TRANSFERENCIA" && (
          <div className="grid gap-3 rounded-lg border border-red-200 bg-red-50 p-3 sm:col-span-2 sm:grid-cols-3">
            <p className="text-sm text-red-800 sm:col-span-3">Psicofármaco: queda registrado en el libro de controlados.</p>
            <div><label className="label">Médico que prescribe</label><input name="medico" className="input" required /></div>
            <div><label className="label">N° de receta o ficha</label><input name="receta" className="input" required /></div>
            <div><label className="label">Paciente / N° de servicio</label><input name="paciente" className="input" required /></div>
          </div>
        )}

        <div className="sm:col-span-2">
          <label className="label">{esBaja || tipo === "RECUENTO" ? "Motivo (obligatorio)" : "Observaciones"}</label>
          <input name="motivo" className="input" required={esBaja || tipo === "RECUENTO"} />
        </div>
        {tipo === "RECUENTO" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="inicial" /> Es la carga de inventario inicial</label>}
      </div>
      <div className="flex justify-end"><Submit>Registrar</Submit></div>
    </ActionForm>
  );
}
