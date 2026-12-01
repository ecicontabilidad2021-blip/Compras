import Link from "next/link";
import { requireRol } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { ImportarForm } from "@/components/ImportarForm";
import { importarAction } from "@/app/actions/importacion";
import { HOJAS } from "@/lib/importacion";

export const maxDuration = 300;

export default async function Importar() {
  await requireRol("ADMIN");
  return (
    <>
      <PageHeader title="Carga de datos desde Excel" actions={<Link href="/admin" className="btn-secondary">Volver a Administración</Link>} />
      <div className="space-y-4">
        <div className="card space-y-3">
          <h2 className="h2">1. Descargá la planilla y completala</h2>
          <p className="text-sm text-slate-600">
            La planilla tiene una hoja de instrucciones y una hoja por cada tipo de dato: {HOJAS.map((h) => h.nombre).join(", ")}. En cada hoja la fila 2 explica cada columna con un ejemplo, y las columnas en rojo son obligatorias.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href="/plantilla-carga" className="btn-primary">Descargar planilla vacía</a>
            <a href="/plantilla-carga?datos=1" className="btn-secondary">Descargar con los datos actuales</a>
          </div>
          <p className="text-xs text-slate-500">«Con los datos actuales» sirve para ver un ejemplo completo, o para corregir datos que ya están cargados y volver a subirlos. Las contraseñas nunca se descargan.</p>
        </div>
        <ImportarForm action={importarAction} />
      </div>
    </>
  );
}
