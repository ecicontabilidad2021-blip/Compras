"use server";
import { revalidatePath } from "next/cache";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { importarPlanilla, type ResultadoCarga } from "@/lib/importacion";

export type EstadoImportacion = { error?: string; resultado?: ResultadoCarga } | undefined;

export async function importarAction(_: EstadoImportacion, f: FormData): Promise<EstadoImportacion> {
  const u = await requireUsuario();
  if (!tieneRol(u, "ADMIN")) return { error: "Sólo el administrador puede cargar datos." };
  const archivo = f.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { error: "Elegí la planilla Excel completa." };
  if (archivo.size > 9 * 1024 * 1024) return { error: "La planilla pesa más de 9 MB. Revisá que no tenga imágenes pegadas." };
  const aplicar = f.get("modo") === "importar";
  const reemplazar = f.get("reemplazar") === "on";
  if (reemplazar && aplicar && String(f.get("confirmacion") ?? "").trim().toUpperCase() !== "BORRAR")
    return { error: "Para borrar los datos de ejemplo escribí BORRAR en la casilla de confirmación." };
  try {
    const resultado = await importarPlanilla(Buffer.from(await archivo.arrayBuffer()), { aplicar, reemplazar, usuario: { id: u.id, nombre: u.nombre, email: u.email } });
    // Al borrar los datos de ejemplo el usuario actual deja de existir: no se refresca la página
    // (redirigiría al login sin mostrar el resultado); la pantalla ofrece volver a entrar.
    if (resultado.aplicado && !reemplazar) revalidatePath("/", "layout");
    return { resultado };
  } catch (e) {
    console.error(e);
    return { error: "Ocurrió un error inesperado y no se grabó nada. Probá de nuevo; si se repite, avisá a soporte." };
  }
}
