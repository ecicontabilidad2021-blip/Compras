import { getUsuario, tieneRol } from "@/lib/auth";
import { generarPlantilla } from "@/lib/importacion";
import { isoDate } from "@/lib/format";

export async function GET(req: Request) {
  const u = await getUsuario();
  if (!u) return new Response("No autorizado", { status: 401 });
  if (!tieneRol(u, "ADMIN")) return new Response("Sin permiso", { status: 403 });
  const conDatos = new URL(req.url).searchParams.get("datos") === "1";
  const xlsx = await generarPlantilla(conDatos);
  const nombre = conDatos ? `Datos actuales ECI ${isoDate(new Date())}.xlsx` : "Planilla de carga ECI.xlsx";
  return new Response(new Uint8Array(xlsx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(nombre)}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
    },
  });
}
