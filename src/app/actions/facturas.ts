"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { TipoFactura } from "@prisma/client";
import { requireUsuario } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import { cargarFactura, aprobarDiferencias, programarPago, registrarPago, anularFactura } from "@/lib/facturacion";
import { parseDate } from "@/lib/format";
import { ErrorNegocio } from "@/lib/solicitudes";
import { facturacionActiva } from "@/lib/parametros";

const MODULO_APAGADO = "El módulo de facturas y pagos está desactivado (Administración → Parámetros).";

export async function cargarFacturaAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let id = "";
  const r = await ejecutar(async () => {
    if (!(await facturacionActiva())) throw new ErrorNegocio(MODULO_APAGADO);
    const fecha = parseDate(str(f, "fecha"));
    if (!fecha) throw new ErrorNegocio("Indicá la fecha de la factura.");
    id = await cargarFactura(u, {
      ordenId: str(f, "ordenId"), tipo: str(f, "tipo") as TipoFactura, puntoVenta: str(f, "puntoVenta"), numero: str(f, "numero"), fecha,
      cuitEmisor: str(f, "cuitEmisor"), cae: str(f, "cae") || null, percepciones: num(f, "percepciones") ?? 0,
      items: f.getAll("itemId").map(String).map((i) => ({ ordenItemId: i, cantidad: num(f, `cant_${i}`) ?? 0, precioUnitario: num(f, `precio_${i}`) ?? 0, alicuotaIva: num(f, `iva_${i}`) ?? 21 })),
    });
  });
  if (r?.error) return r;
  redirect(`/facturas/${id}`);
}

const conId = (fn: (u: Awaited<ReturnType<typeof requireUsuario>>, id: string, f: FormData) => Promise<unknown>, ok: string) =>
  async (_: Resultado, f: FormData): Promise<Resultado> => {
    const u = await requireUsuario();
    const id = str(f, "facturaId");
    const r = await ejecutar(async () => {
      if (!(await facturacionActiva())) throw new ErrorNegocio(MODULO_APAGADO);
      await fn(u, id, f);
    }, ok);
    revalidatePath(`/facturas/${id}`);
    return r;
  };

export async function aprobarDiferenciasAction(p: Resultado, f: FormData) {
  return conId((u, id, f) => aprobarDiferencias(u, id, str(f, "motivo")), "Diferencias aprobadas.")(p, f);
}
export async function programarPagoAction(p: Resultado, f: FormData) {
  return conId(async (u, id, f) => {
    const d = parseDate(str(f, "fecha"));
    if (!d) throw new ErrorNegocio("Indicá la fecha.");
    await programarPago(u, id, d);
  }, "Pago programado.")(p, f);
}
export async function registrarPagoAction(p: Resultado, f: FormData) {
  return conId(async (u, id, f) => {
    const d = parseDate(str(f, "fecha"));
    if (!d) throw new ErrorNegocio("Indicá la fecha del pago.");
    await registrarPago(u, id, { fecha: d, importe: num(f, "importe") ?? 0, medio: str(f, "medio"), referencia: str(f, "referencia") || null });
  }, "Pago registrado.")(p, f);
}
export async function anularFacturaAction(p: Resultado, f: FormData) {
  return conId((u, id, f) => anularFactura(u, id, str(f, "motivo")), "Factura anulada.")(p, f);
}
