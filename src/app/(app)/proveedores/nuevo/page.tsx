import { requireRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { ProveedorForm } from "@/components/ProveedorForm";

export default async function NuevoProveedor() {
  await requireRol("COMPRAS", "GERENTE_AF");
  const categorias = await prisma.categoria.findMany({ orderBy: { nombre: "asc" } });
  return (<><PageHeader title="Nuevo proveedor" subtitle="Se da de alta como potencial hasta que el comité lo apruebe." /><ProveedorForm categorias={categorias} /></>);
}
