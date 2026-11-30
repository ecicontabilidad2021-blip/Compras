import { Prisma } from "@prisma/client";
import { ErrorNegocio } from "./solicitudes";

export type Resultado = { error?: string; ok?: string } | undefined;

/** Ejecuta una acción y traduce los errores de negocio a un mensaje para la pantalla. */
export async function ejecutar(fn: () => Promise<unknown>, ok?: string): Promise<Resultado> {
  try {
    await fn();
    return { ok: ok ?? "Listo." };
  } catch (e) {
    if (e instanceof ErrorNegocio) return { error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return { error: "Ya existe un registro con esos datos (valor duplicado)." };
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    console.error(e);
    return { error: "Ocurrió un error inesperado. Probá de nuevo." };
  }
}

export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const num = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").replace(",", ".").trim();
  return v === "" ? null : Number(v);
};
