// Registro RI-12 (Evaluación de proveedores) en PDF. Filtros: anio, categoria, critico, estado, proveedor, fecha (del informe).
import { getUsuario } from "@/lib/auth";
import { getParametro } from "@/lib/parametros";
import { datosRI12, pdfRI12 } from "@/lib/ri12";
import { parseDate } from "@/lib/format";

export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!(await getUsuario())) return new Response("No autorizado", { status: 401 });
  const sp = new URL(req.url).searchParams;
  const hoy = new Date();
  const anioHoy = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric" }).format(hoy));
  const anio = Number(sp.get("anio")) || anioHoy;
  if (anio < 1990 || anio > anioHoy + 1) return new Response("Año inválido", { status: 400 });
  const grupos = await datosRI12({
    anio, categoriaId: sp.get("categoria") || undefined, proveedorId: sp.get("proveedor") || undefined,
    critico: !!sp.get("critico"), estado: sp.get("estado") || undefined,
  });
  if (!grupos.length) return new Response("No hay proveedores con esos filtros.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const [empresa, version, fechaVersion] = await Promise.all([getParametro("EMPRESA_NOMBRE"), getParametro("RI12_VERSION"), getParametro("RI12_FECHA_VERSION")]);
  try {
    const pdf = await pdfRI12(grupos, { anio, registro: "RI-12", version, fechaVersion, fechaInforme: parseDate(sp.get("fecha")) ?? hoy, empresa });
    const nombre = sp.get("proveedor") && grupos[0].proveedores[0] ? `RI-12 ${grupos[0].proveedores[0].nombre} ${anio}` : `RI-12 Evaluacion de proveedores ${anio}`;
    return new Response(new Uint8Array(pdf), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre.replace(/[^\w .-]/g, "")}.pdf"` },
    });
  } catch (e) {
    console.error("Error al generar el RI-12:", e);
    return new Response(`No se pudo generar el RI-12.\n\nDetalle: ${e instanceof Error ? e.message : String(e)}`, { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
