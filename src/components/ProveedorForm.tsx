import { agruparCategorias } from "./OpcionesCategoria";
import { ActionForm, Submit } from "./forms";
import { guardarProveedorAction } from "@/app/actions/proveedores";
import { CONDICION_IVA, ESTADO_PROVEEDOR } from "@/lib/labels";

type P = {
  id?: string; razonSocial?: string; nombreFantasia?: string | null; cuit?: string; condicionIva?: string; domicilio?: string | null;
  localidad?: string | null; codigoPostal?: string | null; fax?: string | null; emailOC?: string | null; telefono?: string | null; condicionPago?: string | null; esFarmacia?: boolean;
  estado?: string; observaciones?: string | null; categorias?: { id: string }[]; esCritico?: boolean; anioAlta?: number | null;
};

export function ProveedorForm({ p = {}, categorias }: { p?: P; categorias: { id: string; nombre: string; padreId: string | null; esCritica?: boolean }[] }) {
  const { grupos, sueltas } = agruparCategorias(categorias);
  const sel = new Set((p.categorias ?? []).map((c) => c.id));
  return (
    <ActionForm action={guardarProveedorAction} className="card space-y-4">
      {p.id && <input type="hidden" name="id" value={p.id} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2"><label className="label">Razón social</label><input name="razonSocial" defaultValue={p.razonSocial} className="input" required /></div>
        <div><label className="label">CUIT</label><input name="cuit" defaultValue={p.cuit} className="input" placeholder="30-12345678-9" required /></div>
        <div><label className="label">Nombre de fantasía</label><input name="nombreFantasia" defaultValue={p.nombreFantasia ?? ""} className="input" /></div>
        <div><label className="label">Condición frente al IVA</label>
          <select name="condicionIva" defaultValue={p.condicionIva ?? "RESPONSABLE_INSCRIPTO"} className="input">{Object.entries(CONDICION_IVA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div><label className="label">Estado en el registro</label>
          <select name="estado" defaultValue={p.estado ?? "POTENCIAL"} className="input">{Object.entries(ESTADO_PROVEEDOR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div><label className="label">Domicilio</label><input name="domicilio" defaultValue={p.domicilio ?? ""} className="input" /></div>
        <div><label className="label">Localidad</label><input name="localidad" defaultValue={p.localidad ?? ""} className="input" /></div>
        <div><label className="label">Código postal</label><input name="codigoPostal" defaultValue={p.codigoPostal ?? ""} className="input" /></div>
        <div><label className="label">Teléfono</label><input name="telefono" defaultValue={p.telefono ?? ""} className="input" /></div>
        <div><label className="label">Fax</label><input name="fax" defaultValue={p.fax ?? ""} className="input" /></div>
        <div><label className="label">Email para OC y cotizaciones</label><input name="emailOC" type="email" defaultValue={p.emailOC ?? ""} className="input" /></div>
        <div><label className="label">Condición de pago habitual</label><input name="condicionPago" defaultValue={p.condicionPago ?? ""} className="input" /></div>
        <div><label className="label">Proveedor desde (año)</label><input name="anioAlta" type="number" min="1900" max="2100" defaultValue={p.anioAlta ?? ""} className="input" placeholder="Ej.: 2015" /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="esFarmacia" defaultChecked={p.esFarmacia} /> Es farmacia (puede vender psicofármacos)</label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="esCritico" defaultChecked={p.esCritico ?? false} className="mt-1" /><span><b>Proveedor crítico</b> para la operación (lo define el comité).{categorias.some((c) => c.esCritica && sel.has(c.id)) && <span className="block text-xs text-slate-500">Sugerido: provee {categorias.filter((c) => c.esCritica && sel.has(c.id)).map((c) => c.nombre).join(", ")}, categoría crítica.</span>}</span></label>
      </div>
      <div>
        <span className="label">Categorías que provee</span>
        <div className="space-y-3">
          {[...grupos.map(({ grupo, hijas }) => ({ titulo: grupo.nombre, cats: hijas })), ...(sueltas.length ? [{ titulo: grupos.length ? "Otras" : "", cats: sueltas }] : [])].map((g) => (
            <div key={g.titulo}>
              {g.titulo && <p className="text-xs font-semibold text-slate-500">{g.titulo}</p>}
              <div className="grid gap-1 sm:grid-cols-3">
                {g.cats.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="categoriaId" value={c.id} defaultChecked={sel.has(c.id)} /> {c.nombre}</label>)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div><label className="label">Observaciones</label><textarea name="observaciones" defaultValue={p.observaciones ?? ""} className="input" rows={2} /></div>
      <div className="flex justify-end"><Submit>Guardar proveedor</Submit></div>
    </ActionForm>
  );
}
