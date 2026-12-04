import { getUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getParametro } from "@/lib/parametros";
import { fecha } from "@/lib/format";
import { filtroDesde, generarReporte, puedeVerAnalitica, REPORTES } from "@/lib/analitica";
import { reporteExcel, reportePdf } from "@/lib/exportar";

// Los reportes largos en PDF pueden tardar más que el límite por defecto de Vercel.
export const maxDuration = 60;
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ tipo: string }> }) {
  const { tipo } = await params;
  const u = await getUsuario();
  if (!u) return new Response("No autorizado", { status: 401 });
  if (!puedeVerAnalitica(u)) return new Response("Sin permiso", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = filtroDesde(u, sp);
  const r = await generarReporte(tipo, f);
  if (!r) return new Response("Reporte inexistente", { status: 404 });
  const sede = sp.sede ? (await prisma.sede.findUnique({ where: { id: sp.sede } }))?.nombre : null;
  const partes = [REPORTES[tipo].usaPeriodo ? `Del ${fecha(f.desde)} al ${fecha(f.hasta)}` : `Al ${fecha(new Date())}`, sede ?? (f.sedeIds ? "Mis sedes" : "Todas las sedes")];
  const empresa = await getParametro("EMPRESA_NOMBRE");
  const nombre = `${tipo}-${new Date().toISOString().slice(0, 10)}`;
  if (sp.formato === "pdf") {
    try {
      const pdf = await reportePdf(r, partes.join(" · "), empresa);
      return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}.pdf"` } });
    } catch (e) {
      console.error(`Error al generar el PDF del reporte ${tipo}:`, e);
      return new Response(`No se pudo generar el PDF del reporte. Probá con un período más corto o descargalo en Excel.\n\nDetalle: ${e instanceof Error ? e.message : String(e)}`, {
        status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }
  const xlsx = await reporteExcel(r, partes.join(" · "), empresa);
  return new Response(new Uint8Array(xlsx), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nombre}.xlsx"` },
  });
}
