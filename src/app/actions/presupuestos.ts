"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuario } from "@/lib/auth";
import { ejecutar, str, type Resultado } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { pedirCotizaciones } from "@/lib/compras";
import { ErrorNegocio } from "@/lib/solicitudes";
import { adjuntarPresupuesto, definirComparativa, quitarPresupuesto, type ModoComparativa } from "@/lib/presupuestos";

function archivo(f: FormData): File | null {
  const a = f.get("archivo");
  return a instanceof File && a.size > 0 ? a : null;
}

/** Registra un presupuesto recibido de un proveedor: crea la cotización si no existe y guarda el archivo. */
export async function registrarPresupuestoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const solicitudId = str(f, "solicitudId"), proveedorId = str(f, "proveedorId");
  let cotizacionId = "";
  const r = await ejecutar(async () => {
    if (!proveedorId) throw new ErrorNegocio("Elegí el proveedor.");
    const file = archivo(f);
    if (!file) throw new ErrorNegocio("Elegí el archivo del presupuesto (PDF o imagen).");
    let c = await prisma.cotizacion.findUnique({ where: { solicitudId_proveedorId: { solicitudId, proveedorId } } });
    if (!c) {
      await pedirCotizaciones(u, solicitudId, [proveedorId], false);
      c = await prisma.cotizacion.findUniqueOrThrow({ where: { solicitudId_proveedorId: { solicitudId, proveedorId } } });
    }
    if (c.estado === "DESCARTADA") throw new ErrorNegocio("La cotización de ese proveedor está descartada.");
    await adjuntarPresupuesto(u, c.id, file);
    cotizacionId = c.id;
  });
  if (r?.error) return r;
  redirect(`/cotizaciones/${cotizacionId}?nuevo=1`);
}

/** Agrega un archivo a una cotización existente. */
export async function adjuntarPresupuestoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(async () => {
    const file = archivo(f);
    if (!file) throw new ErrorNegocio("Elegí el archivo del presupuesto (PDF o imagen).");
    await adjuntarPresupuesto(u, str(f, "cotizacionId"), file);
  }, "Presupuesto cargado.");
  revalidatePath(str(f, "path") || "/presupuestos");
  return r;
}

export async function quitarPresupuestoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(() => quitarPresupuesto(u, str(f, "adjuntoId")), "Presupuesto quitado.");
  revalidatePath(str(f, "path") || "/presupuestos");
  return r;
}

export async function definirComparativaAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const id = str(f, "solicitudId");
  const r = await ejecutar(
    () => definirComparativa(u, id, { modo: (str(f, "modo") || "AUTO") as ModoComparativa, motivo: str(f, "motivo"), justificacion: str(f, "justificacion") }),
    "Comparativa y justificación guardadas.",
  );
  revalidatePath(`/solicitudes/${id}`);
  return r;
}
