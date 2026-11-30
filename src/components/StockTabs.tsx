import Link from "next/link";

const TABS = [
  ["/stock", "Stock"], ["/stock/movimientos", "Movimientos"], ["/stock/vencimientos", "Vencimientos"],
  ["/stock/reposicion", "Reposición sugerida"], ["/stock/controlados", "Libro de controlados"],
] as const;

export function StockTabs({ activo, extra }: { activo: string; extra?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex gap-1 overflow-x-auto rounded-lg bg-slate-200 p-1 text-sm">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className={`whitespace-nowrap rounded-md px-3 py-1.5 ${activo === href ? "bg-white font-semibold shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{label}</Link>
        ))}
      </div>
      {extra}
    </div>
  );
}
