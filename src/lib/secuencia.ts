import type { Prisma } from "@prisma/client";

/** Próximo número correlativo, atómico dentro de la transacción (UPSERT ... RETURNING). */
export async function siguiente(tx: Prisma.TransactionClient, id: string): Promise<number> {
  const rows = await tx.$queryRaw<{ ultimo: number }[]>`
    INSERT INTO "Secuencia" (id, ultimo) VALUES (${id}, 1)
    ON CONFLICT (id) DO UPDATE SET ultimo = "Secuencia".ultimo + 1
    RETURNING ultimo`;
  return rows[0].ultimo;
}

export async function numeroSolicitud(tx: Prisma.TransactionClient, fecha = new Date()): Promise<string> {
  const anio = fecha.getFullYear();
  const n = await siguiente(tx, `SC-${anio}`);
  return `SC-${anio}-${String(n).padStart(5, "0")}`;
}

export async function numeroOC(tx: Prisma.TransactionClient, puntoVenta: string): Promise<string> {
  const pv = puntoVenta.padStart(4, "0");
  const n = await siguiente(tx, `OC-${pv}`);
  return `OC-${pv}-${String(n).padStart(8, "0")}`;
}
