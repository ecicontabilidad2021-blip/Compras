import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sedesStock, sedesDeposito } from "@/lib/stockVista";
import { fecha } from "@/lib/format";
import { PageHeader, Alerta } from "@/components/ui";
import { StockTabs } from "@/components/StockTabs";
import { MovimientoForm } from "@/components/MovimientoForm";
import { movimientoAction } from "@/app/actions/stock";

export default async function NuevoMovimiento({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const visibles = await sedesStock(u);
  const dep = sedesDeposito(u, visibles);
  if (!dep.length) return <Alerta tipo="warn">Sólo depósito/farmacia puede registrar movimientos de stock.</Alerta>;
  const [todas, productos, lotes, unidades] = await Promise.all([
    prisma.sede.findMany({ where: { activa: true }, orderBy: [{ tipo: "asc" }, { nombre: "asc" }] }),
    prisma.producto.findMany({ where: { activo: true, categoria: { esServicio: false } }, include: { categoria: true }, orderBy: { codigo: "asc" } }),
    prisma.stockLote.findMany({ where: { sedeId: { in: dep }, cantidad: { gt: 0 } }, include: { lote: true } }),
    prisma.unidadMovil.findMany({ orderBy: { codigo: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Registrar movimiento de stock" />
      <StockTabs activo="" />
      <MovimientoForm
        action={movimientoAction}
        sedes={visibles.filter((s) => dep.includes(s.id)).map((s) => ({ id: s.id, nombre: s.nombre }))}
        todasSedes={todas.map((s) => ({ id: s.id, nombre: s.nombre }))}
        productos={productos.map((p) => ({ id: p.id, codigo: p.codigo, descripcion: p.descripcion, controlado: p.controlado, exigeLote: p.categoria.exigeLote }))}
        lotes={lotes.map((l) => ({
          sedeId: l.sedeId, productoId: l.productoId, loteId: l.loteId, numero: l.lote?.numero ?? null,
          vencimiento: l.lote ? fecha(l.lote.vencimiento) : null, vencido: !!l.lote && l.lote.vencimiento.getTime() < Date.now(), cantidad: Number(l.cantidad),
        }))}
        unidades={unidades.map((x) => ({ id: x.id, codigo: x.codigo, sedeId: x.sedeId }))}
        inicial={{ tipo: sp.tipo, sedeId: sp.sede, productoId: sp.producto }}
      />
    </>
  );
}
