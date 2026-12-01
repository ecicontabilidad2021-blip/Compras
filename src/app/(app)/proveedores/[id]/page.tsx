import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUsuario, tieneRol } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ESTADO_OC, ESTADO_PROVEEDOR } from "@/lib/labels";
import { cuitFmt, fecha, money, diasHasta } from "@/lib/format";
import { PageHeader, Badge, Alerta } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { ProveedorForm } from "@/components/ProveedorForm";
import { Historial } from "@/components/Documento";
import { contactoAction, documentoAction, evaluacionAction } from "@/app/actions/proveedores";
import { desempenoProveedor, criticasSinRespaldo, MESES_EVALUACION } from "@/lib/pes03";

export default async function ProveedorDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const p = await prisma.proveedor.findUnique({
    where: { id },
    include: {
      categorias: true, contactos: true, documentos: { orderBy: { venceEl: "asc" } }, evaluaciones: { orderBy: { fecha: "desc" } },
      ordenes: { orderBy: { emitidaEl: "desc" } },
    },
  });
  if (!p) notFound();
  const puedeEditar = tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF");
  const categorias = await prisma.categoria.findMany({ orderBy: { nombre: "asc" } });

  // Desempeño de los últimos 12 meses (RI-12 "Validación de compras") y controles del PES-03.
  const d = await desempenoProveedor(p.id);
  const ultimaEval = p.evaluaciones[0]?.fecha ?? null;
  const evalVencida = (p.estado === "APROBADO" || d.ocs > 0) && p.estado !== "BAJA" && (!ultimaEval || ultimaEval.getTime() < Date.now() - MESES_EVALUACION * 30 * 86_400_000);
  const sinRespaldo = (await criticasSinRespaldo()).filter((c) => p.categorias.some((x) => x.id === c.id));
  const pct = (n: number | null, dec = 0) => (n === null ? "—" : `${n.toFixed(dec)} %`);

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{p.razonSocial} <Badge color={p.estado === "APROBADO" ? "bg-emerald-100 text-emerald-800" : p.estado === "SUSPENDIDO" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}>{ESTADO_PROVEEDOR[p.estado]}</Badge></span>}
        subtitle={`CUIT ${cuitFmt(p.cuit)}`}
      />
      <div className="space-y-4">
        {sinRespaldo.map((c) => (
          <Alerta key={c.id} tipo="warn">
            {c.nombre}: {c.aprobados.length ? "es el único proveedor aprobado" : "no hay proveedores aprobados"} de esta categoría crítica.{" "}
            {p.categorias.find((x) => x.id === c.id)?.esServicio ? "El PES-03 (6.5.2.1) pide duplicar la contratación de los servicios críticos." : "Conviene tener un segundo proveedor aprobado de respaldo."}
          </Alerta>
        ))}
        {evalVencida && <Alerta tipo="warn">{ultimaEval ? `La última evaluación del comité es del ${fecha(ultimaEval)}.` : "Nunca fue evaluado por el comité."} El PES-03 (6.2.1.2) pide evaluarlo una vez por año. Abajo están los datos de desempeño para hacerlo.</Alerta>}
        <div>
          <h2 className="mb-2 text-sm font-semibold text-slate-600">Desempeño de los últimos 12 meses</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Órdenes de compra</div><div className="text-2xl font-bold">{d.ocs}</div><div className="text-xs text-slate-500">{money(d.monto)} con IVA</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Entregas a tiempo</div><div className="text-2xl font-bold">{pct(d.pctATiempo)}</div><div className="text-xs text-slate-500">{d.aTiempo} de {d.entregas}{d.demoraPromedio !== null && ` · atraso prom. ${d.demoraPromedio.toFixed(1)} días`}</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Rechazos en recepción</div><div className="text-2xl font-bold">{pct(d.pctRechazo, 1)}</div><div className="text-xs text-slate-500">{d.unidadesRechazadas} de {d.unidadesRecibidas + d.unidadesRechazadas} u.</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Renglones no conformes</div><div className="text-2xl font-bold">{d.noConformes}</div><div className="text-xs text-slate-500">estado distinto de conforme</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Facturas con diferencias</div><div className="text-2xl font-bold">{d.facturasConDiferencias}</div><div className="text-xs text-slate-500">de {d.facturas} facturas</div></div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {puedeEditar ? <ProveedorForm p={p} categorias={categorias} /> : (
              <div className="card text-sm">
                <p>{p.domicilio} {p.localidad}</p><p>{p.emailOC} · {p.telefono}</p><p>Condición de pago: {p.condicionPago}</p>
                <p>Categorías: {p.categorias.map((c) => c.nombre).join(", ")}</p>
              </div>
            )}

            <div className="card overflow-x-auto">
              <h2 className="h2">Documentación</h2>
              <table className="tbl mb-3">
                <thead><tr><th>Tipo</th><th>Número</th><th>Vence</th><th /></tr></thead>
                <tbody>
                  {p.documentos.map((d) => {
                    const dias = d.venceEl ? diasHasta(d.venceEl) : null;
                    return (
                      <tr key={d.id}>
                        <td>{d.tipo}</td><td>{d.numero}</td>
                        <td>{d.venceEl ? fecha(d.venceEl) : "Sin vencimiento"} {dias !== null && dias < 0 && <Badge color="bg-red-100 text-red-800">Vencido</Badge>}{dias !== null && dias >= 0 && dias <= 30 && <Badge color="bg-amber-100 text-amber-800">Vence en {dias} días</Badge>}</td>
                        <td>{puedeEditar && <ActionForm action={documentoAction}><input type="hidden" name="proveedorId" value={p.id} /><input type="hidden" name="borrar" value={d.id} /><Submit className="text-xs text-red-700 hover:underline" confirmar="¿Quitar el documento?">Quitar</Submit></ActionForm>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {puedeEditar && (
                <ActionForm action={documentoAction} className="grid gap-2 sm:grid-cols-4" resetOnOk>
                  <input type="hidden" name="proveedorId" value={p.id} />
                  <input name="tipo" className="input" placeholder="Tipo (ej. Habilitación ANMAT)" list="tiposDoc" />
                  <datalist id="tiposDoc">{["Habilitación ANMAT", "Habilitación Ministerio de Salud Mendoza", "Seguro de responsabilidad civil", "Certificado de calidad de producto", "Constancia de inscripción AFIP", "Certificado ISO 9001"].map((t) => <option key={t} value={t} />)}</datalist>
                  <input name="numero" className="input" placeholder="Número" />
                  <input name="venceEl" type="date" className="input" />
                  <Submit className="btn-secondary">Agregar</Submit>
                </ActionForm>
              )}
            </div>

            <div className="card overflow-x-auto">
              <h2 className="h2">Evaluaciones del comité (RI-12)</h2>
              <table className="tbl mb-3">
                <thead><tr><th>Período</th><th>Plazos</th><th>Calidad</th><th>Precio</th><th>Puntaje</th><th>Resultado</th><th>Comité</th></tr></thead>
                <tbody>
                  {p.evaluaciones.map((e) => (
                    <tr key={e.id}><td>{e.periodo}<div className="text-xs text-slate-500">{fecha(e.fecha)}</div></td><td>{e.plazos}</td><td>{e.calidad}</td><td>{e.precio}</td><td className="font-semibold">{Number(e.puntaje).toFixed(2)}</td><td>{ESTADO_PROVEEDOR[e.resultado]}</td><td className="text-xs">{e.comite}{e.observaciones && <div className="italic">{e.observaciones}</div>}</td></tr>
                  ))}
                </tbody>
              </table>
              {puedeEditar && (
                <ActionForm action={evaluacionAction} className="grid grid-cols-2 gap-2 sm:grid-cols-4" resetOnOk>
                  <input type="hidden" name="proveedorId" value={p.id} />
                  <div><label className="label">Período</label><input name="periodo" className="input" defaultValue={new Date().getFullYear()} /></div>
                  {["plazos", "calidad", "precio"].map((k) => <div key={k}><label className="label">{k} (1-5)</label><input name={k} type="number" min="1" max="5" className="input" required defaultValue={k === "plazos" ? d.sugerido?.plazos : k === "calidad" ? d.sugerido?.calidad : undefined} /></div>)}
                  {d.sugerido && <p className="col-span-2 text-xs text-slate-500 sm:col-span-4">Plazos y calidad vienen sugeridos según el desempeño de los últimos 12 meses ({pct(d.pctATiempo)} a tiempo, {pct(d.pctRechazo, 1)} de rechazos). El comité puede cambiarlos.</p>}
                  <div><label className="label">Resultado</label><select name="resultado" className="input" defaultValue="APROBADO"><option value="APROBADO">Aprobado</option><option value="POTENCIAL">Potencial (en desarrollo)</option><option value="SUSPENDIDO">Suspendido</option></select></div>
                  <div className="col-span-2"><label className="label">Comité</label><input name="comite" className="input" placeholder="Integrantes" /></div>
                  <div className="col-span-2 sm:col-span-4"><label className="label">Observaciones</label><input name="observaciones" className="input" /></div>
                  <Submit className="btn-secondary">Registrar evaluación</Submit>
                </ActionForm>
              )}
            </div>

            <div className="card overflow-x-auto">
              <h2 className="h2">Órdenes de compra</h2>
              {!p.ordenes.length ? <p className="text-sm text-slate-500">Sin órdenes.</p> : (
                <table className="tbl"><thead><tr><th>Número</th><th>Fecha</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
                  <tbody>{p.ordenes.map((o) => <tr key={o.id}><td><Link className="link" href={`/ordenes/${o.id}`}>{o.numero}</Link></td><td>{fecha(o.emitidaEl)}</td><td className="text-right">{money(o.total, o.moneda)}</td><td>{ESTADO_OC[o.estado]}</td></tr>)}</tbody>
                </table>
              )}
            </div>
          </div>
          <div className="space-y-4">
            <div className="card">
              <h2 className="h2">Contactos</h2>
              <ul className="mb-3 space-y-2 text-sm">
                {p.contactos.map((c) => (
                  <li key={c.id} className="flex items-start justify-between gap-2">
                    <div><b>{c.nombre}</b>{c.cargo && ` · ${c.cargo}`}<div className="text-xs text-slate-500">{c.telefono} {c.email}</div></div>
                    {puedeEditar && <ActionForm action={contactoAction}><input type="hidden" name="proveedorId" value={p.id} /><input type="hidden" name="borrar" value={c.id} /><Submit className="text-xs text-red-700">✕</Submit></ActionForm>}
                  </li>
                ))}
              </ul>
              {puedeEditar && (
                <ActionForm action={contactoAction} className="space-y-2" resetOnOk>
                  <input type="hidden" name="proveedorId" value={p.id} />
                  <input name="nombre" className="input" placeholder="Nombre" />
                  <input name="cargo" className="input" placeholder="Cargo" />
                  <input name="telefono" className="input" placeholder="Teléfono" />
                  <input name="email" type="email" className="input" placeholder="Email" />
                  <Submit className="btn-secondary">Agregar contacto</Submit>
                </ActionForm>
              )}
            </div>
            <Historial entidad="Proveedor" entidadId={p.id} />
          </div>
        </div>
      </div>
    </>
  );
}
