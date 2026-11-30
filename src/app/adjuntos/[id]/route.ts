import { readFile } from "node:fs/promises";
import path from "node:path";
import { getUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { UPLOAD_DIR } from "@/lib/uploads";
import { puedeVerSolicitud } from "@/lib/consultas";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await getUsuario();
  if (!u) return new Response("No autorizado", { status: 401 });
  const a = await prisma.adjunto.findUnique({ where: { id } });
  if (!a) return new Response("No encontrado", { status: 404 });
  if (a.entidad === "Solicitud" && !(await puedeVerSolicitud(u, a.entidadId))) return new Response("Sin permiso", { status: 403 });
  const full = path.resolve(UPLOAD_DIR, a.ruta);
  if (!full.startsWith(UPLOAD_DIR + path.sep)) return new Response("Ruta inválida", { status: 400 });
  try {
    const data = await readFile(full);
    return new Response(new Uint8Array(data), { headers: { "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}` } });
  } catch {
    return new Response("El archivo no está en el servidor (adjunto de ejemplo).", { status: 404 });
  }
}
