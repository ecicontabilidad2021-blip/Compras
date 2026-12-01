// Corrida diaria (Vercel Cron, ver vercel.json): reintenta emails pendientes y manda los resúmenes.
import { procesarEmailsPendientes } from "@/lib/notificaciones";
import { enviarResumenes } from "@/lib/resumenDiario";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return new Response("Falta configurar CRON_SECRET", { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secreto}`) return new Response("No autorizado", { status: 401 });
  const emails = await procesarEmailsPendientes(200);
  const resumenes = await enviarResumenes();
  return Response.json({ emails, resumenes });
}
