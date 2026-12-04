// Almacenamiento de adjuntos.
// - Con un Blob store de Vercel conectado al proyecto (BLOB_STORE_ID / BLOB_READ_WRITE_TOKEN) los archivos
//   se guardan en Vercel Blob privado y no se pierden entre despliegues.
// - Sin Blob store se guardan en disco (UPLOAD_DIR). En Vercel ese disco es /tmp y se borra al reiniciar.
import "server-only";
import path from "node:path";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { del, get, put } from "@vercel/blob";

export const UPLOAD_DIR = process.env.UPLOAD_DIR || (process.env.VERCEL ? "/tmp/uploads" : path.join(process.cwd(), "uploads"));
const PREFIJO_BLOB = "blob:";

export const usaBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
/** En Vercel el cuerpo de una petición no puede superar 4,5 MB. */
export const MAX_ADJUNTO = process.env.VERCEL ? 4 * 1024 * 1024 : 10 * 1024 * 1024;
export const MAX_ADJUNTO_TEXTO = process.env.VERCEL ? "4 MB" : "10 MB";

export function nombreSeguro(n: string) {
  return n.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ ]/g, "_").slice(0, 120) || "archivo";
}

/** Guarda el archivo y devuelve la ruta a registrar en Adjunto.ruta. */
export async function guardarArchivo(entidad: string, entidadId: string, nombre: string, data: Buffer, tipo?: string): Promise<string> {
  const rel = `${entidad}/${entidadId}/${Date.now()}-${nombreSeguro(nombre)}`;
  if (usaBlob()) {
    const b = await put(rel, data, { access: "private", contentType: tipo || undefined, addRandomSuffix: true });
    return PREFIJO_BLOB + b.pathname;
  }
  const full = path.join(UPLOAD_DIR, rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return rel;
}

/** Lee un adjunto. Devuelve null si el archivo no existe (por ejemplo, adjuntos de ejemplo o /tmp borrado). */
export async function leerArchivo(ruta: string): Promise<{ data: ReadableStream<Uint8Array> | Uint8Array; tipo?: string } | null> {
  if (ruta.startsWith(PREFIJO_BLOB)) {
    try {
      const r = await get(ruta.slice(PREFIJO_BLOB.length), { access: "private" });
      if (!r || r.statusCode !== 200) return null;
      return { data: r.stream, tipo: r.blob.contentType };
    } catch {
      return null;
    }
  }
  const full = path.resolve(UPLOAD_DIR, ruta);
  if (!full.startsWith(path.resolve(UPLOAD_DIR) + path.sep)) return null;
  try {
    return { data: new Uint8Array(await readFile(full)) };
  } catch {
    return null;
  }
}

export async function borrarArchivo(ruta: string) {
  try {
    if (ruta.startsWith(PREFIJO_BLOB)) await del(ruta.slice(PREFIJO_BLOB.length));
    else {
      const full = path.resolve(UPLOAD_DIR, ruta);
      if (full.startsWith(path.resolve(UPLOAD_DIR) + path.sep)) await unlink(full);
    }
  } catch {
    // si el archivo ya no está, alcanza con borrar el registro
  }
}

/** Tipos de archivo aceptados como presupuesto. */
export const TIPOS_PRESUPUESTO = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const ACCEPT_PRESUPUESTO = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*";

export function tipoPorNombre(nombre: string, tipo?: string): string {
  if (tipo && tipo !== "application/octet-stream") return tipo;
  const ext = nombre.toLowerCase().split(".").pop();
  return ({ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" } as Record<string, string>)[ext ?? ""] ?? "application/octet-stream";
}
