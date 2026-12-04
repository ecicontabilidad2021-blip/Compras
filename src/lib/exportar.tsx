// Exportación de reportes a Excel (exceljs) y PDF (@react-pdf/renderer).
import ExcelJS from "exceljs";
import { Document, Page, Text, View, Image, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_ECI_PNG, LOGO_ECI_ASPECTO } from "./logoPdf";
import type { Reporte, Columna } from "./analitica";
import { fecha, money, qty, fechaHora, isoDate } from "./format";

const FMT_MONEY = '"$" #,##0.00';

export async function reporteExcel(r: Reporte, subtitulo: string, empresa: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = empresa;
  const ws = wb.addWorksheet(r.titulo.slice(0, 31), { views: [{ state: "frozen", ySplit: 4 }] });
  ws.getCell("A1").value = `${empresa} · ${r.titulo}`;
  ws.getCell("A1").font = { bold: true, size: 14 };
  ws.getCell("A2").value = subtitulo;
  ws.getCell("A2").font = { color: { argb: "FF475569" } };
  const head = ws.getRow(4);
  r.columnas.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0369A1" } };
    const col = ws.getColumn(i + 1);
    col.width = c.ancho ?? (c.tipo === "money" ? 16 : c.tipo === "fecha" ? 12 : 12);
    if (c.tipo === "money") col.numFmt = FMT_MONEY;
    if (c.tipo === "qty") col.numFmt = "#,##0.##";
    if (c.tipo === "fecha") col.numFmt = "dd/mm/yyyy";
  });
  // Las fechas van como fecha calendario de Buenos Aires (Excel no maneja husos horarios).
  const celda = (c: Columna, v: unknown) => (c.tipo === "fecha" && v instanceof Date ? new Date(`${isoDate(v)}T00:00:00Z`) : v ?? null);
  for (const f of r.filas) ws.addRow(r.columnas.map((c) => celda(c, f[c.key])));
  if (r.totales?.length && r.filas.length) {
    const fila = ws.addRow(r.columnas.map((c, i) => (i === 0 ? "Total" : null)));
    fila.font = { bold: true };
    r.columnas.forEach((c, i) => {
      if (!r.totales!.includes(c.key)) return;
      const letra = ws.getColumn(i + 1).letter;
      fila.getCell(i + 1).value = { formula: `SUM(${letra}5:${letra}${4 + r.filas.length})` };
    });
  }
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: r.columnas.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const st = StyleSheet.create({
  page: { padding: 24, fontSize: 7.5, fontFamily: "Helvetica", color: "#0f172a" },
  h1: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  muted: { color: "#475569", marginBottom: 8 },
  row: { flexDirection: "row", borderBottom: "0.5pt solid #e2e8f0" },
  th: { flexDirection: "row", backgroundColor: "#008c32", color: "white", fontFamily: "Helvetica-Bold" },
  cell: { padding: 3 },
  foot: { position: "absolute", bottom: 12, left: 24, right: 24, flexDirection: "row", justifyContent: "space-between", color: "#64748b" },
});

// Las fuentes estándar del PDF (Helvetica) sólo tienen los caracteres de Windows-1252: los demás
// salen ilegibles o rompen el renglón. Se reemplazan los conocidos y se descartan el resto (emojis, etc.).
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REEMPLAZOS: Record<string, string> = { "≤": "<=", "≥": ">=", "≠": "<>", "→": "->", "←": "<-", "\u00a0": " ", "\u2009": " ", "\u202f": " ", "\u2011": "-", "\u2212": "-" };
export const pdfSeguro = (s: string) =>
  Array.from(s.replace(/\r\n?/g, "\n").replace(/\t/g, " "))
    .map((ch) => REEMPLAZOS[ch] ?? (ch === "\n" || (ch >= " " && ch.charCodeAt(0) <= 0xff) || WIN_ANSI_EXTRA.has(ch) ? ch : ""))
    .join("");
// Un renglón que no entra en una hoja no puede ir "sin cortar": se recorta el texto de la celda.
const MAX_CELDA = 400;

const texto = (c: Columna, v: unknown) => {
  if (v === null || v === undefined || v === "") return "";
  if (c.tipo === "money") return pdfSeguro(money(Number(v)));
  if (c.tipo === "qty") return pdfSeguro(qty(Number(v)));
  if (c.tipo === "fecha") return fecha(v as Date);
  const t = pdfSeguro(String(v));
  return t.length > MAX_CELDA ? `${t.slice(0, MAX_CELDA)}…` : t;
};

export async function reportePdf(r: Reporte, subtitulo: string, empresa: string): Promise<Buffer> {
  const pesos = r.columnas.map((c) => c.ancho ?? (c.tipo === "money" ? 16 : 12));
  const total = pesos.reduce((a, b) => a + b, 0);
  const w = (i: number) => `${(pesos[i] / total) * 100}%`;
  const der = (c: Columna) => (c.tipo === "money" || c.tipo === "qty" ? ("right" as const) : ("left" as const));
  const totales = r.totales?.length ? Object.fromEntries(r.totales.map((k) => [k, r.filas.reduce((a, f) => a + (Number(f[k]) || 0), 0)])) : null;
  const doc = (
    <Document title={pdfSeguro(r.titulo)} author={pdfSeguro(empresa)}>
      <Page size="A4" orientation="landscape" style={st.page}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4, paddingBottom: 4, borderBottom: "1.5pt solid #ff7832" }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={LOGO_ECI_PNG} style={{ width: 24 * LOGO_ECI_ASPECTO, height: 24 }} />
          <Text style={st.h1}>{pdfSeguro(`${empresa} · ${r.titulo}`)}</Text>
        </View>
        <Text style={st.muted}>{pdfSeguro(`${subtitulo} · ${r.filas.length} registros`)}</Text>
        <View style={st.th} fixed>
          {r.columnas.map((c, i) => <Text key={c.key} style={[st.cell, { width: w(i), textAlign: der(c) }]}>{pdfSeguro(c.header)}</Text>)}
        </View>
        {r.filas.map((f, j) => (
          <View key={j} style={st.row} wrap={false}>
            {r.columnas.map((c, i) => <Text key={c.key} style={[st.cell, { width: w(i), textAlign: der(c) }]}>{texto(c, f[c.key])}</Text>)}
          </View>
        ))}
        {totales && (
          <View style={[st.row, { fontFamily: "Helvetica-Bold" }]} wrap={false}>
            {r.columnas.map((c, i) => <Text key={c.key} style={[st.cell, { width: w(i), textAlign: der(c) }]}>{i === 0 ? "Total" : c.key in totales ? texto(c, totales[c.key]) : ""}</Text>)}
          </View>
        )}
        <View style={st.foot} fixed>
          <Text>Generado el {fechaHora(new Date())}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
