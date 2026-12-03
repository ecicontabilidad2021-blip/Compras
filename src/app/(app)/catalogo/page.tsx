import Link from "next/link";
import { OpcionesCategoria } from "@/components/OpcionesCategoria";
import { idsConHijas } from "@/lib/categorias";
import type { Prisma } from "@prisma/client";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { money } from "@/lib/format";
import { CONTROLADO } from "@/lib/labels";
import { PageHeader, Filtros, Badge, Empty } from "@/components/ui";

export default async function Catalogo({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = await requireUsuario();
  const where: Prisma.ProductoWhereInput = {
    ...(sp.q ? { OR: [{ codigo: { contains: sp.q, mode: "insensitive" } }, { descripcion: { contains: sp.q, mode: "insensitive" } }] } : {}),
    ...(sp.categoria ? { categoriaId: { in: await idsConHijas(sp.categoria) } } : {}),
    ...(sp.controlado ? { controlado: { not: "NO" } } : {}),
  };
  const [productos, categorias] = await Promise.all([
    prisma.producto.findMany({ where, include: { categoria: true, proveedores: { include: { proveedor: true } } }, orderBy: { codigo: "asc" } }),
    prisma.categoria.findMany({ orderBy: { nombre: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Catálogo de productos" actions={tieneRol(u, "COMPRAS", "ADMIN") && <Link href="/catalogo/nuevo" className="btn-primary">+ Nuevo producto</Link>} />
      <Filtros limpiar="/catalogo">
        <div className="lg:col-span-2"><label className="label">Buscar</label><input className="input" name="q" defaultValue={sp.q} placeholder="Código o descripción" /></div>
        <div><label className="label">Categoría</label><select className="input" name="categoria" defaultValue={sp.categoria ?? ""}><option value="">Todas</option><OpcionesCategoria categorias={categorias} grupos /></select></div>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="controlado" value="1" defaultChecked={!!sp.controlado} /> Sólo controlados</label>
      </Filtros>
      {!productos.length ? <Empty>Sin productos.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="tbl">
            <thead><tr><th>Código</th><th>Descripción</th><th>Categoría</th><th>Unidad</th><th>Proveedores habituales</th><th className="text-right">Último precio</th></tr></thead>
            <tbody>
              {productos.map((p) => (
                <tr key={p.id} className={p.activo ? "" : "opacity-50"}>
                  <td><Link className="link" href={`/catalogo/${p.id}`}>{p.codigo}</Link></td>
                  <td>{p.descripcion}{p.controlado !== "NO" && <Badge color="ml-1 bg-red-100 text-red-800">{CONTROLADO[p.controlado]}</Badge>}</td>
                  <td className="text-xs">{p.categoria.nombre}</td>
                  <td>{p.unidadMedida}</td>
                  <td className="text-xs">{p.proveedores.map((x) => x.proveedor.razonSocial).join(", ")}</td>
                  <td className="text-right whitespace-nowrap">{p.ultimoPrecio ? money(p.ultimoPrecio, p.ultimaMoneda ?? "ARS") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
