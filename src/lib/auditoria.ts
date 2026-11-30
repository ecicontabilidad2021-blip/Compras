import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

type Tx = Prisma.TransactionClient | typeof prisma;

export async function auditar(
  tx: Tx,
  e: {
    entidad: string;
    entidadId: string;
    usuarioId: string | null;
    accion: string;
    estadoAnterior?: string | null;
    estadoNuevo?: string | null;
    detalle?: Prisma.InputJsonValue;
  },
) {
  await tx.eventoAuditoria.create({ data: e });
}
