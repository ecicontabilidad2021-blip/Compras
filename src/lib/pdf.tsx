// PDF de la orden de compra con @react-pdf/renderer.
import { Document, Page, Text, View, Image, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_ECI_PNG, LOGO_ECI_ASPECTO } from "./logoPdf";
import { prisma } from "./db";
import { getParametro } from "./parametros";
import { cuitFmt, fecha, money, qty } from "./format";
import { CONDICION_IVA } from "./labels";

const st = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: "Helvetica", color: "#0f172a" },
  row: { flexDirection: "row" },
  h1: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  bold: { fontFamily: "Helvetica-Bold" },
  muted: { color: "#475569" },
  box: { border: "1pt solid #cbd5e1", borderRadius: 4, padding: 8, flex: 1 },
  th: { backgroundColor: "#008c32", color: "white", fontFamily: "Helvetica-Bold", padding: 4 },
  td: { padding: 4, borderBottom: "0.5pt solid #e2e8f0" },
});

const col = { desc: { flex: 5 }, cant: { flex: 1.3, textAlign: "right" as const }, pu: { flex: 1.8, textAlign: "right" as const }, iva: { flex: 0.8, textAlign: "right" as const }, sub: { flex: 2, textAlign: "right" as const } };

export async function generarPdfOC(ordenId: string): Promise<Buffer> {
  const oc = await prisma.ordenCompra.findUniqueOrThrow({
    where: { id: ordenId },
    include: { proveedor: true, sedeEntrega: true, items: true, solicitud: { include: { centroCosto: true, solicitante: true } } },
  });
  const [empresa, cuit, domicilio] = await Promise.all([getParametro("EMPRESA_NOMBRE"), getParametro("EMPRESA_CUIT"), getParametro("EMPRESA_DOMICILIO")]);
  const m = oc.moneda;

  const doc = (
    <Document title={oc.numero} author={empresa}>
      <Page size="A4" style={st.page}>
        <View style={[st.row, { justifyContent: "space-between", marginBottom: 12, paddingBottom: 8, borderBottom: "2pt solid #ff7832" }]}>
          <View>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={LOGO_ECI_PNG} style={{ width: 34 * LOGO_ECI_ASPECTO, height: 34, marginBottom: 4 }} />
            <Text style={st.h1}>{empresa}</Text>
            <Text style={st.muted}>CUIT {cuit}</Text>
            <Text style={st.muted}>{domicilio}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={st.h1}>ORDEN DE COMPRA</Text>
            <Text style={[st.bold, { fontSize: 12 }]}>{oc.numero}</Text>
            <Text>Fecha: {fecha(oc.emitidaEl)}</Text>
            {oc.estado === "ANULADA" && <Text style={{ color: "#dc2626", fontFamily: "Helvetica-Bold" }}>ANULADA</Text>}
          </View>
        </View>

        <View style={[st.row, { gap: 8, marginBottom: 12 }]}>
          <View style={st.box}>
            <Text style={st.bold}>Proveedor</Text>
            <Text>{oc.proveedor.razonSocial}</Text>
            <Text>CUIT {cuitFmt(oc.proveedor.cuit)} · {CONDICION_IVA[oc.proveedor.condicionIva]}</Text>
            {oc.proveedor.domicilio && <Text>{oc.proveedor.domicilio}{oc.proveedor.localidad ? `, ${oc.proveedor.localidad}` : ""}</Text>}
            {oc.proveedor.emailOC && <Text>{oc.proveedor.emailOC}</Text>}
          </View>
          <View style={st.box}>
            <Text style={st.bold}>Entrega</Text>
            <Text>{oc.sedeEntrega.nombre}</Text>
            {oc.sedeEntrega.direccion && <Text>{oc.sedeEntrega.direccion}</Text>}
            <Text>Plazo: {oc.plazoEntregaDias != null ? `${oc.plazoEntregaDias} días` : "a convenir"}</Text>
            <Text>Condición de pago: {oc.condicionPago ?? "a convenir"}</Text>
            <Text>Solicitud: {oc.solicitud.numero} · CC {oc.solicitud.centroCosto.codigo}</Text>
          </View>
        </View>

        <View style={st.row}>
          <Text style={[st.th, col.desc]}>Descripción</Text>
          <Text style={[st.th, col.cant]}>Cantidad</Text>
          <Text style={[st.th, col.pu]}>P. unit. s/IVA</Text>
          <Text style={[st.th, col.iva]}>IVA %</Text>
          <Text style={[st.th, col.sub]}>Subtotal s/IVA</Text>
        </View>
        {oc.items.map((i) => (
          <View key={i.id} style={st.row} wrap={false}>
            <Text style={[st.td, col.desc]}>{i.descripcion}{i.detalle ? `\n${i.detalle}` : ""}</Text>
            <Text style={[st.td, col.cant]}>{qty(i.cantidad)} {i.unidadMedida}</Text>
            <Text style={[st.td, col.pu]}>{money(i.precioUnitario, m)}</Text>
            <Text style={[st.td, col.iva]}>{qty(i.alicuotaIva)}</Text>
            <Text style={[st.td, col.sub]}>{money(Number(i.cantidad) * Number(i.precioUnitario), m)}</Text>
          </View>
        ))}

        <View style={{ alignItems: "flex-end", marginTop: 8 }}>
          <Text>Subtotal: {money(oc.subtotal, m)}</Text>
          <Text>IVA: {money(oc.iva, m)}</Text>
          <Text style={[st.bold, { fontSize: 11 }]}>Total: {money(oc.total, m)}</Text>
          {m === "USD" && oc.tipoCambio && <Text style={st.muted}>Tipo de cambio de referencia: {money(oc.tipoCambio)}</Text>}
        </View>

        {oc.observaciones && (
          <View style={{ marginTop: 12 }}>
            <Text style={st.bold}>Observaciones</Text>
            <Text>{oc.observaciones}</Text>
          </View>
        )}
        <View style={{ marginTop: 16 }}>
          <Text style={st.muted}>Indicar el número de esta orden en el remito y en la factura. Para medicamentos e insumos médicos, informar lote y vencimiento en el remito.</Text>
        </View>
        <Text style={{ position: "absolute", bottom: 20, left: 32, right: 32, textAlign: "center", color: "#94a3b8", fontSize: 7 }} render={({ pageNumber, totalPages }) => `${oc.numero} · página ${pageNumber} de ${totalPages}`} fixed />
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
