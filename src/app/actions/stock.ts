"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUsuario } from "@/lib/auth";
import { ejecutar, str, num, type Resultado } from "@/lib/actions";
import { registrarEgreso, transferir, ajustarRecuento, configurarNiveles, type EgresoInput } from "@/lib/stock";
import { parseDate } from "@/lib/format";
import { ErrorNegocio } from "@/lib/solicitudes";

export async function movimientoAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const tipo = str(f, "tipo");
  const sedeId = str(f, "sedeId"), productoId = str(f, "productoId");
  const r = await ejecutar(async () => {
    if (!sedeId || !productoId) throw new ErrorNegocio("Elegí sede y producto.");
    const cantidad = num(f, "cantidad") ?? 0;
    if (tipo === "TRANSFERENCIA") {
      await transferir(u, { origenId: sedeId, destinoId: str(f, "destinoId"), productoId, loteId: str(f, "loteId") || null, cantidad, motivo: str(f, "motivo") || null });
    } else if (tipo === "RECUENTO") {
      await ajustarRecuento(u, { sedeId, productoId, loteNumero: str(f, "loteNumero") || null, vencimiento: parseDate(str(f, "vencimiento")), contado: cantidad, motivo: str(f, "motivo"), inicial: f.get("inicial") === "on" });
    } else {
      await registrarEgreso(u, {
        sedeId, productoId, loteId: str(f, "loteId") || undefined, cantidad, tipo: tipo as EgresoInput["tipo"], unidadId: str(f, "unidadId") || null,
        motivo: str(f, "motivo") || null, paciente: str(f, "paciente") || null, medico: str(f, "medico") || null, receta: str(f, "receta") || null,
      });
    }
  });
  if (r?.error) return r;
  revalidatePath("/stock", "layout");
  redirect(`/stock/movimientos?sede=${sedeId}&producto=${productoId}&ok=1`);
}

export async function bajaLoteAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(() => registrarEgreso(u, {
    sedeId: str(f, "sedeId"), productoId: str(f, "productoId"), loteId: str(f, "loteId") || null, cantidad: num(f, "cantidad") ?? 0,
    tipo: "BAJA_VENCIMIENTO", motivo: str(f, "motivo") || "Retiro por vencimiento (PES-03 6.3.2.5)",
  }), "Lote dado de baja.");
  revalidatePath("/stock", "layout");
  return r;
}

export async function nivelesAction(_: Resultado, f: FormData): Promise<Resultado> {
  const u = await requireUsuario();
  const r = await ejecutar(() => configurarNiveles(u, {
    sedeId: str(f, "sedeId"), productoId: str(f, "productoId"), minimo: num(f, "minimo") ?? 0, puntoPedido: num(f, "puntoPedido") ?? 0, objetivo: num(f, "objetivo"),
  }), "Niveles guardados.");
  revalidatePath("/stock", "layout");
  return r;
}
