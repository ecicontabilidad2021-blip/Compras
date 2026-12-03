// Resumen diario por email: lo que cada usuario tiene pendiente según sus roles.
import { prisma } from "./db";
import { sedesVisibles, tieneRol, type UsuarioSesion } from "./permisos";
import { aprobacionesPendientesDe } from "./consultas";
import { sugerenciasReposicion, lotesPorVencer, rangoVencimiento } from "./stock";
import { plantillaEmail, type Seccion } from "./emailPlantilla";
import { appUrl, enviarEmailDetallado } from "./notificaciones";
import { fecha, money, qty } from "./format";
import { PRIORIDAD } from "./labels";
import { evaluacionesVencidas, criticasSinRespaldo } from "./pes03";
import { facturacionActiva } from "./parametros";

const DIA = 86_400_000;

export async function seccionesDe(u: UsuarioSesion): Promise<Seccion[]> {
  const base = appUrl();
  const link = (p: string) => (base ? `${base}${p}` : null);
  const hoy = new Date();
  const secciones: Seccion[] = [];
  const add = (titulo: string, items: Seccion["items"]) => { if (items.length) secciones.push({ titulo, items }); };
  const sedes = sedesVisibles(u);

  const aprob = await aprobacionesPendientesDe(u);
  add("Solicitudes que esperan tu aprobación", aprob.map(({ solicitud: s, aprobacion: a }) => ({
    texto: `${s.numero} · ${s.sede.nombre} · ${money(s.montoEstimado)}`,
    detalle: `${a.esPosterior ? "Ratificación de compra crítica" : `Nivel ${a.nivel}`} · ${PRIORIDAD[s.prioridad]} · pidió ${s.solicitante.nombre}${s.enviadaEl ? ` el ${fecha(s.enviadaEl)}` : ""}`,
    url: link(`/solicitudes/${s.id}`),
  })));

  const observadas = await prisma.solicitud.findMany({ where: { solicitanteId: u.id, estado: "OBSERVADA" }, orderBy: { updatedAt: "asc" } });
  add("Tus solicitudes observadas (hay que corregirlas y reenviarlas)", observadas.map((s) => ({ texto: s.numero, detalle: s.justificacion.slice(0, 90), url: link(`/solicitudes/${s.id}`) })));

  if (tieneRol(u, "COMPRAS", "ADMIN")) {
    const porCotizar = await prisma.solicitud.findMany({ where: { estado: { in: ["APROBADA", "COMPRA_CRITICA"] } }, include: { sede: true }, orderBy: { aprobadaEl: "asc" } });
    add("Solicitudes aprobadas para cotizar", porCotizar.map((s) => ({ texto: `${s.numero} · ${s.sede.nombre}`, detalle: `${PRIORIDAD[s.prioridad]} · ${money(s.montoEstimado)}`, url: link(`/solicitudes/${s.id}`) })));
    const sinRespuesta = await prisma.cotizacion.findMany({
      where: { estado: "PEDIDA", pedidaEl: { lt: new Date(Date.now() - 3 * DIA) } },
      include: { proveedor: true, solicitud: true }, orderBy: { pedidaEl: "asc" },
    });
    add("Cotizaciones pedidas hace más de 3 días sin respuesta", sinRespuesta.map((c) => ({ texto: `${c.solicitud.numero} · ${c.proveedor.razonSocial}`, detalle: `Pedida el ${fecha(c.pedidaEl)}`, url: link(`/solicitudes/${c.solicitudId}`) })));
    const docs = await prisma.documentoProveedor.findMany({
      where: { venceEl: { lte: new Date(Date.now() + 30 * DIA) }, proveedor: { estado: { in: ["APROBADO", "POTENCIAL"] } } },
      include: { proveedor: true }, orderBy: { venceEl: "asc" },
    });
    const aEvaluar = await evaluacionesVencidas();
    add(`Proveedores sin evaluación de desempeño del semestre ${aEvaluar[0]?.periodo ?? ""} (RI-12)`, aEvaluar.map((x) => ({ texto: `${x.razonSocial}${x.critico ? " (crítico)" : ""}`, detalle: x.ultimoPeriodo ? `Última evaluación: ${x.ultimoPeriodo}` : "Nunca evaluado", url: link(`/proveedores/${x.id}`) })));
    const sinRespaldo = await criticasSinRespaldo();
    add("Categorías críticas con menos de dos proveedores aprobados (PES-03 6.5.2.1)", sinRespaldo.map((c) => ({ texto: c.nombre, detalle: c.aprobados.length ? `Sólo ${c.aprobados.map((x) => x.razonSocial).join(", ")}` : "Ningún proveedor aprobado", url: link("/proveedores") })));
    add("Documentos de proveedores vencidos o por vencer", docs.map((d) => ({ texto: `${d.proveedor.razonSocial} · ${d.tipo}`, detalle: d.venceEl! < hoy ? `Venció el ${fecha(d.venceEl)}` : `Vence el ${fecha(d.venceEl)}`, url: link(`/proveedores/${d.proveedorId}`) })));
  }

  if (tieneRol(u, "DEPOSITO", "ADMIN")) {
    const aValidar = await prisma.recepcion.findMany({
      where: { requiereValidacion: true, validoId: null, recibioId: { not: u.id }, ...(sedes ? { orden: { sedeEntregaId: { in: sedes } } } : {}) },
      include: { orden: true },
    });
    add("Recepciones de controlados para validar", aValidar.map((r) => ({ texto: `${r.orden.numero} · remito ${r.numeroRemito ?? "s/n"}`, detalle: `Recibida el ${fecha(r.fecha)}`, url: link("/recepciones") })));
    const ocs = await prisma.ordenCompra.findMany({
      where: { estado: { in: ["EMITIDA", "ENVIADA", "RECIBIDA_PARCIAL"] }, plazoEntregaDias: { not: null }, ...(sedes ? { sedeEntregaId: { in: sedes } } : {}) },
      include: { proveedor: true, sedeEntrega: true },
    });
    const atrasadas = ocs.filter((o) => o.emitidaEl.getTime() + (o.plazoEntregaDias ?? 0) * DIA < hoy.getTime());
    add("Órdenes de compra con la entrega atrasada", atrasadas.map((o) => ({ texto: `${o.numero} · ${o.proveedor.razonSocial}`, detalle: `Entrega en ${o.sedeEntrega.nombre}, prometida para el ${fecha(new Date(o.emitidaEl.getTime() + (o.plazoEntregaDias ?? 0) * DIA))}`, url: link(`/ordenes/${o.id}`) })));
    const bajos = (await sugerenciasReposicion(sedes)).filter((s) => s.bajoMinimo);
    add("Productos por debajo del stock mínimo", bajos.map((s) => ({ texto: `${s.producto.descripcion} · ${s.sede.nombre}`, detalle: `Hay ${qty(s.cantidad)}, mínimo ${qty(s.minimo)}; sugerido pedir ${qty(s.sugerida)}`, url: link("/stock/reposicion") })));
    const lotes = await lotesPorVencer(sedes, 30);
    add("Lotes vencidos o que vencen en 30 días", lotes.map((l) => ({
      texto: `${l.producto.descripcion} · lote ${l.lote!.numero} · ${l.sede.nombre}`,
      detalle: `${rangoVencimiento(l.lote!.vencimiento) === "VENCIDO" ? "Vencido" : "Vence"} el ${fecha(l.lote!.vencimiento)} · ${qty(l.cantidad)} u.`,
      url: link("/stock/vencimientos"),
    })));
  }

  const conFacturas = await facturacionActiva();
  if (conFacturas && tieneRol(u, "TESORERIA", "GERENTE_AF", "ADMIN")) {
    const facturas = await prisma.factura.findMany({
      where: { estadoPago: { in: ["PENDIENTE", "PROGRAMADA"] }, fechaEstimadaPago: { lte: new Date(Date.now() + 7 * DIA) } },
      include: { proveedor: true }, orderBy: { fechaEstimadaPago: "asc" },
    });
    add("Pagos vencidos o que vencen en los próximos 7 días", facturas.map((f) => {
      const vence = f.fechaProgramada ?? f.fechaEstimadaPago;
      return { texto: `${f.proveedor.razonSocial} · ${f.tipo} ${f.puntoVenta}-${f.numero} · ${money(f.total, f.moneda)}`, detalle: `${vence < hoy ? "Venció" : "Vence"} el ${fecha(vence)}${f.estadoControl === "CON_DIFERENCIAS" ? " · con diferencias sin aprobar" : ""}`, url: link(`/facturas/${f.id}`) };
    }));
  }
  if (conFacturas && tieneRol(u, "GERENTE_AF", "ADMIN")) {
    const dif = await prisma.factura.findMany({ where: { estadoControl: "CON_DIFERENCIAS", estadoPago: { not: "ANULADA" }, cargoId: { not: u.id } }, include: { proveedor: true } });
    add("Facturas con diferencias para aprobar", dif.map((f) => ({ texto: `${f.proveedor.razonSocial} · ${f.tipo} ${f.puntoVenta}-${f.numero}`, detalle: money(f.total, f.moneda), url: link(`/facturas/${f.id}`) })));
  }
  return secciones;
}

/** Arma y manda el resumen de un usuario. Devuelve null si no tiene nada pendiente. */
export async function enviarResumen(usuarioId: string, forzar = false) {
  const db = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId }, include: { roles: { select: { rol: true, sedeId: true } } } });
  const u: UsuarioSesion = { id: db.id, nombre: db.nombre, email: db.email, cargo: db.cargo, roles: db.roles };
  const secciones = await seccionesDe(u);
  if (!secciones.length && !forzar) return null;
  const total = secciones.reduce((a, s) => a + s.items.length, 0);
  const base = appUrl();
  const { html, text } = await plantillaEmail({
    titulo: `Resumen del día: ${total} pendiente${total === 1 ? "" : "s"}`,
    saludo: db.nombre,
    parrafos: [total ? "Esto es lo que tenés pendiente en el sistema de compras:" : "No tenés nada pendiente hoy."],
    secciones,
    boton: base ? { texto: "Entrar a Compras", url: base } : null,
  });
  const r = await enviarEmailDetallado({ to: db.email, subject: `Compras: ${total} pendiente${total === 1 ? "" : "s"} para hoy`, text, html });
  if (r.ok) await prisma.usuario.update({ where: { id: db.id }, data: { ultimoResumen: new Date() } });
  return r;
}

/** Corrida diaria: un resumen por usuario activo que lo tenga habilitado (una vez por día como máximo). */
export async function enviarResumenes() {
  const desde = new Date(Date.now() - 20 * 3600_000);
  const usuarios = await prisma.usuario.findMany({
    where: { activo: true, resumenDiario: true, OR: [{ ultimoResumen: null }, { ultimoResumen: { lt: desde } }] },
    select: { id: true },
  });
  const res = { enviados: 0, sinPendientes: 0, errores: 0 };
  for (const u of usuarios) {
    const r = await enviarResumen(u.id);
    if (r === null) res.sinPendientes++;
    else if (r.ok) res.enviados++;
    else res.errores++;
  }
  return res;
}
