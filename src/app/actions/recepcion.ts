"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuario } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import { registrarRecepcion, validarRecepcion, type RecepcionItemInput } from "@/lib/recepcion";
import { parseDate } from "@/lib/format";

export async function recibirAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const ordenId = str(f, "ordenId");
  const items: RecepcionItemInput[] = f.getAll("itemId").map(String).map((id) => ({
    ordenItemId: id,
    cantidadRecibida: num(f, `rec_${id}`) ?? 0,
    cantidadRechazada: num(f, `rech_${id}`) ?? 0,
    motivoRechazo: str(f, `motivo_${id}`) || null,
    estadoProducto: (str(f, `estado_${id}`) || "CONFORME") as RecepcionItemInput["estadoProducto"],
    lote: str(f, `lote_${id}`) || null,
    vencimiento: parseDate(str(f, `venc_${id}`)),
  }));
  const r = await ejecutar(() => registrarRecepcion(u, ordenId, { numeroRemito: str(f, "numeroRemito") || null, observaciones: str(f, "observaciones") || null, items }));
  if (r?.error) return r;
  redirect(`/ordenes/${ordenId}`);
}

export async function validarRecepcionAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(() => validarRecepcion(u, str(f, "recepcionId")), "Recepción validada.");
  revalidatePath(`/ordenes/${str(f, "ordenId")}`);
  return r;
}
