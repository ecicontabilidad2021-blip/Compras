// Barras horizontales de una sola serie (magnitud). Color único, valores en tinta de texto.
const AZUL = "#008c32"; // verde institucional ECI

export function Barras({ datos, formato, vacio = "Sin datos en el período.", max: maxFijo }: {
  datos: { k: string; v: number; href?: string }[];
  formato: (n: number) => string;
  vacio?: string;
  max?: number;
}) {
  if (!datos.length || datos.every((d) => d.v === 0)) return <p className="text-sm text-slate-500">{vacio}</p>;
  const max = maxFijo ?? Math.max(...datos.map((d) => d.v));
  return (
    <table className="w-full text-sm">
      <tbody>
        {datos.map((d) => {
          const pct = max > 0 ? (d.v / max) * 100 : 0;
          return (
            <tr key={d.k} title={`${d.k}: ${formato(d.v)}`} className="group">
              <td className="w-2/5 max-w-0 truncate py-1 pr-2 text-slate-700 group-hover:text-slate-950">{d.href ? <a href={d.href} className="link">{d.k}</a> : d.k}</td>
              <td className="py-1">
                <div className="flex items-center gap-2">
                  <div className="h-3 flex-1">
                    <div className="h-3 rounded-r" style={{ width: `${Math.max(pct, d.v > 0 ? 1 : 0)}%`, background: AZUL, opacity: 0.9 }} />
                  </div>
                  <span className="w-28 shrink-0 text-right tabular-nums text-slate-700">{formato(d.v)}</span>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Columnas verticales por mes (una serie). */
export function Columnas({ datos, formato, etiqueta }: { datos: { k: string; v: number }[]; formato: (n: number) => string; etiqueta: (k: string) => string }) {
  const max = Math.max(1, ...datos.map((d) => d.v));
  return (
    <div>
      <div className="flex h-40 items-end gap-1 border-b border-slate-300">
        {datos.map((d) => (
          <div key={d.k} className="group relative flex h-full flex-1 items-end justify-center" title={`${etiqueta(d.k)}: ${formato(d.v)}`}>
            <div className="w-full max-w-12 rounded-t group-hover:opacity-100" style={{ height: `${(d.v / max) * 100}%`, background: AZUL, opacity: 0.85 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-center text-xs text-slate-500">
        {datos.map((d) => <div key={d.k} className="flex-1 truncate">{etiqueta(d.k)}</div>)}
      </div>
    </div>
  );
}
