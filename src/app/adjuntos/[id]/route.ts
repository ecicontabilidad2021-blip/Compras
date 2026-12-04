import { getUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { leerArchivo, tipoPorNombre } from "@/lib/uploads";
import { puedeVerSolicitud } from "@/lib/consultas";

// Sólo estos tipos se muestran en el navegador (?ver=1); el resto se descarga.
const INLINE = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await getUsuario();
  if (!u) return new Response("No autorizado", { status: 401 });
  const a = await prisma.adjunto.findUnique({ where: { id } });
  if (!a) return new Response("No encontrado", { status: 404 });
  if (a.entidad === "Solicitud" && !(await puedeVerSolicitud(u, a.entidadId))) return new Response("Sin permiso", { status: 403 });
  if (a.entidad === "Cotizacion") {
    const c = await prisma.cotizacion.findUnique({ where: { id: a.entidadId }, select: { solicitudId: true } });
    if (!c || !(await puedeVerSolicitud(u, c.solicitudId))) return new Response("Sin permiso", { status: 403 });
  }
  const archivo = await leerArchivo(a.ruta);
  if (!archivo) return new Response("El archivo no está en el servidor (adjunto de ejemplo o almacenamiento temporal borrado).", { status: 404 });
  const tipo = tipoPorNombre(a.nombre, a.tipo ?? archivo.tipo);
  const ver = new URL(req.url).searchParams.get("ver") === "1" && INLINE.includes(tipo);
  return new Response(archivo.data as BodyInit, {
    headers: {
      "Content-Type": ver ? tipo : "application/octet-stream",
      "Content-Disposition": `${ver ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.nombre)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-cache",
    },
  });
}
