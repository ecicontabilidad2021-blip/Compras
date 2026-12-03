import { getUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { generarLegajoPago } from "@/lib/legajo";
import { facturacionActiva } from "@/lib/parametros";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await getUsuario();
  if (!u) return new Response("No autorizado", { status: 401 });
  if (!(await facturacionActiva())) return new Response("Módulo de facturas y pagos desactivado", { status: 404 });
  if (!tieneRol(u, "TESORERIA", "GERENTE_AF", "COMPRAS", "ADMIN")) return new Response("Sin permiso", { status: 403 });
  if (!(await prisma.factura.findUnique({ where: { id }, select: { id: true } }))) return new Response("No encontrada", { status: 404 });
  const { pdf, nombre } = await generarLegajoPago(id);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}"` } });
}
