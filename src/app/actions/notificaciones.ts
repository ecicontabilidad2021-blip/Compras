"use server";
import { revalidatePath } from "next/cache";
import { requireUsuario } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function marcarLeidasAction() {
  const u = await requireUsuario();
  await prisma.notificacion.updateMany({ where: { usuarioId: u.id, leida: false }, data: { leida: true } });
  revalidatePath("/", "layout");
}
