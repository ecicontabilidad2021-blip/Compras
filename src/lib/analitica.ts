// Indicadores del dashboard y datos de los reportes exportables.
import { prisma } from "./db";
import { tieneRol, sedesVisibles, type UsuarioSesion } from "./permisos";
import { CONTROLADO, ESTADO_CONTROL, ESTADO_OC, ESTADO_PAGO, ESTADO_SOLICITUD, ORIGEN, PRIORIDAD, TIPO_MOVIMIENTO } from "./labels";
import { cuitFmt, isoDate, parseDate } from "./format";
import { facturacionActiva, tipoCambioVigente } from "./parametros";
import { evaluacionesVencidas, criticasSinRespaldo } from "./pes03";
import { lotesPorVencer, rangoVencimiento, sugerenciasReposicion } from "./stock";
import { nombreArea } from "./areas";

const DIA = 86_400_000;

export const ROLES_ANALITICA = ["COMPRAS", "ADMIN", "TESORERIA", "GERENTE_AF", "DIRECCION", "GERENTE_OPERACIONES"] as const;
export const puedeVerAnalitica = (u: UsuarioSesion) => tieneRol(u, ...ROLES_ANALITICA);

export type Filtro = { desde: Date; hasta: Date; sedeIds: string[] | null };

/** Arma el filtro desde los parámetros de la URL; por defecto, los últimos 6 meses. Respeta las sedes que ve el usuario. */
export function filtroDesde(u: UsuarioSesion, sp: { desde?: string | null; hasta?: string | null; sede?: string | null }): Filtro {
  const hasta = parseDate(sp.hasta ?? null) ?? parseDate(isoDate(new Date()))!;
  const d = parseDate(sp.desde ?? null);
  const [y, m] = isoDate(hasta).split("-").map(Number);
  const ini = new Date(Date.UTC(y, m - 1 - 5, 1));
  const desde = d ?? parseDate(ini.toISOString().slice(0, 10))!;
  const visibles = sedesVisibles(u);
  let sedeIds = visibles;
  if (sp.sede) sedeIds = visibles && !visibles.includes(sp.sede) ? [] : [sp.sede];
  // incluir todo el día de "hasta"
  return { desde: new Date(desde.getTime() - 12 * 3600_000), hasta: new Date(hasta.getTime() + 12 * 3600_000 - 1), sedeIds };
}

const enPesos = (importe: number, tc: unknown) => importe * (tc ? Number(tc) : 1);
const mes = (d: Date) => isoDate(d).slice(0, 7);

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

/** Gasto comprometido en OC emitidas (neto de IVA, en pesos) en el período. */
export async function gasto(f: Filtro) {
  const items = await prisma.ordenCompraItem.findMany({
    where: { orden: { estado: { not: "ANULADA" }, emitidaEl: { gte: f.desde, lte: f.hasta }, ...(f.sedeIds ? { sedeEntregaId: { in: f.sedeIds } } : {}) } },
    include: { producto: { include: { categoria: true } }, solicitudItem: { include: { categoria: true } }, orden: { include: { proveedor: true, sedeEntrega: true } } },
  });
  return items.map((i) => ({
    mes: mes(i.orden.emitidaEl),
    categoria: (i.producto?.categoria ?? i.solicitudItem?.categoria)?.nombre ?? "Sin categoría",
    sede: i.orden.sedeEntrega.nombre,
    proveedor: i.orden.proveedor.razonSocial,
    oc: i.orden.numero,
    descripcion: i.descripcion,
    importe: enPesos(Number(i.cantidad) * Number(i.precioUnitario), i.orden.tipoCambio),
  }));
}

export function agrupar<T>(filas: T[], clave: (x: T) => string, valor: (x: T) => number) {
  const m = new Map<string, number>();
  for (const x of filas) m.set(clave(x), (m.get(clave(x)) ?? 0) + valor(x));
  return [...m.entries()].map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v);
}

/** Meses del período en orden, para que los meses sin gasto aparezcan en cero. */
export function mesesDelPeriodo(f: Filtro) {
  const out: string[] = [];
  const [y, m] = mes(new Date(f.desde.getTime() + 12 * 3600_000)).split("-").map(Number);
  const fin = mes(f.hasta);
  for (let i = 0; i < 36; i++) {
    const k = new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7);
    if (k > fin) break;
    out.push(k);
  }
  return out;
}

export const ESTADOS_ABIERTOS = ["EN_APROBACION", "OBSERVADA", "APROBADA", "COMPRA_CRITICA", "EN_COTIZACION", "ADJUDICADA", "OC_EMITIDA", "RECIBIDA_PARCIAL"] as const;

export async function solicitudesAbiertasPorEstado(f: Filtro) {
  const g = await prisma.solicitud.groupBy({
    by: ["estado"], _count: true,
    where: { estado: { in: [...ESTADOS_ABIERTOS] }, ...(f.sedeIds ? { sedeId: { in: f.sedeIds } } : {}) },
  });
  const c = Object.fromEntries(g.map((x) => [x.estado, x._count]));
  return ESTADOS_ABIERTOS.map((e) => ({ estado: e, etiqueta: ESTADO_SOLICITUD[e], cantidad: c[e] ?? 0 }));
}

/**
 * Tiempo promedio por etapa del circuito, con los hitos de cada compra:
 * envío → aprobación → OC → primera recepción → factura → pago.
 */
export async function tiemposPorEtapa(f: Filtro) {
  const conFacturas = await facturacionActiva();
  const sols = await prisma.solicitud.findMany({
    where: { enviadaEl: { gte: f.desde, lte: f.hasta }, ...(f.sedeIds ? { sedeId: { in: f.sedeIds } } : {}) },
    select: {
      enviadaEl: true, aprobadaEl: true, prioridad: true,
      ordenes: { where: { estado: { not: "ANULADA" } }, select: { emitidaEl: true, recepciones: { select: { fecha: true }, orderBy: { fecha: "asc" }, take: 1 }, facturas: { where: { estadoPago: { not: "ANULADA" } }, select: { fecha: true, pagos: { select: { fecha: true }, orderBy: { fecha: "asc" }, take: 1 } }, orderBy: { fecha: "asc" }, take: 1 } } },
    },
  });
  const etapas = [
    { etapa: "Aprobación", desde: "enviada", hasta: "aprobada" },
    { etapa: "Cotización y OC", desde: "aprobada", hasta: "oc" },
    { etapa: "Entrega del proveedor", desde: "oc", hasta: "recepcion" },
    { etapa: "Facturación", desde: "recepcion", hasta: "factura" },
    { etapa: "Pago", desde: "factura", hasta: "pago" },
  ] as const;
  const acc = etapas.map(() => ({ suma: 0, n: 0 }));
  for (const s of sols) {
    const oc = s.ordenes[0];
    const h: Record<string, Date | null | undefined> = {
      enviada: s.enviadaEl, aprobada: s.aprobadaEl, oc: oc?.emitidaEl, recepcion: oc?.recepciones[0]?.fecha,
      factura: oc?.facturas[0]?.fecha, pago: oc?.facturas[0]?.pagos[0]?.fecha,
    };
    etapas.forEach((e, i) => {
      const a = h[e.desde], b = h[e.hasta];
      if (a && b && b >= a) { acc[i].suma += (b.getTime() - a.getTime()) / DIA; acc[i].n++; }
    });
  }
  const filas = etapas.map((e, i) => ({ etapa: e.etapa, dias: acc[i].n ? acc[i].suma / acc[i].n : null, casos: acc[i].n }));
  // Sin el módulo de facturas y pagos, el circuito termina en la recepción.
  return conFacturas ? filas : filas.filter((x) => x.etapa !== "Facturación" && x.etapa !== "Pago");
}

export async function urgentesVsProgramadas(f: Filtro) {
  const g = await prisma.solicitud.groupBy({
    by: ["prioridad", "origen"], _count: true, _sum: { montoEstimado: true },
    where: { enviadaEl: { gte: f.desde, lte: f.hasta }, ...(f.sedeIds ? { sedeId: { in: f.sedeIds } } : {}) },
  });
  const total = g.reduce((a, x) => a + x._count, 0);
  const sum = (p: (x: (typeof g)[number]) => boolean) => {
    const xs = g.filter(p);
    return { cantidad: xs.reduce((a, x) => a + x._count, 0), monto: xs.reduce((a, x) => a + Number(x._sum.montoEstimado ?? 0), 0) };
  };
  return {
    total,
    filas: [
      { etiqueta: "Programadas", ...sum((x) => x.origen === "PROGRAMADA" && x.prioridad === "NORMAL") },
      { etiqueta: "Necesidad actual (normal)", ...sum((x) => x.origen === "NECESIDAD_ACTUAL" && x.prioridad === "NORMAL") },
      { etiqueta: PRIORIDAD.URGENTE, ...sum((x) => x.prioridad === "URGENTE") },
      { etiqueta: PRIORIDAD.CRITICA, ...sum((x) => x.prioridad === "CRITICA") },
    ],
  };
}

export async function alertas(u: UsuarioSesion, sedeIds: string[] | null) {
  const hoy = new Date();
  const conFacturas = await facturacionActiva();
  const [reponer, porVencer, docs, pagosVencidos, conDif, objetadas, aEvaluar, sinRespaldo] = await Promise.all([
    sugerenciasReposicion(sedeIds),
    lotesPorVencer(sedeIds, 30),
    prisma.documentoProveedor.count({ where: { venceEl: { lte: new Date(Date.now() + 30 * DIA) }, proveedor: { estado: { in: ["APROBADO", "POTENCIAL"] } } } }),
    conFacturas
      ? prisma.factura.aggregate({ where: { estadoPago: { in: ["PENDIENTE", "PROGRAMADA"] }, fechaEstimadaPago: { lt: hoy } }, _count: true, _sum: { total: true } })
      : { _count: 0, _sum: { total: 0 } },
    conFacturas ? prisma.factura.count({ where: { estadoControl: "CON_DIFERENCIAS", estadoPago: { not: "ANULADA" } } }) : 0,
    prisma.solicitud.count({ where: { estadoPosterior: "OBJETADA" } }),
    evaluacionesVencidas(),
    criticasSinRespaldo(),
  ]);
  const vencidos = porVencer.filter((l) => rangoVencimiento(l.lote!.vencimiento) === "VENCIDO").length;
  const items = [
    { texto: "Productos bajo punto de pedido", n: reponer.length, href: "/stock/reposicion", grave: reponer.some((r) => r.bajoMinimo) },
    { texto: "Lotes vencidos con saldo", n: vencidos, href: "/stock/vencimientos", grave: true },
    { texto: "Lotes que vencen en 30 días", n: porVencer.length - vencidos, href: "/stock/vencimientos", grave: false },
    { texto: "Documentos de proveedores vencidos o por vencer", n: docs, href: "/proveedores", grave: false },
    ...(conFacturas
      ? [
          { texto: "Facturas con pago vencido", n: pagosVencidos._count, href: "/facturas?vencidas=1", grave: true, monto: Number(pagosVencidos._sum.total ?? 0) },
          { texto: "Facturas con diferencias sin aprobar", n: conDif, href: "/facturas?control=CON_DIFERENCIAS", grave: true },
        ]
      : []),
    { texto: "Compras críticas objetadas", n: objetadas, href: "/solicitudes", grave: true },
    { texto: "Proveedores sin evaluación de desempeño del último semestre", n: aEvaluar.length, href: "/proveedores?evaluar=1", grave: false },
    { texto: "Categorías críticas con menos de dos proveedores aprobados", n: sinRespaldo.length, href: "/proveedores", grave: false },
  ];
  void u;
  return items;
}

/**
 * Indicadores de desempeño de compras (KPI) calculados con los datos que ya se cargan:
 * OC, recepciones, cotizaciones, histórico de precios y documentación de proveedores.
 * Respetan el período y las sedes del filtro (salvo el padrón de proveedores, que es de toda la empresa).
 */
export async function kpiCompras(f: Filtro) {
  const hoy = new Date();
  const periodo = { gte: f.desde, lte: f.hasta };
  const sedeOC = f.sedeIds ? { sedeEntregaId: { in: f.sedeIds } } : {};
  const [ocs, recItems, tcHoy, aprobados] = await Promise.all([
    prisma.ordenCompra.findMany({
      where: { estado: { notIn: ["ANULADA", "BORRADOR"] }, emitidaEl: periodo, ...sedeOC },
      select: {
        id: true, estado: true, emitidaEl: true, plazoEntregaDias: true, tipoCambio: true, solicitudId: true, proveedorId: true,
        cotizacion: { select: { neto: true, moneda: true } },
        solicitud: { select: { cotizaciones: { where: { estado: { in: ["RECIBIDA", "ELEGIDA", "DESCARTADA"] }, neto: { not: null } }, select: { neto: true, moneda: true } } } },
        items: { select: { id: true, cantidad: true } },
        recepciones: { select: { fecha: true, items: { select: { ordenItemId: true, cantidadRecibida: true } } }, orderBy: { fecha: "asc" } },
        proveedor: { select: { documentos: { select: { venceEl: true } } } },
      },
    }),
    prisma.recepcionItem.findMany({
      where: { recepcion: { fecha: periodo, ...(f.sedeIds ? { sedeId: { in: f.sedeIds } } : {}) } },
      select: { cantidadRecibida: true, cantidadRechazada: true, estadoProducto: true },
    }),
    tipoCambioVigente(),
    prisma.proveedor.count({ where: { estado: "APROBADO" } }),
  ]);
  const pct = (a: number, b: number) => (b ? (a / b) * 100 : null);

  // Exactitud del pedido: renglones recibidos sin rechazos ni diferencias en el estado del producto.
  const renglonesOk = recItems.filter((i) => Number(i.cantidadRechazada) === 0 && i.estadoProducto === "CONFORME").length;
  // Devoluciones: unidades rechazadas sobre el total entregado (recibido + rechazado).
  const recibidas = recItems.reduce((a, i) => a + Number(i.cantidadRecibida), 0);
  const rechazadas = recItems.reduce((a, i) => a + Number(i.cantidadRechazada), 0);

  // Entregas completas (la primera entrega cubre todo lo pedido) y a tiempo (dentro del plazo de la OC).
  let conEntrega = 0, completas = 0, entregas = 0, aTiempo = 0;
  for (const oc of ocs) {
    if (!oc.recepciones.length) continue;
    conEntrega++;
    const primera = new Map<string, number>();
    for (const i of oc.recepciones[0].items) primera.set(i.ordenItemId, (primera.get(i.ordenItemId) ?? 0) + Number(i.cantidadRecibida));
    if (oc.items.every((i) => (primera.get(i.id) ?? 0) + 1e-9 >= Number(i.cantidad))) completas++;
    // Mismo criterio que la evaluación de desempeño del proveedor: cada entrega, contra emisión + plazo (día incluido).
    if (oc.plazoEntregaDias === null) continue;
    const limite = oc.emitidaEl.getTime() + (oc.plazoEntregaDias + 1) * DIA;
    for (const r of oc.recepciones) { entregas++; if (r.fecha.getTime() <= limite) aTiempo++; }
  }

  // OC cerradas: recibidas por completo sobre las emitidas en el período.
  const cerradas = ocs.filter((o) => o.estado === "RECIBIDA").length;

  // Proveedores activos (con OC en el período) y cuántos tienen la documentación al día.
  const activos = new Map<string, { venceEl: Date | null }[]>();
  for (const o of ocs) activos.set(o.proveedorId, o.proveedor.documentos);
  const certificados = [...activos.values()].filter((docs) => docs.length > 0 && docs.every((d) => !d.venceEl || d.venceEl >= hoy)).length;

  // Ahorro por cotización: la cotización más cara recibida contra la elegida (solicitudes con 2 o más cotizaciones).
  const tc = (m: string, ocTc: unknown) => (m === "USD" ? (ocTc ? Number(ocTc) : tcHoy ?? 1) : 1);
  let ahorro = 0, baseAhorro = 0, comparadas = 0;
  const vistas = new Set<string>();
  for (const o of ocs) {
    if (!o.cotizacion?.neto || vistas.has(o.solicitudId) || o.solicitud.cotizaciones.length < 2) continue;
    vistas.add(o.solicitudId);
    const elegida = Number(o.cotizacion.neto) * tc(o.cotizacion.moneda, o.tipoCambio);
    const max = Math.max(...o.solicitud.cotizaciones.map((c) => Number(c.neto) * tc(c.moneda, o.tipoCambio)));
    if (max <= 0) continue;
    comparadas++;
    ahorro += Math.max(0, max - elegida);
    baseAhorro += max;
  }

  const variacion = await variacionPrecios(f, tcHoy);

  return {
    exactitud: { pct: pct(renglonesOk, recItems.length), ok: renglonesOk, total: recItems.length },
    completas: { pct: pct(completas, conEntrega), ok: completas, total: conEntrega },
    aTiempo: { pct: pct(aTiempo, entregas), ok: aTiempo, total: entregas },
    devoluciones: { pct: pct(rechazadas, recibidas + rechazadas), rechazadas, total: recibidas + rechazadas },
    ocCerradas: { pct: pct(cerradas, ocs.length), ok: cerradas, total: ocs.length },
    proveedores: { activos: activos.size, aprobados },
    certificados: { pct: pct(certificados, activos.size), ok: certificados, total: activos.size },
    ahorro: { monto: ahorro, pct: pct(ahorro, baseAhorro), solicitudes: comparadas },
    variacion,
  };
}

/**
 * Variación de precios: cada renglón de catálogo comprado en el período contra la compra anterior del mismo producto
 * (en pesos, cualquier sede). Promedio ponderado por el monto de la compra anterior.
 */
async function variacionPrecios(f: Filtro, tcHoy: number | null) {
  const items = await prisma.ordenCompraItem.findMany({
    where: { productoId: { not: null }, orden: { estado: { notIn: ["ANULADA", "BORRADOR"] }, emitidaEl: { lte: f.hasta } } },
    select: {
      productoId: true, cantidad: true, precioUnitario: true, producto: { select: { codigo: true, descripcion: true } },
      orden: { select: { emitidaEl: true, moneda: true, tipoCambio: true, sedeEntregaId: true } },
    },
    orderBy: { orden: { emitidaEl: "asc" } },
  });
  const ultimo = new Map<string, number>();
  const porProducto = new Map<string, { producto: string; antes: number; ahora: number; base: number; nuevo: number }>();
  let base = 0, nuevo = 0;
  for (const i of items) {
    const o = i.orden;
    const precio = Number(i.precioUnitario) * (o.moneda === "USD" ? (o.tipoCambio ? Number(o.tipoCambio) : tcHoy ?? 1) : 1);
    const prev = ultimo.get(i.productoId!);
    ultimo.set(i.productoId!, precio);
    const enFiltro = o.emitidaEl >= f.desde && (!f.sedeIds || f.sedeIds.includes(o.sedeEntregaId));
    if (!enFiltro || prev === undefined || prev <= 0) continue;
    const q = Number(i.cantidad);
    base += prev * q;
    nuevo += precio * q;
    const p = porProducto.get(i.productoId!) ?? { producto: `${i.producto!.codigo} ${i.producto!.descripcion}`, antes: prev, ahora: precio, base: 0, nuevo: 0 };
    p.ahora = precio;
    p.base += prev * q;
    p.nuevo += precio * q;
    porProducto.set(i.productoId!, p);
  }
  const productos = [...porProducto.values()]
    .map((p) => ({ producto: p.producto, antes: p.antes, ahora: p.ahora, pct: ((p.nuevo - p.base) / p.base) * 100 }))
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  return { pct: base ? ((nuevo - base) / base) * 100 : null, productos };
}

// ---------------------------------------------------------------------------
// Reportes
// ---------------------------------------------------------------------------

export type Columna = { key: string; header: string; tipo?: "texto" | "money" | "qty" | "fecha"; ancho?: number };
export type Reporte = { titulo: string; columnas: Columna[]; filas: Record<string, string | number | Date | null>[]; totales?: string[] };

export const REPORTES: Record<string, { titulo: string; descripcion: string; usaPeriodo: boolean }> = {
  solicitudes: { titulo: "Solicitudes de compra", descripcion: "Todas las solicitudes enviadas en el período, con estado, prioridad y montos.", usaPeriodo: true },
  ordenes: { titulo: "Órdenes de compra", descripcion: "OC emitidas en el período por proveedor, con estado y montos.", usaPeriodo: true },
  gasto: { titulo: "Gasto por renglón", descripcion: "Renglones de OC (neto, en pesos) con categoría, sede y proveedor, para tablas dinámicas.", usaPeriodo: true },
  facturas: { titulo: "Facturas y pagos", descripcion: "Facturas cargadas en el período, control de 3 vías, saldo y fecha de pago.", usaPeriodo: true },
  stock: { titulo: "Stock valorizado", descripcion: "Existencias actuales por sede y producto, valorizadas al último precio de compra.", usaPeriodo: false },
  vencimientos: { titulo: "Vencimientos", descripcion: "Lotes con saldo que vencen en los próximos 90 días (incluye vencidos).", usaPeriodo: false },
  controlados: { titulo: "Libro de controlados", descripcion: "Movimientos de psicofármacos y estupefacientes del período.", usaPeriodo: true },
};

/** Reportes visibles según los módulos activos. */
export async function reportesDisponibles() {
  const conFacturas = await facturacionActiva();
  return Object.entries(REPORTES).filter(([k]) => conFacturas || k !== "facturas");
}

export async function generarReporte(tipo: string, f: Filtro): Promise<Reporte | null> {
  const sede = (campo: string) => (f.sedeIds ? { [campo]: { in: f.sedeIds } } : {});
  const periodo = { gte: f.desde, lte: f.hasta };
  switch (tipo) {
    case "solicitudes": {
      const xs = await prisma.solicitud.findMany({
        where: { enviadaEl: periodo, ...sede("sedeId") },
        include: { sede: true, unidad: true, area: { include: { padre: true } }, centroCosto: true, solicitante: true },
        orderBy: { enviadaEl: "asc" },
      });
      return {
        titulo: REPORTES.solicitudes.titulo,
        columnas: [
          { key: "numero", header: "Número", ancho: 16 }, { key: "enviada", header: "Enviada", tipo: "fecha" }, { key: "sede", header: "Sede", ancho: 18 },
          { key: "unidad", header: "Unidad" }, { key: "area", header: "Área", ancho: 16 }, { key: "cc", header: "Centro de costo", ancho: 20 },
          { key: "solicitante", header: "Solicitante", ancho: 22 }, { key: "prioridad", header: "Prioridad" }, { key: "origen", header: "Origen", ancho: 16 },
          { key: "estado", header: "Estado", ancho: 18 }, { key: "estimado", header: "Monto estimado", tipo: "money" }, { key: "aprobado", header: "Monto aprobado", tipo: "money" },
        ],
        filas: xs.map((s) => ({
          numero: s.numero, enviada: s.enviadaEl, sede: s.sede.nombre, unidad: s.unidad?.codigo ?? "", area: nombreArea(s.area), cc: `${s.centroCosto.codigo} ${s.centroCosto.nombre}`,
          solicitante: s.solicitante.nombre, prioridad: PRIORIDAD[s.prioridad], origen: ORIGEN[s.origen], estado: ESTADO_SOLICITUD[s.estado],
          estimado: Number(s.montoEstimado), aprobado: s.montoAprobado === null ? null : Number(s.montoAprobado),
        })),
        totales: ["estimado", "aprobado"],
      };
    }
    case "ordenes": {
      const xs = await prisma.ordenCompra.findMany({
        where: { emitidaEl: periodo, ...sede("sedeEntregaId") },
        include: { proveedor: true, sedeEntrega: true, solicitud: true },
        orderBy: { emitidaEl: "asc" },
      });
      return {
        titulo: REPORTES.ordenes.titulo,
        columnas: [
          { key: "numero", header: "OC", ancho: 20 }, { key: "fecha", header: "Emitida", tipo: "fecha" }, { key: "solicitud", header: "Solicitud", ancho: 16 },
          { key: "proveedor", header: "Proveedor", ancho: 30 }, { key: "cuit", header: "CUIT", ancho: 15 }, { key: "sede", header: "Entrega en", ancho: 18 },
          { key: "estado", header: "Estado", ancho: 16 }, { key: "moneda", header: "Moneda" }, { key: "neto", header: "Neto", tipo: "money" }, { key: "total", header: "Total", tipo: "money" },
          { key: "totalPesos", header: "Total en $", tipo: "money" },
        ],
        filas: xs.map((o) => ({
          numero: o.numero, fecha: o.emitidaEl, solicitud: o.solicitud.numero, proveedor: o.proveedor.razonSocial, cuit: cuitFmt(o.proveedor.cuit), sede: o.sedeEntrega.nombre,
          estado: ESTADO_OC[o.estado], moneda: o.moneda, neto: Number(o.subtotal), total: Number(o.total), totalPesos: o.estado === "ANULADA" ? 0 : enPesos(Number(o.total), o.tipoCambio),
        })),
        totales: ["totalPesos"],
      };
    }
    case "gasto": {
      const xs = await gasto(f);
      return {
        titulo: REPORTES.gasto.titulo,
        columnas: [
          { key: "mes", header: "Mes" }, { key: "oc", header: "OC", ancho: 20 }, { key: "categoria", header: "Categoría", ancho: 22 }, { key: "sede", header: "Sede", ancho: 18 },
          { key: "proveedor", header: "Proveedor", ancho: 30 }, { key: "descripcion", header: "Renglón", ancho: 36 }, { key: "importe", header: "Neto en $", tipo: "money" },
        ],
        filas: xs.sort((a, b) => a.mes.localeCompare(b.mes) || a.oc.localeCompare(b.oc)),
        totales: ["importe"],
      };
    }
    case "facturas": {
      if (!(await facturacionActiva())) return null;
      const xs = await prisma.factura.findMany({
        where: { fecha: periodo, ...(f.sedeIds ? { orden: { sedeEntregaId: { in: f.sedeIds } } } : {}) },
        include: { proveedor: true, orden: true, pagos: true },
        orderBy: { fecha: "asc" },
      });
      return {
        titulo: REPORTES.facturas.titulo,
        columnas: [
          { key: "comprobante", header: "Comprobante", ancho: 20 }, { key: "fecha", header: "Fecha", tipo: "fecha" }, { key: "proveedor", header: "Proveedor", ancho: 30 },
          { key: "oc", header: "OC", ancho: 20 }, { key: "control", header: "Control 3 vías", ancho: 20 }, { key: "estado", header: "Estado de pago", ancho: 14 },
          { key: "vence", header: "Pago estimado", tipo: "fecha" }, { key: "total", header: "Total", tipo: "money" }, { key: "pagado", header: "Pagado", tipo: "money" }, { key: "saldo", header: "Saldo", tipo: "money" },
        ],
        filas: xs.map((x) => {
          const pagado = x.pagos.reduce((a, p) => a + Number(p.importe), 0);
          return {
            comprobante: `${x.tipo} ${x.puntoVenta}-${x.numero}`, fecha: x.fecha, proveedor: x.proveedor.razonSocial, oc: x.orden.numero, control: ESTADO_CONTROL[x.estadoControl],
            estado: ESTADO_PAGO[x.estadoPago], vence: x.fechaProgramada ?? x.fechaEstimadaPago, total: Number(x.total), pagado,
            saldo: x.estadoPago === "ANULADA" ? 0 : Number(x.total) - pagado,
          };
        }),
        totales: ["total", "pagado", "saldo"],
      };
    }
    case "stock": {
      const tc = (await tipoCambioVigente()) ?? 1;
      const xs = await prisma.stockProducto.findMany({
        where: { cantidad: { gt: 0 }, ...sede("sedeId") },
        include: { sede: true, producto: { include: { categoria: true } } },
        orderBy: [{ sede: { nombre: "asc" } }, { producto: { codigo: "asc" } }],
      });
      return {
        titulo: REPORTES.stock.titulo,
        columnas: [
          { key: "sede", header: "Sede", ancho: 18 }, { key: "codigo", header: "Código" }, { key: "producto", header: "Producto", ancho: 36 }, { key: "categoria", header: "Categoría", ancho: 22 },
          { key: "unidad", header: "Unidad" }, { key: "cantidad", header: "Cantidad", tipo: "qty" }, { key: "minimo", header: "Mínimo", tipo: "qty" },
          { key: "precio", header: "Último precio", tipo: "money" }, { key: "valor", header: "Valor", tipo: "money" },
        ],
        filas: xs.map((s) => {
          const precio = Number(s.producto.ultimoPrecio ?? 0) * (s.producto.ultimaMoneda === "USD" ? tc : 1);
          return {
            sede: s.sede.nombre, codigo: s.producto.codigo, producto: s.producto.descripcion, categoria: s.producto.categoria.nombre, unidad: s.producto.unidadMedida,
            cantidad: Number(s.cantidad), minimo: Number(s.minimo), precio, valor: precio * Number(s.cantidad),
          };
        }),
        totales: ["valor"],
      };
    }
    case "vencimientos": {
      const xs = await lotesPorVencer(f.sedeIds, 90);
      return {
        titulo: REPORTES.vencimientos.titulo,
        columnas: [
          { key: "vence", header: "Vence", tipo: "fecha" }, { key: "estado", header: "Situación", ancho: 16 }, { key: "sede", header: "Sede", ancho: 18 },
          { key: "codigo", header: "Código" }, { key: "producto", header: "Producto", ancho: 36 }, { key: "lote", header: "Lote" }, { key: "cantidad", header: "Cantidad", tipo: "qty" },
        ],
        filas: xs.map((l) => {
          const r = rangoVencimiento(l.lote!.vencimiento);
          return {
            vence: l.lote!.vencimiento, estado: r === "VENCIDO" ? "Vencido" : r ? `Hasta ${r} días` : "Hasta 90 días", sede: l.sede.nombre, codigo: l.producto.codigo,
            producto: l.producto.descripcion, lote: l.lote!.numero, cantidad: Number(l.cantidad),
          };
        }),
      };
    }
    case "controlados": {
      const xs = await prisma.movimientoStock.findMany({
        where: { fecha: periodo, producto: { controlado: { not: "NO" } }, ...sede("sedeId") },
        include: { producto: true, sede: true, lote: true, usuario: true, unidad: true },
        orderBy: { fecha: "asc" },
      });
      return {
        titulo: REPORTES.controlados.titulo,
        columnas: [
          { key: "fecha", header: "Fecha", tipo: "fecha" }, { key: "sede", header: "Sede", ancho: 18 }, { key: "producto", header: "Medicamento", ancho: 32 },
          { key: "lista", header: "Lista" }, { key: "lote", header: "Lote" }, { key: "movimiento", header: "Movimiento", ancho: 22 },
          { key: "entrada", header: "Entrada", tipo: "qty" }, { key: "salida", header: "Salida", tipo: "qty" }, { key: "saldo", header: "Saldo", tipo: "qty" },
          { key: "medico", header: "Médico / receta / paciente", ancho: 36 }, { key: "usuario", header: "Registró", ancho: 22 },
        ],
        filas: xs.map((m) => ({
          fecha: m.fecha, sede: m.sede.nombre, producto: m.producto.descripcion, lista: CONTROLADO[m.producto.controlado], lote: m.lote?.numero ?? "",
          movimiento: TIPO_MOVIMIENTO[m.tipo] + (m.unidad ? ` · ${m.unidad.codigo}` : ""), entrada: Number(m.cantidad) > 0 ? Number(m.cantidad) : null,
          salida: Number(m.cantidad) < 0 ? -Number(m.cantidad) : null, saldo: Number(m.saldo),
          medico: [m.medico, m.receta, m.paciente].filter(Boolean).join(" · "), usuario: m.usuario.nombre,
        })),
      };
    }
  }
  return null;
}
