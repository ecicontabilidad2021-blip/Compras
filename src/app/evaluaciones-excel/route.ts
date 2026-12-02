import { getUsuario } from "@/lib/auth";
import { comparativaExcel } from "@/lib/evaluacionDatos";
import { getParametro } from "@/lib/parametros";
import { isoDate } from "@/lib/format";

export async function GET() {
  const u = await getUsuario();
  if (!u) return new Response("No autorizado", { status: 401 });
  const xlsx = await comparativaExcel(await getParametro("EMPRESA_NOMBRE"));
  const nombre = `Evaluacion proveedores ${isoDate(new Date())}.xlsx`;
  return new Response(new Uint8Array(xlsx), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nombre}"` },
  });
}
