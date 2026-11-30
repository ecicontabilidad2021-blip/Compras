"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { requireUsuario } from "@/lib/auth";
import { ejecutar, str, type Resultado } from "@/lib/actions";
import {
  guardarSolicitud, enviarSolicitud, decidirAprobacion, cancelarSolicitud, comentar, ErrorNegocio, type SolicitudInput,
} from "@/lib/solicitudes";
import { parseDate } from "@/lib/format";
import { prisma } from "@/lib/db";
import { auditar } from "@/lib/auditoria";
import { puedeVerSolicitud } from "@/lib/consultas";

function leerSolicitud(f: FormData): SolicitudInput {
  const items = JSON.parse(str(f, "items") || "[]") as SolicitudInput["items"];
  return {
    sedeId: str(f, "sedeId"),
    unidadId: str(f, "unidadId") || null,
    areaId: str(f, "areaId"),
    centroCostoId: str(f, "centroCostoId"),
    prioridad: str(f, "prioridad") as SolicitudInput["prioridad"],
    origen: str(f, "origen") as SolicitudInput["origen"],
    justificacion: str(f, "justificacion"),
    motivoCritico: str(f, "motivoCritico") || null,
    fechaNecesaria: parseDate(str(f, "fechaNecesaria")),
    items: items.map((i) => ({ ...i, cantidad: Number(i.cantidad), precioEstimado: i.precioEstimado === null || (i.precioEstimado as unknown) === "" ? null : Number(i.precioEstimado) })),
  };
}

export async function guardarSolicitudAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let id = str(f, "id") || undefined;
  const enviar = str(f, "_enviar") === "1";
  const r = await ejecutar(async () => {
    const d = leerSolicitud(f);
    if (!d.sedeId || !d.areaId || !d.centroCostoId) throw new ErrorNegocio("Completá sede, área y centro de costo.");
    id = await guardarSolicitud(u, d, id);
    if (enviar) await enviarSolicitud(u, id);
  });
  if (r?.error) return r;
  revalidatePath("/solicitudes");
  redirect(`/solicitudes/${id}`);
}

export async function enviarAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "id");
  const r = await ejecutar(() => enviarSolicitud(u, id), "Solicitud enviada.");
  revalidatePath(`/solicitudes/${id}`);
  return r;
}

export async function decidirAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const decision = str(f, "decision") as "APROBADA" | "OBSERVADA" | "RECHAZADA";
  const r = await ejecutar(() => decidirAprobacion(u, str(f, "aprobacionId"), decision, str(f, "comentario")), "Decisión registrada.");
  revalidatePath(`/solicitudes/${str(f, "solicitudId")}`);
  revalidatePath("/aprobaciones");
  return r;
}

export async function cancelarAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "id");
  const r = await ejecutar(() => cancelarSolicitud(u, id, str(f, "motivo")), "Solicitud cancelada.");
  revalidatePath(`/solicitudes/${id}`);
  return r;
}

export async function comentarAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const entidad = str(f, "entidad"), entidadId = str(f, "entidadId");
  const r = await ejecutar(() => comentar(u, entidad, entidadId, str(f, "texto")), "Comentario agregado.");
  revalidatePath(str(f, "path"));
  return r;
}

const MAX = 10 * 1024 * 1024;
import { UPLOAD_DIR } from "@/lib/uploads";

export async function adjuntarAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const entidad = str(f, "entidad"), entidadId = str(f, "entidadId");
  const file = f.get("archivo");
  const r = await ejecutar(async () => {
    if (!(file instanceof File) || !file.size) throw new ErrorNegocio("Elegí un archivo.");
    if (file.size > MAX) throw new ErrorNegocio("El archivo supera los 10 MB.");
    if (entidad === "Solicitud" && !(await puedeVerSolicitud(u, entidadId))) throw new ErrorNegocio("Sin permiso.");
    const nombre = file.name.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ ]/g, "_").slice(0, 120);
    const dir = path.join(UPLOAD_DIR, entidad, entidadId);
    await mkdir(dir, { recursive: true });
    const archivo = `${Date.now()}-${nombre}`;
    await writeFile(path.join(dir, archivo), Buffer.from(await file.arrayBuffer()));
    const a = await prisma.adjunto.create({
      data: { entidad, entidadId, nombre, ruta: path.join(entidad, entidadId, archivo), tamano: file.size, subidoPorId: u.id },
    });
    await auditar(prisma, { entidad, entidadId, usuarioId: u.id, accion: `Adjuntó ${nombre}`, detalle: { adjuntoId: a.id } });
  }, "Archivo adjuntado.");
  revalidatePath(str(f, "path"));
  return r;
}
