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

export default async function ProveedorDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  const p = await prisma.proveedor.findUnique({
    where: { id },
    include: {
      categorias: true, contactos: true, documentos: { orderBy: { venceEl: "asc" } }, evaluaciones: { orderBy: { fecha: "desc" } },
      ordenes: { include: { recepciones: { include: { items: true } } }, orderBy: { emitidaEl: "desc" } },
    },
  });
  if (!p) notFound();
  const puedeEditar = tieneRol(u, "COMPRAS", "ADMIN", "GERENTE_AF");
  const categorias = await prisma.categoria.findMany({ orderBy: { nombre: "asc" } });

  // Indicadores automáticos a partir de las recepciones.
  const conPlazo = p.ordenes.filter((o) => o.plazoEntregaDias != null && o.recepciones.length && o.estado !== "ANULADA");
  const aTiempo = conPlazo.filter((o) => {
    const limite = o.emitidaEl.getTime() + (o.plazoEntregaDias! + 1) * 86_400_000;
    return o.recepciones[0].fecha.getTime() <= limite;
  }).length;
  const recibido = p.ordenes.flatMap((o) => o.recepciones.flatMap((r) => r.items));
  const totRec = recibido.reduce((a, i) => a + Number(i.cantidadRecibida) + Number(i.cantidadRechazada), 0);
  const totRech = recibido.reduce((a, i) => a + Number(i.cantidadRechazada), 0);
  const comprado = p.ordenes.filter((o) => o.estado !== "ANULADA" && o.moneda === "ARS").reduce((a, o) => a + Number(o.total), 0);
  const tiposAprobados = await prisma.proveedor.count({ where: { estado: "APROBADO", categorias: { some: { esServicio: true, esCritica: true, id: { in: p.categorias.map((c) => c.id) } } } } });
  const esServicioCritico = p.categorias.some((c) => c.esServicio && c.esCritica);

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{p.razonSocial} <Badge color={p.estado === "APROBADO" ? "bg-emerald-100 text-emerald-800" : p.estado === "SUSPENDIDO" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}>{ESTADO_PROVEEDOR[p.estado]}</Badge></span>}
        subtitle={`CUIT ${cuitFmt(p.cuit)}`}
      />
      <div className="space-y-4">
        {esServicioCritico && tiposAprobados < 2 && <Alerta tipo="warn">Servicio crítico con un solo proveedor aprobado. El PES-03 (6.5.2.1) pide duplicar la contratación.</Alerta>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Órdenes de compra</div><div className="text-2xl font-bold">{p.ordenes.length}</div></div>
          <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Comprado (ARS, con IVA)</div><div className="text-2xl font-bold">{money(comprado)}</div></div>
          <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Entregas a tiempo</div><div className="text-2xl font-bold">{conPlazo.length ? `${Math.round((aTiempo / conPlazo.length) * 100)} %` : "—"}</div></div>
          <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Rechazos en recepción</div><div className="text-2xl font-bold">{totRec ? `${((totRech / totRec) * 100).toFixed(1)} %` : "—"}</div></div>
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
                  {["plazos", "calidad", "precio"].map((k) => <div key={k}><label className="label">{k} (1-5)</label><input name={k} type="number" min="1" max="5" className="input" required /></div>)}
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
