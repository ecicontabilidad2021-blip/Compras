import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUsuario, tieneRol, rolesQueDeciden } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { puedeVerSolicitud } from "@/lib/consultas";
import { nivelEnCurso, puedeDecidir, ESTADOS_CANCELABLES } from "@/lib/solicitudes";
import { totalPesos } from "@/lib/compras";
import { getParametroNum, tipoCambioVigente } from "@/lib/parametros";
import { DECISION, ESTADO_COTIZACION, ESTADO_OC, ESTADO_POSTERIOR, ESTADO_PROVEEDOR, ORIGEN, ROL } from "@/lib/labels";
import { fecha, fechaHora, money, qty } from "@/lib/format";
import { EstadoBadge, PrioridadBadge, PageHeader, Field, Alerta, Badge } from "@/components/ui";
import { ActionForm, Submit } from "@/components/forms";
import { CALIFICACION } from "@/lib/evaluacion";
import { Adjuntos, Comentarios, Historial } from "@/components/Documento";
import { enviarAction, decidirAction, cancelarAction } from "@/app/actions/solicitudes";
import {
  pedirCotizacionesAction, descartarCotizacionAction, adjudicarAction, emitirOCAction, cerrarAction, vincularItemAction,
} from "@/app/actions/compras";
import { registrarPresupuestoAction, definirComparativaAction } from "@/app/actions/presupuestos";
import { comparativaExigida, presupuestosPorCotizacion, ESTADOS_PRESUPUESTO, MOTIVOS_SIN_COMPARATIVA } from "@/lib/presupuestos";
import { LinksPresupuesto } from "@/components/Presupuestos";
import { ACCEPT_PRESUPUESTO, MAX_ADJUNTO_TEXTO } from "@/lib/uploads";

export default async function SolicitudDetalle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUsuario();
  if (!(await puedeVerSolicitud(u, id))) notFound();
  const s = await prisma.solicitud.findUnique({
    where: { id },
    include: {
      sede: true, unidad: true, area: { include: { jefe: true, padre: true } }, centroCosto: true, solicitante: true,
      items: { include: { producto: { include: { categoria: true } }, categoria: true } },
      aprobaciones: { include: { aprobador: true }, orderBy: [{ esPosterior: "asc" }, { ronda: "asc" }, { nivel: "asc" }] },
      cotizaciones: { include: { proveedor: { include: { evaluaciones: { where: { tipo: "DESEMPENO" }, orderBy: { periodo: "desc" }, take: 1 } } }, items: true }, orderBy: { pedidaEl: "asc" } },
      ordenes: { include: { proveedor: true }, orderBy: { emitidaEl: "asc" } },
    },
  });
  if (!s) notFound();

  const path = `/solicitudes/${s.id}`;
  const esDueno = s.solicitanteId === u.id;
  const esCompras = tieneRol(u, "COMPRAS", "ADMIN");
  const tc = await tipoCambioVigente();
  const umbral = await getParametroNum("MONTO_MIN_COTIZACIONES");
  const minCot = await getParametroNum("MIN_COTIZACIONES");
  const enCurso = [...(s.estado === "EN_APROBACION" ? nivelEnCurso(s.aprobaciones, false) : []), ...(s.estadoPosterior === "PENDIENTE" ? nivelEnCurso(s.aprobaciones, true) : [])];
  const misDecisiones = enCurso.filter((a) => puedeDecidir(u, a, s.solicitanteId));
  const cancelable = (ESTADOS_CANCELABLES as readonly string[]).includes(s.estado) && !s.ordenes.some((o) => o.estado !== "ANULADA") && (esDueno || esCompras);

  // Proveedores sugeridos: los que proveen alguna categoría de los ítems.
  const categorias = [...new Set(s.items.map((i) => i.producto?.categoriaId ?? i.categoriaId).filter(Boolean) as string[])];
  // Ítems genéricos que Compras puede vincular al catálogo.
  const genericos = s.items.filter((i) => !i.productoId);
  const puedeVincular = esCompras && genericos.length > 0 && !["CANCELADA", "RECHAZADA"].includes(s.estado);
  const catalogo = puedeVincular
    ? await prisma.producto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, select: { codigo: true, descripcion: true, categoriaId: true } })
    : [];
  const proveedores = esCompras && ["APROBADA", "COMPRA_CRITICA", "EN_COTIZACION"].includes(s.estado)
    ? await prisma.proveedor.findMany({
        where: { estado: { in: ["APROBADO", "POTENCIAL"] }, id: { notIn: s.cotizaciones.map((c) => c.proveedorId) } },
        include: { categorias: true }, orderBy: { razonSocial: "asc" },
      })
    : [];
  // Presupuestos (PDF o imagen) y comparativa.
  const archivos = await presupuestosPorCotizacion(s.cotizaciones.map((c) => c.id));
  const exigida = comparativaExigida(s, umbral);
  const editaComparativa = esCompras && (ESTADOS_PRESUPUESTO as readonly string[]).includes(s.estado);
  const puedeRegistrar = esCompras && ["APROBADA", "COMPRA_CRITICA", "EN_COTIZACION"].includes(s.estado);
  const provsPresupuesto = puedeRegistrar
    ? await prisma.proveedor.findMany({ where: { estado: { in: ["APROBADO", "POTENCIAL"] } }, select: { id: true, razonSocial: true, estado: true }, orderBy: { razonSocial: "asc" } })
    : [];
  const sugeridos = proveedores.filter((p) => !categorias.length || p.categorias.some((c) => categorias.includes(c.id)));
  const otros = proveedores.filter((p) => !sugeridos.includes(p));

  const vivas = s.cotizaciones.filter((c) => c.estado === "RECIBIDA" || c.estado === "ELEGIDA");
  const minPorItem = new Map(s.items.map((it) => {
    const precios = vivas.map((c) => {
      const ci = c.items.find((x) => x.solicitudItemId === it.id);
      return ci && Number(ci.precioUnitario) > 0 ? Number(ci.precioUnitario) * (c.moneda === "USD" ? tc ?? 0 : 1) : Infinity;
    });
    return [it.id, Math.min(...precios)];
  }));
  const minTotal = Math.min(...vivas.map((c) => totalPesos(c, tc)));
  const rondas = [...new Set(s.aprobaciones.map((a) => `${a.esPosterior ? "P" : "N"}${a.ronda}`))];

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2">{s.numero} <EstadoBadge estado={s.estado} /> <PrioridadBadge prioridad={s.prioridad} /></span>}
        subtitle={<>Creada el {fechaHora(s.createdAt)} por {s.solicitante.nombre}</>}
        actions={
          <>
            {esDueno && ["BORRADOR", "OBSERVADA"].includes(s.estado) && <Link href={`${path}/editar`} className="btn-secondary">Editar</Link>}
            {esDueno && ["BORRADOR", "OBSERVADA"].includes(s.estado) && (
              <ActionForm action={enviarAction}>
                <input type="hidden" name="id" value={s.id} />
                <Submit className={s.prioridad === "CRITICA" ? "btn-danger" : "btn-primary"}>{s.estado === "OBSERVADA" ? "Reenviar a aprobación" : "Enviar a aprobación"}</Submit>
              </ActionForm>
            )}
          </>
        }
      />

      <div className="space-y-4">
        {s.prioridad === "CRITICA" && (
          <Alerta tipo="error">
            <b>Compra crítica{s.unidad ? `: ${s.unidad.codigo}` : ""}.</b> {s.motivoCritico}
            {s.estadoPosterior !== "NO_APLICA" && <div className="mt-1"><b>Aprobación posterior:</b> {ESTADO_POSTERIOR[s.estadoPosterior]}</div>}
          </Alerta>
        )}

        {misDecisiones.map((a) => (
          <div key={a.id} className="card border-amber-300 bg-amber-50">
            <h2 className="h2">{a.esPosterior ? "Ratificación de compra crítica" : "Tu aprobación"}: nivel {a.nivel} · {a.nombre}</h2>
            <p className="mb-2 text-sm">Monto estimado: <b>{money(s.montoEstimado)}</b> sin IVA.</p>
            <ActionForm action={decidirAction} className="space-y-2">
              <input type="hidden" name="aprobacionId" value={a.id} />
              <input type="hidden" name="solicitudId" value={s.id} />
              <textarea name="comentario" className="input" rows={2} placeholder="Comentario (obligatorio para observar o rechazar)" />
              <div className="flex flex-wrap gap-2">
                <button name="decision" value="APROBADA" className="btn-success">{a.esPosterior ? "Ratificar" : "Aprobar"}</button>
                {!a.esPosterior && <button name="decision" value="OBSERVADA" className="btn-warning">Observar (devolver)</button>}
                <button name="decision" value="RECHAZADA" className="btn-danger">{a.esPosterior ? "Objetar" : "Rechazar"}</button>
              </div>
            </ActionForm>
          </div>
        ))}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <div className="card">
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Field label="Sede">{s.sede.nombre}</Field>
                <Field label="Unidad móvil">{s.unidad?.codigo}</Field>
                <Field label="Gerencia / área">{s.area.padre?.nombre ?? s.area.nombre}</Field>
                <Field label="Sector">{s.area.padre ? s.area.nombre : "—"}</Field>
                <Field label="Centro de costo">{s.centroCosto.codigo} · {s.centroCosto.nombre}</Field>
                <Field label="Origen">{ORIGEN[s.origen]}</Field>
                <Field label="Fecha necesaria">{fecha(s.fechaNecesaria)}</Field>
                <Field label="Monto estimado (sin IVA)">{money(s.montoEstimado)}</Field>
                <Field label="Monto aprobado">{s.montoAprobado ? money(s.montoAprobado) : ""}</Field>
                <Field label="Enviada">{fechaHora(s.enviadaEl)}</Field>
              </dl>
              <div className="mt-4"><Field label="Justificación"><span className="whitespace-pre-wrap">{s.justificacion}</span></Field></div>
            </div>

            <div className="card overflow-x-auto">
              <h2 className="h2">Ítems</h2>
              <table className="tbl">
                <thead><tr><th>Descripción</th><th className="text-right">Cantidad</th><th className="text-right">Precio est.</th><th className="text-right">Subtotal</th></tr></thead>
                <tbody>
                  {s.items.map((i) => (
                    <tr key={i.id}>
                      <td>
                        {i.producto ? <span className="text-xs text-slate-500">{i.producto.codigo} · </span> : <Badge color="bg-amber-100 text-amber-800">Genérico</Badge>} {i.descripcion}
                        {i.producto && i.producto.controlado !== "NO" && <Badge color="ml-1 bg-red-100 text-red-800">Controlado</Badge>}
                        {i.detalle && <div className="whitespace-pre-wrap text-xs text-slate-600">{i.detalle}</div>}
                        {!i.producto && i.categoria && <div className="text-xs text-slate-500">{i.categoria.nombre}{i.categoria.esServicio ? " · servicio" : ""}</div>}
                      </td>
                      <td className="text-right whitespace-nowrap">{qty(i.cantidad)} {i.unidadMedida}</td>
                      <td className="text-right whitespace-nowrap">{i.precioEstimado ? money(i.precioEstimado, i.moneda) : "—"}</td>
                      <td className="text-right whitespace-nowrap">{i.precioEstimado ? money(Number(i.cantidad) * Number(i.precioEstimado), i.moneda) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {puedeVincular && (
              <div className="card">
                <h2 className="h2">Vincular ítems genéricos al catálogo</h2>
                <p className="mb-3 text-sm text-slate-600">
                  Opcional. Al vincularlo, el ítem toma el código del catálogo, actualiza el histórico de precios y lo que se reciba desde ahora entra al stock.
                </p>
                <datalist id="catalogo">{catalogo.map((p) => <option key={p.codigo} value={`${p.codigo} – ${p.descripcion}`} />)}</datalist>
                <div className="space-y-3">
                  {genericos.map((i) => (
                    <div key={i.id} className="rounded-lg border border-slate-200 p-3">
                      <div className="mb-2 text-sm"><b>{i.descripcion}</b> <span className="text-slate-500">· {qty(i.cantidad)} {i.unidadMedida}{i.categoria ? ` · ${i.categoria.nombre}` : ""}</span></div>
                      <div className="flex flex-wrap items-end gap-2">
                        <ActionForm action={vincularItemAction} className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
                          <input type="hidden" name="solicitudId" value={s.id} />
                          <input type="hidden" name="itemId" value={i.id} />
                          <input name="producto" list="catalogo" className="input min-w-0 flex-1" placeholder="Buscá el producto por código o descripción" required />
                          <Submit className="btn-secondary">Vincular</Submit>
                        </ActionForm>
                        <Link href={`/catalogo/nuevo?desdeItem=${i.id}`} className="btn-secondary">Crear en el catálogo</Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ---------------- Cotizaciones ---------------- */}
            {(s.cotizaciones.length > 0 || proveedores.length > 0 || puedeRegistrar) && (
              <div className="card overflow-x-auto" id="cotizaciones">
                <h2 className="h2">Cotizaciones</h2>
                <p className="mb-2 text-xs text-slate-500">
                  {exigida
                    ? <>Requiere comparativa: al menos {minCot} cotizaciones recibidas, cada una con su presupuesto (PDF o imagen), para adjudicar.{s.comparativaRequerida === null && ` (Monto superior a ${money(umbral)}.)`}</>
                    : s.comparativaRequerida === false
                      ? <>Sin comparativa: {s.motivoSinComparativa}.</>
                      : <>No requiere comparativa por monto o prioridad. Igual podés cargar presupuestos para comparar.</>}
                </p>
                {vivas.length > 0 && (
                  <table className="tbl mb-4">
                    <thead>
                      <tr>
                        <th>Ítem</th>
                        {vivas.map((c) => (
                          <th key={c.id} className="text-right">
                            {c.proveedor.razonSocial}
                            {c.estado === "ELEGIDA" && <div><Badge color="bg-emerald-600 text-white">Elegida</Badge></div>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {s.items.map((it) => (
                        <tr key={it.id}>
                          <td>{it.descripcion} <span className="text-xs text-slate-500">({qty(it.cantidad)})</span></td>
                          {vivas.map((c) => {
                            const ci = c.items.find((x) => x.solicitudItemId === it.id);
                            const p = ci ? Number(ci.precioUnitario) : 0;
                            const enPesos = p * (c.moneda === "USD" ? tc ?? 0 : 1);
                            const mejor = p > 0 && Math.abs(enPesos - (minPorItem.get(it.id) ?? 0)) < 0.01 && vivas.length > 1;
                            return <td key={c.id} className={`text-right whitespace-nowrap ${mejor ? "bg-emerald-50 font-semibold text-emerald-800" : ""}`}>{p > 0 ? money(p, c.moneda) : "—"}</td>;
                          })}
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td>Total sin IVA</td>
                        {vivas.map((c) => <td key={c.id} className={`text-right whitespace-nowrap ${Math.abs(totalPesos(c, tc) - minTotal) < 0.01 && vivas.length > 1 ? "text-emerald-700" : ""}`}>{money(c.neto, c.moneda)}{c.moneda === "USD" && <div className="text-xs font-normal">≈ {money(totalPesos(c, tc))}</div>}</td>)}
                      </tr>
                      <tr><td>Total con IVA</td>{vivas.map((c) => <td key={c.id} className="text-right">{money(c.total, c.moneda)}</td>)}</tr>
                      <tr><td>Plazo de entrega</td>{vivas.map((c) => <td key={c.id} className="text-right">{c.plazoEntregaDias ?? "—"} días</td>)}</tr>
                      <tr><td>Condición de pago</td>{vivas.map((c) => <td key={c.id} className="text-right text-xs">{c.condicionPago ?? "—"}</td>)}</tr>
                      <tr><td>Presupuesto</td>{vivas.map((c) => <td key={c.id} className="text-right"><LinksPresupuesto adjuntos={archivos.get(c.id) ?? []} /></td>)}</tr>
                      <tr><td>Validez</td>{vivas.map((c) => <td key={c.id} className="text-right">{c.validezDias ? `${c.validezDias} días` : "—"}</td>)}</tr>
                      <tr>
                        <td>Calificación del proveedor</td>
                        {vivas.map((c) => {
                          const ev = c.proveedor.evaluaciones[0];
                          return <td key={c.id} className="text-right">{ev?.calificacion ? `${CALIFICACION[ev.calificacion]} (${ev.periodo})` : "Sin evaluar"}{c.proveedor.esCritico && <div className="text-xs font-semibold text-red-700">Proveedor crítico</div>}<div className="text-xs text-slate-500">{ESTADO_PROVEEDOR[c.proveedor.estado]}</div></td>;
                        })}
                      </tr>
                      {esCompras && s.estado === "EN_COTIZACION" && (
                        <tr>
                          <td />
                          {vivas.map((c) => (
                            <td key={c.id} className="text-right">
                              {c.estado === "RECIBIDA" && (
                                <ActionForm action={adjudicarAction} className="space-y-1">
                                  <input type="hidden" name="cotizacionId" value={c.id} />
                                  <input type="hidden" name="solicitudId" value={s.id} />
                                  {totalPesos(c, tc) > minTotal + 0.01 && <input name="justificacion" className="input text-xs" placeholder="Justificación (no es la más barata)" />}
                                  <Submit className="btn-success w-full text-xs">Adjudicar</Submit>
                                </ActionForm>
                              )}
                            </td>
                          ))}
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
                {s.cotizaciones.find((c) => c.estado === "ELEGIDA")?.justificacionEleccion && (
                  <p className="mb-3 text-sm"><b>Justificación de la elección:</b> {s.cotizaciones.find((c) => c.estado === "ELEGIDA")?.justificacionEleccion}</p>
                )}

                <ul className="mb-4 space-y-1 text-sm">
                  {s.cotizaciones.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2">
                      <Badge color={c.estado === "ELEGIDA" ? "bg-emerald-100 text-emerald-800" : c.estado === "DESCARTADA" ? "bg-slate-100 text-slate-500" : c.estado === "RECIBIDA" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}>{ESTADO_COTIZACION[c.estado]}</Badge>
                      <span>{c.proveedor.razonSocial}</span>
                      <span className="text-xs text-slate-500">pedida {fecha(c.pedidaEl)}</span>
                      {(archivos.get(c.id)?.length ?? 0) > 0
                        ? <a className="link text-xs" href={`/adjuntos/${archivos.get(c.id)![0].id}?ver=1`} target="_blank" rel="noopener">📎 {archivos.get(c.id)!.length === 1 ? "presupuesto" : `${archivos.get(c.id)!.length} archivos`}</a>
                        : c.estado !== "DESCARTADA" && <span className="text-xs text-amber-700">sin presupuesto</span>}
                      {esCompras && c.estado !== "DESCARTADA" && editaComparativa && <Link href={`/cotizaciones/${c.id}`} className="link text-xs">Archivos</Link>}
                      {esCompras && s.estado === "EN_COTIZACION" && c.estado !== "ELEGIDA" && c.estado !== "DESCARTADA" && (
                        <>
                          <Link href={`/cotizaciones/${c.id}`} className="link text-xs">{c.estado === "PEDIDA" ? "Cargar precios" : "Editar precios"}</Link>
                          <ActionForm action={descartarCotizacionAction}>
                            <input type="hidden" name="cotizacionId" value={c.id} />
                            <input type="hidden" name="solicitudId" value={s.id} />
                            <Submit className="text-xs text-red-700 hover:underline">Descartar</Submit>
                          </ActionForm>
                        </>
                      )}
                    </li>
                  ))}
                </ul>

                {puedeRegistrar && provsPresupuesto.length > 0 && (
                  <details className="mb-3 rounded-lg border border-slate-200 p-3" open={s.cotizaciones.length === 0}>
                    <summary className="cursor-pointer text-sm font-semibold">Cargar presupuesto recibido (PDF o imagen)</summary>
                    <ActionForm action={registrarPresupuestoAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                      <input type="hidden" name="solicitudId" value={s.id} />
                      <div>
                        <label className="label">Proveedor</label>
                        <select name="proveedorId" className="input" required defaultValue="">
                          <option value="">Elegí…</option>
                          {provsPresupuesto.map((p) => <option key={p.id} value={p.id}>{p.razonSocial}{p.estado === "POTENCIAL" ? " (potencial)" : ""}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="label">Archivo (hasta {MAX_ADJUNTO_TEXTO})</label>
                        <input type="file" name="archivo" accept={ACCEPT_PRESUPUESTO} className="input" required />
                      </div>
                      <Submit>Cargar</Submit>
                    </ActionForm>
                    <p className="mt-2 text-xs text-slate-500">Desde el celular podés sacarle una foto al presupuesto. Después se cargan los precios para el cuadro comparativo. Si el proveedor no está, dalo de alta en <Link href="/proveedores/nuevo" className="link">Proveedores</Link>.</p>
                  </details>
                )}

                {proveedores.length > 0 && (
                  <details className="rounded-lg border border-slate-200 p-3" open={s.cotizaciones.length === 0 && !puedeRegistrar}>
                    <summary className="cursor-pointer text-sm font-semibold">Pedir cotización a proveedores</summary>
                    <ActionForm action={pedirCotizacionesAction} className="mt-3 space-y-2">
                      <input type="hidden" name="solicitudId" value={s.id} />
                      <div className="grid gap-1 sm:grid-cols-2">
                        {[...sugeridos, ...otros].map((p) => (
                          <label key={p.id} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" name="proveedorId" value={p.id} />
                            <span className={sugeridos.includes(p) ? "" : "text-slate-500"}>{p.razonSocial}</span>
                            {p.estado === "POTENCIAL" && <Badge color="bg-amber-100 text-amber-800">Potencial</Badge>}
                          </label>
                        ))}
                      </div>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="email" defaultChecked /> Enviar el pedido por email</label>
                      <Submit>Pedir cotización</Submit>
                    </ActionForm>
                  </details>
                )}
              </div>
            )}

            {/* ---------------- Comparativa y justificación ---------------- */}
            {(editaComparativa || s.justificacionCompra || s.comparativaRequerida !== null) && (
              <div className="card" id="comparativa">
                <h2 className="h2">Comparativa y justificación</h2>
                {editaComparativa ? (
                  <ActionForm action={definirComparativaAction} className="space-y-3" mostrarOk>
                    <input type="hidden" name="solicitudId" value={s.id} />
                    <fieldset className="space-y-1 text-sm">
                      <label className="flex items-start gap-2"><input type="radio" name="modo" value="AUTO" defaultChecked={s.comparativaRequerida === null} className="mt-1" /> <span>Según el monto <span className="text-slate-500">(se compara arriba de {money(umbral)}, salvo compras Críticas)</span></span></label>
                      <label className="flex items-start gap-2"><input type="radio" name="modo" value="SI" defaultChecked={s.comparativaRequerida === true} className="mt-1" /> <span>Requiere comparativa <span className="text-slate-500">(al menos {minCot} presupuestos, cualquiera sea el monto)</span></span></label>
                      <label className="flex items-start gap-2"><input type="radio" name="modo" value="NO" defaultChecked={s.comparativaRequerida === false} className="mt-1" /> <span>No requiere comparativa <span className="text-slate-500">(indicar motivo y justificación)</span></span></label>
                    </fieldset>
                    <div>
                      <label className="label">Motivo si no se compara</label>
                      <select name="motivo" className="input" defaultValue={s.motivoSinComparativa ?? ""}>
                        <option value="">—</option>
                        {MOTIVOS_SIN_COMPARATIVA.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="label">Justificación</label>
                      <textarea name="justificacion" className="input" rows={3} defaultValue={s.justificacionCompra ?? ""} placeholder="Por qué se elige este proveedor o por qué no se comparan presupuestos (precio, plazo, calidad, exclusividad, urgencia…)" />
                    </div>
                    <Submit className="btn-secondary">Guardar</Submit>
                  </ActionForm>
                ) : (
                  <div className="space-y-1 text-sm">
                    <p><b>Comparativa:</b> {exigida ? "requerida" : s.comparativaRequerida === false ? `no requerida (${s.motivoSinComparativa})` : "no requerida por monto"}</p>
                    {s.justificacionCompra && <p className="whitespace-pre-line"><b>Justificación:</b> {s.justificacionCompra}</p>}
                  </div>
                )}
              </div>
            )}

            {esCompras && s.estado === "COMPRA_CRITICA" && (
              <div className="card border-red-300">
                <h2 className="h2">Compra crítica</h2>
                <p className="mb-3 text-sm text-slate-600">Podés pedir cotizaciones rápidas (arriba) o comprar directo a un proveedor y emitir la OC ya.</p>
                <Link href={`${path}/compra-directa`} className="btn-danger">Compra directa y emitir OC</Link>
              </div>
            )}

            {esCompras && s.estado === "ADJUDICADA" && (
              <div className="card border-indigo-300">
                <h2 className="h2">Emitir orden de compra</h2>
                <ActionForm action={emitirOCAction} className="space-y-2">
                  <input type="hidden" name="solicitudId" value={s.id} />
                  <textarea name="observaciones" className="input" rows={2} placeholder="Observaciones para el proveedor (horario de entrega, etc.)" />
                  <Submit>Emitir OC</Submit>
                </ActionForm>
              </div>
            )}

            {s.ordenes.length > 0 && (
              <div className="card overflow-x-auto">
                <h2 className="h2">Órdenes de compra</h2>
                <table className="tbl">
                  <thead><tr><th>Número</th><th>Proveedor</th><th>Emitida</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
                  <tbody>
                    {s.ordenes.map((o) => (
                      <tr key={o.id}>
                        <td><Link className="link" href={`/ordenes/${o.id}`}>{o.numero}</Link></td>
                        <td>{o.proveedor.razonSocial}</td>
                        <td>{fecha(o.emitidaEl)}</td>
                        <td className="text-right">{money(o.total, o.moneda)}</td>
                        <td>{ESTADO_OC[o.estado]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {esCompras && (s.estado === "RECIBIDA" || s.estado === "RECIBIDA_PARCIAL") && (
              <div className="card">
                <h2 className="h2">Cerrar solicitud</h2>
                <ActionForm action={cerrarAction} className="space-y-2">
                  <input type="hidden" name="solicitudId" value={s.id} />
                  {s.estado === "RECIBIDA_PARCIAL" && <input name="motivo" className="input" placeholder="Motivo del cierre con saldo pendiente" />}
                  <Submit className="btn-secondary">{s.estado === "RECIBIDA_PARCIAL" ? "Cerrar con saldo pendiente" : "Cerrar"}</Submit>
                </ActionForm>
              </div>
            )}

            <Comentarios entidad="Solicitud" entidadId={s.id} path={path} />
          </div>

          <div className="min-w-0 space-y-4">
            <div className="card">
              <h2 className="h2">Circuito de aprobación</h2>
              {!s.aprobaciones.length ? <p className="text-sm text-slate-500">Se arma al enviar la solicitud.</p> : (
                <div className="space-y-3">
                  {rondas.map((r) => {
                    const as = s.aprobaciones.filter((a) => `${a.esPosterior ? "P" : "N"}${a.ronda}` === r);
                    return (
                      <div key={r}>
                        <div className="mb-1 text-xs font-semibold uppercase text-slate-500">{r.startsWith("P") ? "Aprobación posterior (crítica)" : `Ronda ${r.slice(1)}`}</div>
                        <ol className="space-y-2">
                          {as.map((a) => (
                            <li key={a.id} className={`rounded-lg border p-2 text-sm ${enCurso.some((x) => x.id === a.id) ? "border-amber-400 bg-amber-50" : "border-slate-200"}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium">Nivel {a.nivel} · {a.nombre}</span>
                                <Badge color={a.decision === "APROBADA" ? "bg-emerald-100 text-emerald-800" : a.decision === "RECHAZADA" ? "bg-red-100 text-red-800" : a.decision === "OBSERVADA" ? "bg-orange-100 text-orange-800" : "bg-slate-100 text-slate-600"}>{DECISION[a.decision]}</Badge>
                              </div>
                              <div className="text-xs text-slate-500">
                                {a.aprobador ? a.aprobador.nombre : rolesQueDeciden(a.roles, a.esPosterior).map((x) => ROL[x]).join(" o ")}
                                {a.decididaEl && ` · ${fechaHora(a.decididaEl)}`}
                              </div>
                              {a.comentario && <div className="mt-1 text-xs italic">“{a.comentario}”</div>}
                            </li>
                          ))}
                        </ol>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <Adjuntos entidad="Solicitud" entidadId={s.id} path={path} />
            <Historial entidad="Solicitud" entidadId={s.id} />
            {cancelable && (
              <details className="card">
                <summary className="cursor-pointer text-sm font-semibold text-red-700">Cancelar solicitud</summary>
                <ActionForm action={cancelarAction} className="mt-2 space-y-2">
                  <input type="hidden" name="id" value={s.id} />
                  <input name="motivo" className="input" placeholder="Motivo" required />
                  <Submit className="btn-danger" confirmar="¿Cancelar la solicitud?">Cancelar solicitud</Submit>
                </ActionForm>
              </details>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
