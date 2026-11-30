import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { COLOR_CONTROL, COLOR_PAGO, ESTADO_CONTROL, ESTADO_PAGO } from "@/lib/labels";
import { fecha, money, diasHasta } from "@/lib/format";
import { PageHeader, Filtros, Badge, Empty } from "@/components/ui";

export default async function Facturas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireRol("TESORERIA", "GERENTE_AF", "COMPRAS");
  const where: Prisma.FacturaWhereInput = {
    ...(sp.pago ? { estadoPago: sp.pago as never } : { estadoPago: { not: "ANULADA" } }),
    ...(sp.control ? { estadoControl: sp.control as never } : {}),
    ...(sp.vencidas ? { estadoPago: { in: ["PENDIENTE", "PROGRAMADA"] as ("PENDIENTE" | "PROGRAMADA")[] }, fechaEstimadaPago: { lt: new Date() } } : {}),
    ...(sp.proveedor ? { proveedorId: sp.proveedor } : {}),
    ...(sp.q ? { OR: [{ numero: { contains: sp.q } }, { orden: { numero: { contains: sp.q, mode: "insensitive" } } }, { proveedor: { razonSocial: { contains: sp.q, mode: "insensitive" } } }] } : {}),
  };
  const [facturas, proveedores, pendientes] = await Promise.all([
    prisma.factura.findMany({ where, include: { proveedor: true, orden: true, pagos: true }, orderBy: { fechaEstimadaPago: "asc" }, take: 300 }),
    prisma.proveedor.findMany({ orderBy: { razonSocial: "asc" }, select: { id: true, razonSocial: true } }),
    prisma.factura.findMany({ where: { estadoPago: { in: ["PENDIENTE", "PROGRAMADA"] } }, include: { pagos: true } }),
  ]);
  const saldo = (f: { total: Prisma.Decimal; pagos: { importe: Prisma.Decimal }[] }) => Number(f.total) - f.pagos.reduce((a, p) => a + Number(p.importe), 0);
  const ars = pendientes.filter((f) => f.moneda === "ARS");
  const vencido = ars.filter((f) => diasHasta(f.fechaProgramada ?? f.fechaEstimadaPago) < 0).reduce((a, f) => a + saldo(f), 0);
  const prox7 = ars.filter((f) => { const d = diasHasta(f.fechaProgramada ?? f.fechaEstimadaPago); return d >= 0 && d <= 7; }).reduce((a, f) => a + saldo(f), 0);
  const prox30 = ars.filter((f) => { const d = diasHasta(f.fechaProgramada ?? f.fechaEstimadaPago); return d > 7 && d <= 30; }).reduce((a, f) => a + saldo(f), 0);
  return (
    <>
      <PageHeader title="Facturas y pagos" actions={<Link href="/facturas/nueva" className="btn-primary">+ Cargar factura</Link>} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card border-red-300"><div className="text-xs font-semibold uppercase text-slate-500">Pagos vencidos</div><div className="text-xl font-bold text-red-700">{money(vencido)}</div></div>
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Próximos 7 días</div><div className="text-xl font-bold">{money(prox7)}</div></div>
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">De 8 a 30 días</div><div className="text-xl font-bold">{money(prox30)}</div></div>
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Con diferencias</div><div className="text-xl font-bold">{pendientes.filter((f) => f.estadoControl === "CON_DIFERENCIAS").length}</div></div>
      </div>
      <Filtros limpiar="/facturas">
        <div><label className="label">Buscar</label><input className="input" name="q" defaultValue={sp.q} placeholder="N° factura, OC, proveedor" /></div>
        <div><label className="label">Pago</label><select className="input" name="pago" defaultValue={sp.pago ?? ""}><option value="">Vigentes</option>{Object.entries(ESTADO_PAGO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="label">Control</label><select className="input" name="control" defaultValue={sp.control ?? ""}><option value="">Todos</option>{Object.entries(ESTADO_CONTROL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="label">Proveedor</label><select className="input" name="proveedor" defaultValue={sp.proveedor ?? ""}><option value="">Todos</option>{proveedores.map((p) => <option key={p.id} value={p.id}>{p.razonSocial}</option>)}</select></div>
      </Filtros>
      {!facturas.length ? <Empty>No hay facturas.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Comprobante</th><th>Fecha</th><th>Proveedor</th><th>OC</th><th className="text-right">Total</th><th className="text-right">Saldo</th><th>Pago estimado</th><th>Control</th><th>Pago</th></tr></thead>
            <tbody>
              {facturas.map((f) => {
                const d = diasHasta(f.fechaProgramada ?? f.fechaEstimadaPago);
                const abierta = f.estadoPago === "PENDIENTE" || f.estadoPago === "PROGRAMADA";
                return (
                  <tr key={f.id}>
                    <td><Link className="link font-medium" href={`/facturas/${f.id}`}>{f.tipo} {f.puntoVenta}-{f.numero}</Link></td>
                    <td>{fecha(f.fecha)}</td>
                    <td>{f.proveedor.razonSocial}</td>
                    <td><Link className="link" href={`/ordenes/${f.ordenId}`}>{f.orden.numero}</Link></td>
                    <td className="text-right whitespace-nowrap">{money(f.total, f.moneda)}</td>
                    <td className="text-right whitespace-nowrap">{abierta ? money(saldo(f), f.moneda) : "—"}</td>
                    <td className={`whitespace-nowrap ${abierta && d < 0 ? "font-semibold text-red-700" : ""}`}>{fecha(f.fechaProgramada ?? f.fechaEstimadaPago)}{f.fechaProgramada && <div className="text-xs text-slate-500">programado</div>}</td>
                    <td><Badge color={COLOR_CONTROL[f.estadoControl]}>{ESTADO_CONTROL[f.estadoControl]}</Badge></td>
                    <td><Badge color={COLOR_PAGO[f.estadoPago]}>{ESTADO_PAGO[f.estadoPago]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
