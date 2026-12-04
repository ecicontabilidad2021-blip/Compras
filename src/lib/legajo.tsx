// "Legajo de pago para el proveedor" (PES-03 6.4.2.1 F): en un solo PDF, la trazabilidad completa
// de la compra que respalda el pago: solicitud y aprobaciones, OC, recepciones, factura con su
// control de 3 vías y pagos.
import { Document, Page, Text, View, Image, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_ECI_PNG, LOGO_ECI_ASPECTO } from "./logoPdf";
import { prisma } from "./db";
import { getParametro } from "./parametros";
import { cuitFmt, fecha, fechaHora, money, qty } from "./format";
import { DECISION, ESTADO_CONTROL, ESTADO_PAGO, ESTADO_PRODUCTO, PRIORIDAD, TIPO_DIFERENCIA } from "./labels";
import { nombreArea } from "./areas";

const st = StyleSheet.create({
  page: { padding: 28, fontSize: 8.5, fontFamily: "Helvetica", color: "#0f172a" },
  h1: { fontSize: 15, fontFamily: "Helvetica-Bold" },
  h2: { fontSize: 10.5, fontFamily: "Helvetica-Bold", marginTop: 12, marginBottom: 4, color: "#008c32" },
  muted: { color: "#475569" },
  bold: { fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", borderBottom: "0.5pt solid #e2e8f0" },
  th: { flexDirection: "row", backgroundColor: "#f1f5f9", fontFamily: "Helvetica-Bold" },
  c: { padding: 3 },
  kv: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 2 },
  ok: { color: "#047857", fontFamily: "Helvetica-Bold" },
  warn: { color: "#b45309", fontFamily: "Helvetica-Bold" },
  foot: { position: "absolute", bottom: 14, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", color: "#64748b", fontSize: 7.5 },
});

function Tabla({ cols, filas }: { cols: { h: string; w: number; r?: boolean }[]; filas: (string | number)[][] }) {
  const tot = cols.reduce((a, c) => a + c.w, 0);
  const w = (i: number) => `${(cols[i].w / tot) * 100}%`;
  return (
    <View>
      <View style={st.th}>{cols.map((c, i) => <Text key={i} style={[st.c, { width: w(i), textAlign: c.r ? "right" : "left" }]}>{c.h}</Text>)}</View>
      {filas.map((f, j) => (
        <View key={j} style={st.row} wrap={false}>{f.map((v, i) => <Text key={i} style={[st.c, { width: w(i), textAlign: cols[i].r ? "right" : "left" }]}>{String(v)}</Text>)}</View>
      ))}
    </View>
  );
}

export async function generarLegajoPago(facturaId: string): Promise<{ pdf: Buffer; nombre: string }> {
  const f = await prisma.factura.findUniqueOrThrow({
    where: { id: facturaId },
    include: {
      proveedor: true, cargo: true, aprobo: true, diferencias: true, items: { include: { ordenItem: true } },
      pagos: { include: { usuario: true }, orderBy: { fecha: "asc" } },
      orden: {
        include: {
          sedeEntrega: true,
          recepciones: { include: { items: { include: { ordenItem: true, lote: true } }, recibio: true, valido: true }, orderBy: { fecha: "asc" } },
          solicitud: { include: { solicitante: true, sede: true, unidad: true, area: { include: { padre: true } }, centroCosto: true, aprobaciones: { include: { aprobador: true }, orderBy: [{ ronda: "asc" }, { nivel: "asc" }] } } },
        },
      },
    },
  });
  const oc = f.orden, s = oc.solicitud, m = oc.moneda;
  const [empresa, cuit] = await Promise.all([getParametro("EMPRESA_NOMBRE"), getParametro("EMPRESA_CUIT")]);
  const pagado = f.pagos.reduce((a, p) => a + Number(p.importe), 0);
  const comprobante = `${f.tipo} ${f.puntoVenta}-${f.numero}`;
  const aprob = s.aprobaciones.filter((a) => a.decision !== "PENDIENTE" || a.ronda === Math.max(...s.aprobaciones.map((x) => x.ronda)));

  const doc = (
    <Document title={`Legajo de pago ${comprobante}`} author={empresa}>
      <Page size="A4" style={st.page}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingBottom: 6, borderBottom: "2pt solid #ff7832" }}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={LOGO_ECI_PNG} style={{ width: 28 * LOGO_ECI_ASPECTO, height: 28, marginBottom: 4 }} />
            <Text style={st.h1}>Legajo de pago</Text>
            <Text style={st.muted}>{empresa} · CUIT {cuit} · PES-03 6.4.2.1 F</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={st.bold}>{f.proveedor.razonSocial}</Text>
            <Text>CUIT {cuitFmt(f.proveedor.cuit)}</Text>
            <Text>Factura {comprobante}</Text>
          </View>
        </View>

        <Text style={st.h2}>1. Solicitud {s.numero}</Text>
        <View style={st.kv}>
          <Text>Pidió: <Text style={st.bold}>{s.solicitante.nombre}</Text></Text>
          <Text>Sede: {s.sede.nombre}{s.unidad ? ` · ${s.unidad.codigo}` : ""}</Text>
          <Text>Área: {nombreArea(s.area)}</Text>
          <Text>Centro de costo: {s.centroCosto.codigo} {s.centroCosto.nombre}</Text>
          <Text>Prioridad: {PRIORIDAD[s.prioridad]}</Text>
          <Text>Enviada: {fecha(s.enviadaEl)}</Text>
        </View>
        <Text style={[st.muted, { marginBottom: 4 }]}>Justificación: {s.justificacion}</Text>
        <Tabla
          cols={[{ h: "Nivel", w: 1 }, { h: "Aprobación", w: 4 }, { h: "Decidió", w: 3 }, { h: "Decisión", w: 2 }, { h: "Fecha", w: 2.5 }, { h: "Comentario", w: 4 }]}
          filas={aprob.map((a) => [`${a.esPosterior ? "Post." : a.nivel}`, a.nombre, a.aprobador?.nombre ?? "—", DECISION[a.decision], fechaHora(a.decididaEl), a.comentario ?? ""])}
        />

        <Text style={st.h2}>2. Orden de compra {oc.numero}</Text>
        <View style={st.kv}>
          <Text>Emitida: {fecha(oc.emitidaEl)}</Text>
          <Text>Entrega: {oc.sedeEntrega.nombre}{oc.plazoEntregaDias !== null ? ` en ${oc.plazoEntregaDias} días` : ""}</Text>
          <Text>Condición de pago: {oc.condicionPago ?? "—"}</Text>
          <Text>Total OC: <Text style={st.bold}>{money(oc.total, m)}</Text></Text>
        </View>

        <Text style={st.h2}>3. Recepciones</Text>
        {!oc.recepciones.length ? <Text style={st.warn}>Sin recepciones registradas.</Text> : oc.recepciones.map((r) => (
          <View key={r.id} style={{ marginBottom: 6 }} wrap={false}>
            <Text>{fechaHora(r.fecha)} · remito {r.numeroRemito ?? "s/n"} · recibió {r.recibio.nombre}{r.valido ? ` · validó ${r.valido.nombre}` : r.requiereValidacion ? " · pendiente de segunda validación" : ""}</Text>
            <Tabla
              cols={[{ h: "Renglón", w: 6 }, { h: "Recibido", w: 1.5, r: true }, { h: "Rechazado", w: 1.5, r: true }, { h: "Estado", w: 2 }, { h: "Lote / vto.", w: 3 }]}
              filas={r.items.map((i) => [i.ordenItem.descripcion, qty(i.cantidadRecibida), qty(i.cantidadRechazada), ESTADO_PRODUCTO[i.estadoProducto], i.lote ? `${i.lote.numero} · ${fecha(i.lote.vencimiento)}` : ""])}
            />
          </View>
        ))}

        <Text style={st.h2}>4. Factura {comprobante} y control de 3 vías</Text>
        <View style={st.kv}>
          <Text>Fecha: {fecha(f.fecha)}</Text>
          <Text>CAE: {f.cae ?? "—"}</Text>
          <Text>Cargó: {f.cargo.nombre}</Text>
          <Text>Control: <Text style={f.estadoControl === "CON_DIFERENCIAS" ? st.warn : st.ok}>{ESTADO_CONTROL[f.estadoControl]}</Text></Text>
        </View>
        <Tabla
          cols={[{ h: "Renglón", w: 6 }, { h: "Cant.", w: 1.3, r: true }, { h: "Precio OC", w: 2, r: true }, { h: "Precio fact.", w: 2, r: true }, { h: "IVA", w: 1, r: true }, { h: "Subtotal", w: 2.2, r: true }]}
          filas={f.items.map((i) => [i.ordenItem.descripcion, qty(i.cantidad), money(i.ordenItem.precioUnitario, m), money(i.precioUnitario, m), `${Number(i.alicuotaIva)} %`, money(Number(i.cantidad) * Number(i.precioUnitario), m)])}
        />
        <View style={{ alignItems: "flex-end", marginTop: 4 }}>
          <Text>Neto {money(f.neto, m)} · IVA {money(f.iva, m)} · Percepciones {money(f.percepciones, m)}</Text>
          <Text style={st.bold}>Total {money(f.total, m)}</Text>
        </View>
        {f.diferencias.length > 0 && (
          <View style={{ marginTop: 6 }} wrap={false}>
            <Tabla
              cols={[{ h: "Diferencia", w: 2 }, { h: "Detalle", w: 6 }, { h: "Esperado", w: 3 }, { h: "Facturado", w: 2 }, { h: "Impacto", w: 2, r: true }]}
              filas={f.diferencias.map((d) => [TIPO_DIFERENCIA[d.tipo], d.detalle, d.esperado, d.facturado, money(d.importe, m)])}
            />
            {f.aprobo && <Text style={{ marginTop: 3 }}>Diferencias aprobadas por {f.aprobo.nombre}: “{f.motivoAprobacion}”</Text>}
          </View>
        )}

        <Text style={st.h2}>5. Pagos</Text>
        <View style={st.kv}>
          <Text>Estado: <Text style={st.bold}>{ESTADO_PAGO[f.estadoPago]}</Text></Text>
          <Text>Fecha estimada: {fecha(f.fechaEstimadaPago)}</Text>
          {f.fechaProgramada && <Text>Programada: {fecha(f.fechaProgramada)}</Text>}
          <Text>Pagado: {money(pagado, m)} · Saldo: {money(Number(f.total) - pagado, m)}</Text>
        </View>
        {f.pagos.length > 0 && (
          <Tabla
            cols={[{ h: "Fecha", w: 2 }, { h: "Medio", w: 3 }, { h: "Referencia", w: 4 }, { h: "Registró", w: 3 }, { h: "Importe", w: 2.5, r: true }]}
            filas={f.pagos.map((p) => [fecha(p.fecha), p.medio, p.referencia ?? "", p.usuario.nombre, money(p.importe, m)])}
          />
        )}

        <View style={{ flexDirection: "row", gap: 24, marginTop: 36 }} wrap={false}>
          {["Tesorería", "Gerencia de administración y finanzas"].map((t) => (
            <View key={t} style={{ flex: 1, borderTop: "0.5pt solid #64748b", paddingTop: 3 }}><Text style={st.muted}>{t}: firma y aclaración</Text></View>
          ))}
        </View>
        <View style={st.foot} fixed>
          <Text>Generado el {fechaHora(new Date())} · {comprobante}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
  return { pdf: await renderToBuffer(doc), nombre: `legajo-${f.proveedor.cuit}-${f.tipo}${f.puntoVenta}-${f.numero}.pdf` };
}
