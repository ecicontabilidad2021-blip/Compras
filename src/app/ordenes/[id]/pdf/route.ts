import { getUsuario } from "@/lib/auth";
import { generarPdfOC } from "@/lib/pdf";
import { prisma } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUsuario())) return new Response("No autorizado", { status: 401 });
  const oc = await prisma.ordenCompra.findUnique({ where: { id }, select: { numero: true } });
  if (!oc) return new Response("No encontrada", { status: 404 });
  const pdf = await generarPdfOC(id);
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${oc.numero}.pdf"` },
  });
}
