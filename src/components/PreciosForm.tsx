// Campos comunes para cargar precios por renglón (cotización y compra directa).
type Renglon = { id: string; descripcion: string; detalle?: string | null; unidad: string; cantidad: number; precio: number | null; iva: number };

export function CamposCabecera({ moneda = "ARS", plazo, condicion, validez, numero }: { moneda?: string; plazo?: number | null; condicion?: string | null; validez?: number | null; numero?: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      <div><label className="label">Moneda</label><select name="moneda" defaultValue={moneda} className="input"><option>ARS</option><option>USD</option></select></div>
      <div><label className="label">Plazo entrega (días)</label><input name="plazoEntregaDias" type="number" min="0" defaultValue={plazo ?? ""} className="input" /></div>
      <div className="col-span-2 sm:col-span-1"><label className="label">Condición de pago</label><input name="condicionPago" defaultValue={condicion ?? ""} className="input" /></div>
      <div><label className="label">Validez (días)</label><input name="validezDias" type="number" min="0" defaultValue={validez ?? ""} className="input" /></div>
      <div><label className="label">N° de cotización</label><input name="numeroProveedor" defaultValue={numero ?? ""} className="input" /></div>
    </div>
  );
}

export function TablaPrecios({ renglones }: { renglones: Renglon[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr><th>Ítem</th><th className="w-28">Cantidad</th><th className="w-36">Precio unit. sin IVA</th><th className="w-24">IVA %</th></tr></thead>
        <tbody>
          {renglones.map((r) => (
            <tr key={r.id}>
              <td>{r.descripcion}{r.detalle && <div className="whitespace-pre-wrap text-xs text-slate-600">{r.detalle}</div>}<div className="text-xs text-slate-500">{r.unidad}</div><input type="hidden" name="itemId" value={r.id} /></td>
              <td><input name={`cant_${r.id}`} type="number" step="any" min="0" defaultValue={r.cantidad} className="input" /></td>
              <td><input name={`precio_${r.id}`} type="number" step="any" min="0" defaultValue={r.precio ?? ""} className="input" /></td>
              <td>
                <select name={`iva_${r.id}`} defaultValue={String(r.iva)} className="input">
                  {["21", "10.5", "27", "0"].map((v) => <option key={v} value={v}>{v.replace(".", ",")}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-slate-500">Dejá el precio vacío o en 0 si el proveedor no cotiza ese ítem. Los medicamentos suelen ir con IVA 0 % o 10,5 %, según el producto.</p>
    </div>
  );
}
