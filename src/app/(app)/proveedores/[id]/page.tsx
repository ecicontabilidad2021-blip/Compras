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
import { contactoAction, documentoAction } from "@/app/actions/proveedores";
import { desempenoProveedor, desempenoPeriodo, criticasSinRespaldo } from "@/lib/pes03";
import { facturacionActiva } from "@/lib/parametros";
import { EvaluacionForm } from "@/components/EvaluacionForm";
import { CALIFICACION, COLOR_CALIFICACION, CRITERIOS_DESEMPENO, CRITERIOS_INICIAL, antiguedadPuntos, periodoAnterior, periodoDe, ultimoPeriodoCerrado } from "@/lib/evaluacion";

export default async function ProveedorDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const p = await prisma.proveedor.findUnique({
    where: { id },
    include: {
      categorias: true, contactos: true, documentos: { orderBy: { venceEl: "asc" } }, evaluaciones: { orderBy: [{ periodo: "desc" }, { tipo: "asc" }] },
      ordenes: { orderBy: { emitidaEl: "desc" } },
    },
  });
  if (!p) notFound();
  const puedeEditar = tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF");
  const categorias = await prisma.categoria.findMany({ orderBy: { nombre: "asc" } });

  // Desempeño de los últimos 12 meses (RI-12 "Validación de compras") y controles del PES-03.
  const [d, conFacturas] = await Promise.all([desempenoProveedor(p.id), facturacionActiva()]);
  const cerrado = ultimoPeriodoCerrado();
  const actual = periodoDe(new Date());
  const desempenos = p.evaluaciones.filter((e) => e.tipo === "DESEMPENO");
  const inicial = p.evaluaciones.find((e) => e.tipo === "INICIAL");
  const tieneCerrado = desempenos.some((e) => e.periodo === cerrado);
  const dCerrado = await desempenoPeriodo(p.id, cerrado);
  const evalVencida = !tieneCerrado && p.estado !== "BAJA" && (p.estado === "APROBADO" || dCerrado.ocs > 0);
  const periodoEval = tieneCerrado ? actual : cerrado;
  const dEval = periodoEval === cerrado ? dCerrado : await desempenoPeriodo(p.id, periodoEval);
  const periodos = [actual]; // el semestre en curso y los 5 anteriores
  while (periodos.length < 6) periodos.push(periodoAnterior(periodos[periodos.length - 1]));
  const sugeridosInicial: Record<string, number | undefined> = { ...((inicial?.criterios as Record<string, number> | null) ?? {}) };
  if (sugeridosInicial.antiguedad === undefined && p.anioAlta) sugeridosInicial.antiguedad = antiguedadPuntos(p.anioAlta);
  const detalleCriterios = (tipo: string, v: Record<string, number>) => (tipo === "INICIAL" ? CRITERIOS_INICIAL : CRITERIOS_DESEMPENO).filter((c) => v[c.clave] !== undefined).map((c) => `${c.nombre} ${v[c.clave]}`).join(" · ");
  const sinRespaldo = (await criticasSinRespaldo()).filter((c) => p.categorias.some((x) => x.id === c.id));
  const pct = (n: number | null, dec = 0) => (n === null ? "—" : `${n.toFixed(dec)} %`);

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{p.razonSocial} {p.esCritico && <Badge color="bg-red-600 text-white">Crítico</Badge>} <Badge color={p.estado === "APROBADO" ? "bg-emerald-100 text-emerald-800" : p.estado === "SUSPENDIDO" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}>{ESTADO_PROVEEDOR[p.estado]}</Badge></span>}
        subtitle={`CUIT ${cuitFmt(p.cuit)}${p.anioAlta ? ` · proveedor desde ${p.anioAlta}` : ""}`}
        actions={<a href={`/ri12-pdf?proveedor=${p.id}`} target="_blank" rel="noopener" className="btn-secondary">RI-12 (PDF)</a>}
      />
      <div className="space-y-4">
        {sinRespaldo.map((c) => (
          <Alerta key={c.id} tipo="warn">
            {c.nombre}: {c.aprobados.length ? "es el único proveedor aprobado" : "no hay proveedores aprobados"} de esta categoría crítica.{" "}
            {p.categorias.find((x) => x.id === c.id)?.esServicio ? "El PES-03 (6.5.2.1) pide duplicar la contratación de los servicios críticos." : "Conviene tener un segundo proveedor aprobado de respaldo."}
          </Alerta>
        ))}
        {evalVencida && <Alerta tipo="warn">Falta la evaluación de desempeño del semestre {cerrado}{desempenos[0] ? ` (la última es de ${desempenos[0].periodo})` : " (nunca fue evaluado)"}. Abajo, en «Evaluaciones del comité», están los datos del semestre para hacerla.</Alerta>}
        <div>
          <h2 className="mb-2 text-sm font-semibold text-slate-600">Desempeño de los últimos 12 meses</h2>
          <div className={`grid grid-cols-2 gap-3 ${conFacturas ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Órdenes de compra</div><div className="text-2xl font-bold">{d.ocs}</div><div className="text-xs text-slate-500">{money(d.monto)} con IVA</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Entregas a tiempo</div><div className="text-2xl font-bold">{pct(d.pctATiempo)}</div><div className="text-xs text-slate-500">{d.aTiempo} de {d.entregas}{d.demoraPromedio !== null && ` · atraso prom. ${d.demoraPromedio.toFixed(1)} días`}</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Rechazos en recepción</div><div className="text-2xl font-bold">{pct(d.pctRechazo, 1)}</div><div className="text-xs text-slate-500">{d.unidadesRechazadas} de {d.unidadesRecibidas + d.unidadesRechazadas} u.</div></div>
            <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Renglones no conformes</div><div className="text-2xl font-bold">{d.noConformes}</div><div className="text-xs text-slate-500">estado distinto de conforme</div></div>
            {conFacturas && <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Facturas con diferencias</div><div className="text-2xl font-bold">{d.facturasConDiferencias}</div><div className="text-xs text-slate-500">de {d.facturas} facturas</div></div>}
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

            <div className="card space-y-3 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="h2">Evaluaciones del comité (RI-12)</h2>
                <Link href="/proveedores/evaluaciones" className="link text-sm">Ver todos los proveedores por semestre</Link>
              </div>
              {desempenos.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-slate-500">Desempeño por semestre:</span>
                  {[...desempenos].reverse().map((e) => e.calificacion && <span key={e.id} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COLOR_CALIFICACION[e.calificacion]}`}>{e.periodo}: {e.total ?? "–"} · {CALIFICACION[e.calificacion]}</span>)}
                </div>
              )}
              {!p.evaluaciones.length ? <p className="text-sm text-slate-500">Todavía no tiene evaluaciones.</p> : (
                <table className="tbl">
                  <thead><tr><th>Período</th><th>Tipo</th><th className="text-right">Puntaje</th><th>Calificación</th><th>Detalle</th><th>Comité</th></tr></thead>
                  <tbody>
                    {p.evaluaciones.map((e, i) => {
                      const prev = e.tipo === "DESEMPENO" ? p.evaluaciones.slice(i + 1).find((x) => x.tipo === "DESEMPENO") : undefined;
                      const delta = prev && e.total !== null && prev.total !== null ? e.total - prev.total : null;
                      const crit = (e.criterios as Record<string, number> | null) ?? null;
                      return (
                        <tr key={e.id} className="align-top">
                          <td>{e.periodo}<div className="text-xs text-slate-500">{fecha(e.fecha)}</div></td>
                          <td>{e.tipo === "INICIAL" ? "Inicial" : "Desempeño"}{e.requiereVisita && <div className="text-xs text-amber-700">Requiere visita</div>}</td>
                          <td className="text-right font-semibold">{e.total ?? (e.puntaje ? `${Number(e.puntaje).toFixed(1)} / 5` : "–")}{delta !== null && delta !== 0 && <span className={`ml-1 text-xs ${delta > 0 ? "text-emerald-700" : "text-red-700"}`}>{delta > 0 ? "▲" : "▼"}{Math.abs(delta)}</span>}</td>
                          <td>{e.calificacion && <Badge color={COLOR_CALIFICACION[e.calificacion]}>{CALIFICACION[e.calificacion]}</Badge>}{e.resultado && <div className="text-xs text-slate-500">Estado: {ESTADO_PROVEEDOR[e.resultado]}</div>}</td>
                          <td className="text-xs text-slate-600">{crit ? detalleCriterios(e.tipo, crit) : e.plazos !== null ? `Escala anterior: plazos ${e.plazos}, calidad ${e.calidad}, precio ${e.precio}` : ""}</td>
                          <td className="text-xs">{e.comite}{e.observaciones && <div className="italic">{e.observaciones}</div>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {puedeEditar && (
                <>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <h3 className="text-sm font-semibold">Registrar evaluación de desempeño (semestral)</h3>
                    <p className="my-2 text-xs text-slate-500">
                      Datos del semestre {periodoEval}: {dEval.ocs} OC, {dEval.entregas} entregas ({pct(dEval.pctATiempo)} a tiempo), {dEval.noConformes} renglones no conformes{conFacturas && `, ${dEval.facturasConDiferencias} facturas con diferencias`}.
                    </p>
                    <EvaluacionForm
                      proveedorId={p.id} tipo="DESEMPENO" periodo={periodoEval} periodos={periodos}
                      sugeridos={{ calidad: dEval.sugerido?.calidad }}
                      notas={{
                        calidad: dEval.entregas ? `Sugerido: ${dEval.noConformes} renglones no conformes en ${dEval.entregas} entregas del semestre.` : "Sin entregas registradas en el semestre.",
                        precio: dEval.cotizaciones ? `Ganó ${dEval.cotizacionesGanadas} de ${dEval.cotizaciones} cotizaciones del semestre.` : "Sin cotizaciones en el semestre.",
                      }}
                    />
                  </div>
                  <details className="rounded-lg border border-slate-200 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">{inicial ? `Corregir la evaluación inicial (${inicial.periodo})` : "Registrar evaluación inicial (alta del proveedor)"}</summary>
                    <div className="mt-2">
                      <EvaluacionForm
                        proveedorId={p.id} tipo="INICIAL" periodo={inicial?.periodo ?? actual} periodos={inicial && !periodos.includes(inicial.periodo) ? [inicial.periodo, ...periodos] : periodos}
                        sugeridos={sugeridosInicial}
                        notas={{ antiguedad: p.anioAlta ? `Proveedor desde ${p.anioAlta}: ${antiguedadPuntos(p.anioAlta)} puntos.` : "Cargá «Proveedor desde (año)» en los datos del proveedor para calcularla." }}
                      />
                    </div>
                  </details>
                </>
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
