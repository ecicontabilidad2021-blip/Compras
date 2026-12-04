"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuario } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import {
  pedirCotizaciones, cargarCotizacion, descartarCotizacion, adjudicar, emitirOC, compraDirectaCritica,
  enviarOCPorEmail, anularOC, cerrarSolicitud, vincularItemCatalogo, type CotizacionInput,
} from "@/lib/compras";
import { prisma } from "@/lib/db";
import { qty } from "@/lib/format";
import { generarPdfOC } from "@/lib/pdf";
import { ErrorNegocio } from "@/lib/solicitudes";
import { adjuntarPresupuesto } from "@/lib/presupuestos";
import { MAX_ADJUNTO, MAX_ADJUNTO_TEXTO, TIPOS_PRESUPUESTO, tipoPorNombre } from "@/lib/uploads";

function leerCotizacion(f: FormData): CotizacionInput {
  const ids = f.getAll("itemId").map(String);
  return {
    moneda: (str(f, "moneda") || "ARS") as "ARS" | "USD",
    plazoEntregaDias: num(f, "plazoEntregaDias"),
    condicionPago: str(f, "condicionPago") || null,
    validezDias: num(f, "validezDias"),
    numeroProveedor: str(f, "numeroProveedor") || null,
    items: ids.map((id) => ({
      id,
      precioUnitario: num(f, `precio_${id}`) ?? 0,
      alicuotaIva: num(f, `iva_${id}`) ?? 21,
      cantidad: num(f, `cant_${id}`) ?? 0,
    })),
  };
}

export async function pedirCotizacionesAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "solicitudId");
  const r = await ejecutar(() => pedirCotizaciones(u, id, f.getAll("proveedorId").map(String), f.get("email") === "on"), "Pedido de cotización registrado.");
  revalidatePath(`/solicitudes/${id}`);
  return r;
}

export async function cargarCotizacionAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(() => cargarCotizacion(u, str(f, "cotizacionId"), leerCotizacion(f)));
  if (r?.error) return r;
  redirect(`/solicitudes/${str(f, "solicitudId")}#cotizaciones`);
}

export async function descartarCotizacionAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(() => descartarCotizacion(u, str(f, "cotizacionId")), "Cotización descartada.");
  revalidatePath(`/solicitudes/${str(f, "solicitudId")}`);
  return r;
}

export async function adjudicarAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let msg = "Adjudicada.";
  const r = await ejecutar(async () => {
    const res = await adjudicar(u, str(f, "cotizacionId"), str(f, "justificacion"));
    if (res.reaprobacion) msg = "La adjudicación supera lo aprobado: la solicitud volvió a aprobación.";
  });
  revalidatePath(`/solicitudes/${str(f, "solicitudId")}`);
  return r?.error ? r : { ok: msg };
}

export async function emitirOCAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let ocId = "";
  const r = await ejecutar(async () => { ocId = (await emitirOC(u, str(f, "solicitudId"), str(f, "observaciones") || null)).id; });
  if (r?.error) return r;
  redirect(`/ordenes/${ocId}`);
}

export async function compraDirectaAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  let ocId = "";
  const r = await ejecutar(async () => {
    const prov = str(f, "proveedorId");
    if (!prov) throw new ErrorNegocio("Elegí el proveedor.");
    const a = f.get("archivo");
    const file = a instanceof File && a.size > 0 ? a : null;
    if (file) {
      if (file.size > MAX_ADJUNTO) throw new ErrorNegocio(`El presupuesto supera los ${MAX_ADJUNTO_TEXTO}.`);
      if (!TIPOS_PRESUPUESTO.includes(tipoPorNombre(file.name, file.type))) throw new ErrorNegocio("El presupuesto tiene que ser PDF o imagen.");
    }
    const oc = await compraDirectaCritica(u, str(f, "solicitudId"), prov, leerCotizacion(f), str(f, "observaciones") || null);
    ocId = oc.id;
    if (file && oc.cotizacionId) await adjuntarPresupuesto(u, oc.cotizacionId, file);
  });
  if (r?.error) return r;
  redirect(`/ordenes/${ocId}`);
}

export async function enviarOCAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "ordenId");
  const r = await ejecutar(async () => enviarOCPorEmail(u, id, await generarPdfOC(id)), "OC enviada por email al proveedor.");
  revalidatePath(`/ordenes/${id}`);
  return r;
}

export async function anularOCAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "ordenId");
  const r = await ejecutar(() => anularOC(u, id, str(f, "motivo")), "OC anulada.");
  revalidatePath(`/ordenes/${id}`);
  return r;
}

export async function cerrarAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "solicitudId");
  const r = await ejecutar(() => cerrarSolicitud(u, id, str(f, "motivo")), "Solicitud cerrada.");
  revalidatePath(`/solicitudes/${id}`);
  return r;
}

export async function vincularItemAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const solicitudId = str(f, "solicitudId");
  let msg = "Ítem vinculado al catálogo.";
  const r = await ejecutar(async () => {
    const codigo = str(f, "producto").split(" – ")[0].trim().toUpperCase();
    if (!codigo) throw new ErrorNegocio("Elegí el producto del catálogo.");
    const p = await prisma.producto.findUnique({ where: { codigo } });
    if (!p) throw new ErrorNegocio(`No hay un producto con código ${codigo}.`);
    const res = await vincularItemCatalogo(u, str(f, "itemId"), p.id);
    if (res.yaRecibido > 0) msg += ` Lo ya recibido (${qty(res.yaRecibido)}) no se sumó al stock: si corresponde, ingresalo con un ajuste.`;
  }, msg);
  revalidatePath(`/solicitudes/${solicitudId}`);
  return r?.error ? r : { ok: msg };
}
