import { notFound } from "next/navigation";
import { facturacionActiva } from "@/lib/parametros";

/** Con el módulo de facturas y pagos apagado (Administración → Parámetros), estas pantallas no existen. */
export default async function FacturasLayout({ children }: { children: React.ReactNode }) {
  if (!(await facturacionActiva())) notFound();
  return children;
}
