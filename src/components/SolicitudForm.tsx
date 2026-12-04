"use client";
import { OpcionesCategoria } from "@/components/OpcionesCategoria";
import { useMemo, useState } from "react";
import { ActionForm, Submit } from "./forms";
import type { Resultado } from "@/lib/actions";
import { ROL } from "@/lib/labels";

type Opcion = { id: string; nombre: string };
type Unidad = { id: string; codigo: string; sedeId: string; tipo: string; estado: string };
type Centro = { id: string; codigo: string; nombre: string; areaId: string; sedeId: string | null; responsableId: string | null; responsable: string | null };
type Area = { id: string; nombre: string; padreId: string | null; gerencia: string; jefeId: string | null; jefe: string | null };
type Regla = { nombre: string; montoDesde: number; montoHasta: number | null; roles: string[] };
type Producto = { id: string; codigo: string; descripcion: string; unidadMedida: string; precio: number | null; moneda: "ARS" | "USD"; controlado: string; categoria: string };
type Categoria = { id: string; nombre: string; padreId: string | null; esServicio: boolean; exigeLote: boolean };
type Item = { productoId: string | null; generico: boolean; categoriaId: string; descripcion: string; detalle: string; cantidad: string; unidadMedida: string; precioEstimado: string; moneda: "ARS" | "USD" };

export type SolicitudInicial = {
  id?: string;
  sedeId: string;
  unidadId: string;
  areaId: string;
  centroCostoId: string;
  prioridad: string;
  origen: string;
  justificacion: string;
  motivoCritico: string;
  fechaNecesaria: string;
  items: Item[];
};

const vacio = (generico = false): Item => ({ productoId: null, generico, categoriaId: "", descripcion: "", detalle: "", cantidad: "1", unidadMedida: "unidad", precioEstimado: "", moneda: "ARS" });
const fmt = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(n);

export function SolicitudForm({
  action, sedes, unidades, areas, centros, productos, categorias, inicial, tipoCambio, reglas, usuarioId,
}: {
  action: (p: Resultado, f: FormData) => Promise<Resultado>;
  sedes: Opcion[]; unidades: Unidad[]; areas: Area[]; centros: Centro[]; productos: Producto[]; categorias: Categoria[];
  inicial: SolicitudInicial; tipoCambio: number | null; reglas: Regla[]; usuarioId: string;
}) {
  const [d, setD] = useState(inicial);
  // Dos desplegables: la gerencia/área y, si tiene, el sector. Lo que se guarda (areaId) es el sector o el área.
  const inicialArea = areas.find((a) => a.id === inicial.areaId);
  const [areaSel, setAreaSel] = useState(inicialArea ? inicialArea.padreId ?? inicialArea.id : "");
  const raices = areas.filter((a) => !a.padreId);
  const sectores = areas.filter((a) => a.padreId && a.padreId === areaSel);
  const areaTieneCentros = centros.some((c) => c.areaId === areaSel);
  const elegirArea = (id: string) => {
    setAreaSel(id);
    const tiene = areas.some((a) => a.padreId === id);
    setD((x) => ({ ...x, areaId: tiene ? "" : id, centroCostoId: "" }));
  };
  const [items, setItems] = useState<Item[]>(inicial.items.length ? inicial.items : [vacio()]);
  const set = (k: keyof SolicitudInicial, v: string) => setD((x) => ({ ...x, [k]: v }));
  const porTexto = useMemo(() => new Map(productos.map((p) => [`${p.codigo} – ${p.descripcion}`, p])), [productos]);

  const unidadesSede = unidades.filter((u) => u.sedeId === d.sedeId);
  const centrosArea = centros.filter((c) => c.areaId === d.areaId && (!c.sedeId || c.sedeId === d.sedeId));
  const total = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precioEstimado) || 0) * (i.moneda === "USD" ? tipoCambio ?? 0 : 1), 0);
  const controlados = items.some((i) => productos.find((p) => p.id === i.productoId)?.controlado !== "NO" && i.productoId);

  const setItem = (idx: number, patch: Partial<Item>) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
  const elegirProducto = (idx: number, texto: string) => {
    const p = porTexto.get(texto);
    if (p) setItem(idx, { productoId: p.id, descripcion: p.descripcion, unidadMedida: p.unidadMedida, precioEstimado: p.precio?.toString() ?? "", moneda: p.moneda });
    else setItem(idx, { productoId: null, descripcion: texto });
  };
  const cambiarModo = (idx: number, generico: boolean) =>
    setItem(idx, generico
      ? { generico: true, productoId: null, categoriaId: "" }
      : { generico: false, productoId: null, categoriaId: "", descripcion: "", unidadMedida: "unidad", precioEstimado: "" });

  const itemsJson = JSON.stringify(items.filter((i) => i.descripcion.trim()).map((i) => ({
    productoId: i.productoId, categoriaId: i.productoId ? null : i.categoriaId || null, descripcion: i.descripcion, detalle: i.detalle,
    cantidad: i.cantidad, unidadMedida: i.unidadMedida, moneda: i.moneda, precioEstimado: i.precioEstimado === "" ? null : i.precioEstimado,
  })));
  const hayGenericos = items.some((i) => !i.productoId && i.descripcion.trim());

  return (
    <ActionForm action={action} className="space-y-4">
      {d.id && <input type="hidden" name="id" value={d.id} />}
      <input type="hidden" name="items" value={itemsJson} />

      <div className="card grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="label">Sede de destino</label>
          <select className="input" name="sedeId" value={d.sedeId} onChange={(e) => { set("sedeId", e.target.value); set("unidadId", ""); }} required>
            <option value="">Elegí…</option>
            {sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Unidad móvil (opcional)</label>
          <select className="input" name="unidadId" value={d.unidadId} onChange={(e) => set("unidadId", e.target.value)}>
            <option value="">— Sin unidad —</option>
            {unidadesSede.map((u) => <option key={u.id} value={u.id}>{u.codigo}{u.estado !== "OPERATIVA" ? " (fuera de servicio)" : ""}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Fecha necesaria</label>
          <input className="input" type="date" name="fechaNecesaria" value={d.fechaNecesaria} onChange={(e) => set("fechaNecesaria", e.target.value)} />
        </div>
        <div>
          <label className="label">Gerencia / área</label>
          <select className="input" value={areaSel} onChange={(e) => elegirArea(e.target.value)} required>
            <option value="">Elegí…</option>
            {raices.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Sector</label>
          <input type="hidden" name="areaId" value={d.areaId} />
          {sectores.length ? (
            <select className="input" value={d.areaId === areaSel ? "_area" : d.areaId} onChange={(e) => setD((x) => ({ ...x, areaId: e.target.value === "_area" ? areaSel : e.target.value, centroCostoId: "" }))} required>
              <option value="">Elegí…</option>
              {sectores.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              {areaTieneCentros && <option value="_area">General del área</option>}
            </select>
          ) : (
            <select className="input" disabled value=""><option value="">{areaSel ? "El área no tiene sectores" : "Elegí primero el área"}</option></select>
          )}
        </div>
        <div>
          <label className="label">Centro de costo</label>
          <select className="input" name="centroCostoId" value={d.centroCostoId} onChange={(e) => set("centroCostoId", e.target.value)} required>
            <option value="">Elegí…</option>
            {centrosArea.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre}</option>)}
          </select>
        </div>
        <LineaAutorizacion areas={areas} reglas={reglas} areaId={d.areaId} centro={centros.find((c) => c.id === d.centroCostoId)} monto={total} usuarioId={usuarioId} />
        <div>
          <label className="label">Origen</label>
          <select className="input" name="origen" value={d.origen} onChange={(e) => set("origen", e.target.value)}>
            <option value="PROGRAMADA">Programada (planificación)</option>
            <option value="NECESIDAD_ACTUAL">Necesidad actual</option>
          </select>
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="label">Prioridad</label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[
              ["NORMAL", "Normal", "Circuito de aprobación completo."],
              ["URGENTE", "Urgente", "Mismo circuito, aviso inmediato a los aprobadores."],
              ["CRITICA", "Crítica – unidad fuera de servicio", "Se compra ya y se aprueba después. Motivo obligatorio."],
            ].map(([v, t, desc]) => (
              <label key={v} className={`cursor-pointer rounded-lg border p-3 text-sm ${d.prioridad === v ? (v === "CRITICA" ? "border-red-600 bg-red-50" : v === "URGENTE" ? "border-amber-500 bg-amber-50" : "border-brand-600 bg-brand-50") : "border-slate-200"}`}>
                <input type="radio" name="prioridad" value={v} checked={d.prioridad === v} onChange={() => set("prioridad", v)} className="mr-2" />
                <span className="font-semibold">{t}</span>
                <span className="mt-1 block text-xs text-slate-600">{desc}</span>
              </label>
            ))}
          </div>
        </div>
        {d.prioridad === "CRITICA" && (
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="label text-red-700">Motivo de la compra crítica (obligatorio)</label>
            <textarea className="input border-red-300" name="motivoCritico" rows={2} value={d.motivoCritico} onChange={(e) => set("motivoCritico", e.target.value)} placeholder="Ej.: UTIM 03 fuera de servicio por…" />
            {!d.unidadId && <p className="mt-1 text-xs text-red-700">Elegí la unidad móvil afectada.</p>}
          </div>
        )}
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="label">Justificación</label>
          <textarea className="input" name="justificacion" rows={2} value={d.justificacion} onChange={(e) => set("justificacion", e.target.value)} required />
        </div>
      </div>

      <div className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="h2 mb-0">Ítems</h2>
          <div className="text-right text-sm">
            <div className="text-slate-500">Monto estimado (sin IVA)</div>
            <div className="text-lg font-bold">{fmt(total)}</div>
          </div>
        </div>
        <datalist id="productos">
          {productos.map((p) => <option key={p.id} value={`${p.codigo} – ${p.descripcion}`} />)}
        </datalist>
        <div className="space-y-3">
          {items.map((it, idx) => (
            <div key={idx} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-12">
              <div className="col-span-2 flex flex-wrap items-center gap-1 sm:col-span-12">
                <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-xs font-medium" role="group" aria-label="Tipo de ítem">
                  <button type="button" onClick={() => cambiarModo(idx, false)} className={`px-3 py-1.5 ${!it.generico ? "bg-brand-700 text-white" : "bg-white text-slate-700"}`}>Del catálogo</button>
                  <button type="button" onClick={() => cambiarModo(idx, true)} className={`px-3 py-1.5 ${it.generico ? "bg-amber-600 text-white" : "bg-white text-slate-700"}`}>Genérico (sin código)</button>
                </div>
                {it.productoId ? (
                  <span className="ml-1 text-xs text-slate-500">
                    {productos.find((p) => p.id === it.productoId)?.categoria}
                    {productos.find((p) => p.id === it.productoId)?.controlado !== "NO" && <b className="ml-1 text-red-700">Controlado</b>}
                  </span>
                ) : !it.generico && it.descripcion ? (
                  <span className="ml-1 text-xs text-amber-700">No está en el catálogo: elegilo de la lista o pasalo a Genérico.</span>
                ) : null}
              </div>
              {it.generico ? (
                <>
                  <div className="col-span-2 sm:col-span-5">
                    <label className="label">Producto o servicio (descripción)</label>
                    <input className="input" placeholder="Ej.: Reparación de aire acondicionado de la base" value={it.descripcion} onChange={(e) => setItem(idx, { descripcion: e.target.value })} />
                  </div>
                  <div className="col-span-2 sm:col-span-7">
                    <label className="label">Categoría</label>
                    <select className="input" value={it.categoriaId} onChange={(e) => setItem(idx, { categoriaId: e.target.value })}>
                      <option value="">Elegí…</option>
                      <OpcionesCategoria categorias={categorias.filter((c) => !categorias.some((x) => x.padreId === c.id))} servicio />
                    </select>
                  </div>
                </>
              ) : (
                <div className="col-span-2 sm:col-span-12">
                  <label className="label">Producto del catálogo</label>
                  <input
                    className="input" list="productos" placeholder="Buscá por código o descripción"
                    value={it.productoId ? `${productos.find((p) => p.id === it.productoId)?.codigo} – ${it.descripcion}` : it.descripcion}
                    onChange={(e) => elegirProducto(idx, e.target.value)}
                  />
                </div>
              )}
              <div className="sm:col-span-3">
                <label className="label">Cantidad</label>
                <input className="input" type="number" min="0" step="any" value={it.cantidad} onChange={(e) => setItem(idx, { cantidad: e.target.value })} />
              </div>
              <div className="sm:col-span-3">
                <label className="label">Unidad</label>
                <input className="input" value={it.unidadMedida} readOnly={!!it.productoId} placeholder="unidad, caja, hora, servicio…" onChange={(e) => setItem(idx, { unidadMedida: e.target.value })} />
              </div>
              <div className="sm:col-span-3">
                <label className="label">Precio unit. estimado</label>
                <input className="input" type="number" min="0" step="any" value={it.precioEstimado} onChange={(e) => setItem(idx, { precioEstimado: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Moneda</label>
                <select className="input" value={it.moneda} onChange={(e) => setItem(idx, { moneda: e.target.value as "ARS" | "USD" })}>
                  <option>ARS</option><option>USD</option>
                </select>
              </div>
              <div className="flex items-end sm:col-span-1">
                <button type="button" className="btn-secondary w-full" onClick={() => setItems((xs) => xs.length > 1 ? xs.filter((_, i) => i !== idx) : [vacio()])} aria-label="Quitar ítem">✕</button>
              </div>
              <div className="col-span-2 sm:col-span-12">
                <label className="label">Detalle / especificaciones (opcional)</label>
                <textarea className="input" rows={2} value={it.detalle} onChange={(e) => setItem(idx, { detalle: e.target.value })}
                  placeholder={it.generico ? "Ej.: equipo split 3000 frigorías, incluye carga de gas y limpieza de filtros" : "Ej.: marca preferida, presentación, medida, modelo compatible…"} />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => setItems((xs) => [...xs, vacio()])}>+ Ítem del catálogo</button>
          <button type="button" className="btn-secondary" onClick={() => setItems((xs) => [...xs, vacio(true)])}>+ Ítem genérico (producto o servicio sin código)</button>
        </div>
        {hayGenericos && <p className="mt-2 text-xs text-slate-500">Los ítems genéricos se cotizan, compran, reciben y facturan igual que los del catálogo, pero no suman al stock. Compras puede vincularlos después a un producto del catálogo.</p>}
        {items.some((i) => i.moneda === "USD") && <p className="mt-2 text-xs text-slate-500">Los precios en dólares se convierten a {tipoCambio ? `$ ${tipoCambio}` : "(sin tipo de cambio cargado)"} por US$.</p>}
        {controlados && <p className="mt-2 text-sm text-red-700">Hay medicamentos controlados: después de guardar, adjuntá la receta a la solicitud (PES-03 6.3.2.6).</p>}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Submit className="btn-secondary">Guardar borrador</Submit>
        <button type="submit" name="_enviar" value="1" className={d.prioridad === "CRITICA" ? "btn-danger" : "btn-primary"}>
          {d.prioridad === "CRITICA" ? "Guardar y enviar como Crítica" : "Guardar y enviar a aprobación"}
        </button>
      </div>
    </ActionForm>
  );
}

/**
 * Vista previa de quién aprueba, con la misma lógica que el circuito (lib/solicitudes.ts → armarCircuito):
 * jefe del sector (o del área), gerencia de la que depende el área desde $500.000 y Dirección/GAF arriba.
 * Es orientativa: el circuito real se arma al enviar, con el monto y las reglas por categoría.
 */
function LineaAutorizacion({ areas, reglas, areaId, centro, monto, usuarioId }: {
  areas: Area[]; reglas: Regla[]; areaId: string; centro?: Centro; monto: number; usuarioId: string;
}) {
  const area = areas.find((a) => a.id === areaId);
  if (!area) return null;
  const padre = area.padreId ? areas.find((a) => a.id === area.padreId) : undefined;
  const gerencia = padre?.gerencia ?? area.gerencia;
  const aplican = reglas.filter((r) => (r.montoDesde === 0 || monto > r.montoDesde) && (r.montoHasta === null || monto <= r.montoHasta));
  const otraIncluye = (r: Regla, rol: string) => aplican.some((o) => o !== r && o.roles.includes(rol));
  const roles = (rs: string[]) => rs.map((x) => ROL[x] ?? x).join(" o ");
  const pasos: { nivel: string; quien: string }[] = [];
  for (const r of aplican) {
    let quien: string;
    if (r.roles.includes("JEFE_AREA")) {
      const jefe = [area, padre].find((a) => a?.jefeId && a.jefeId !== usuarioId);
      if (jefe) quien = `${jefe.jefe} (jefe de ${jefe.nombre})`;
      else if (gerencia !== "GERENTE_OPERACIONES" && otraIncluye(r, gerencia)) continue;
      else quien = `${ROL[gerencia]} (reemplaza al jefe)`;
    } else if (r.roles.includes("RESPONSABLE_CC")) {
      quien = centro?.responsable && centro.responsableId !== usuarioId ? `${centro.responsable} (responsable del centro de costo)` : "Gerente de administración y finanzas o Dirección";
    } else if (r.roles.includes("GERENTE_OPERACIONES") && gerencia !== "GERENTE_OPERACIONES") {
      if (otraIncluye(r, gerencia)) continue;
      quien = roles(r.roles.map((x) => (x === "GERENTE_OPERACIONES" ? gerencia : x)));
    } else quien = roles(r.roles);
    if (pasos.some((p) => p.quien === quien)) continue;
    pasos.push({ nivel: r.nombre, quien });
  }
  const siguientes = reglas.filter((r) => r.montoDesde > 0 && monto <= r.montoDesde && !r.roles.includes("JEFE_AREA"));
  return (
    <div className="rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm sm:col-span-2 lg:col-span-3">
      <p className="font-semibold text-brand-900">Línea de autorización · {padre ? `${padre.nombre} › ${area.nombre}` : area.nombre} · depende de {ROL[gerencia]}</p>
      <ol className="mt-1 list-decimal pl-5 text-slate-700">
        {pasos.map((p, i) => <li key={i}><span className="text-slate-500">{p.nivel}:</span> {p.quien}</li>)}
      </ol>
      {siguientes.length > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          Si el monto supera {siguientes.map((r) => `${fmt(r.montoDesde)} (${r.roles.includes("GERENTE_OPERACIONES") ? ROL[gerencia] : roles(r.roles)})`).join(", ")}, se suma ese nivel.
        </p>
      )}
    </div>
  );
}
