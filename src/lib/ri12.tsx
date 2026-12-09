// Registro RI-12 «Evaluación de proveedores» (sistema de calidad) en PDF: una ficha A4 por proveedor,
// con la imagen institucional de ECI (Manual de marca 2023: verde #008C32, naranja #FF7832, Montserrat).
// Cada ficha lleva los datos del proveedor, la evaluación inicial (12 criterios, puntaje "P"),
// la última evaluación de desempeño del año y el historial de observaciones del comité.
import { Document, Page, Text, View, Image, StyleSheet, Font, renderToBuffer } from "@react-pdf/renderer";
import type { Calificacion, Prisma } from "@prisma/client";
import { LOGO_ECI_PNG, LOGO_ECI_ASPECTO } from "./logoPdf";
import { MONTSERRAT_BOLD, MONTSERRAT_REGULAR, MONTSERRAT_SEMIBOLD } from "./fuentesPdf";
import { prisma } from "./db";
import { idsConHijas } from "./categorias";
import { CALIFICACION, CRITERIOS_DESEMPENO, CRITERIOS_INICIAL, etiquetaPeriodo, RANGOS_DESEMPENO, RANGOS_INICIAL } from "./evaluacion";
import { pdfSeguro } from "./exportar";
import { cuitFmt, fecha } from "./format";
import { CONDICION_IVA, ESTADO_PROVEEDOR } from "./labels";

Font.register({
  family: "Montserrat",
  fonts: [
    { src: MONTSERRAT_REGULAR, fontWeight: 400 },
    { src: MONTSERRAT_SEMIBOLD, fontWeight: 600 },
    { src: MONTSERRAT_BOLD, fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((palabra) => [palabra]);

export type ProveedorRI12 = {
  rubro: string;
  nombre: string; razonSocial: string; cuit: string; condicionIva: string; estado: string; critico: boolean;
  domicilio: string; localidad: string; cp: string; telefono: string; fax: string; mail: string; contacto: string;
  anioAlta: number | null;
  inicial: { periodo: string; criterios: Record<string, number>; total: number | null; requiereVisita: boolean | null; calificacion: Calificacion | null } | null;
  desempeno: { periodo: string; criterios: Record<string, number>; total: number | null; calificacion: Calificacion | null } | null;
  historial: { texto: string; anio: string }[];
};
export type EncabezadoRI12 = { anio: number; registro: string; version: string; fechaVersion: string; fechaInforme: Date; empresa: string };

/**
 * Proveedores ordenados por rubro y nombre. Sin filtro de estado quedan afuera los dados de baja.
 * Con filtro de categoría, el rubro es el filtrado que provee; sin filtro, su primer rubro.
 */
export async function datosRI12(f: { anio: number; categoriaId?: string; proveedorId?: string; critico?: boolean; estado?: string }): Promise<ProveedorRI12[]> {
  const idsCat = f.categoriaId ? new Set(await idsConHijas(f.categoriaId)) : null;
  const where: Prisma.ProveedorWhereInput = {
    ...(f.proveedorId ? { id: f.proveedorId } : f.estado ? { estado: f.estado as never } : { estado: { not: "BAJA" } }),
    ...(idsCat ? { categorias: { some: { id: { in: [...idsCat] } } } } : {}),
    ...(f.critico ? { esCritico: true } : {}),
  };
  const provs = await prisma.proveedor.findMany({
    where, orderBy: { razonSocial: "asc" },
    include: { categorias: { orderBy: { nombre: "asc" } }, contactos: true, evaluaciones: { where: { periodo: { lte: `${f.anio}-S2` } }, orderBy: { periodo: "asc" } } },
  });
  const filas = provs.map((p): ProveedorRI12 => {
    const ini = p.evaluaciones.filter((e) => e.tipo === "INICIAL").at(-1);
    const des = p.evaluaciones.filter((e) => e.tipo === "DESEMPENO").at(-1);
    const c = p.contactos[0];
    return {
      rubro: (idsCat ? p.categorias.find((x) => idsCat.has(x.id)) : p.categorias[0])?.nombre ?? "Sin rubro",
      nombre: p.nombreFantasia || p.razonSocial, razonSocial: p.razonSocial, cuit: cuitFmt(p.cuit), condicionIva: CONDICION_IVA[p.condicionIva] ?? "",
      estado: ESTADO_PROVEEDOR[p.estado] ?? p.estado, critico: p.esCritico,
      domicilio: p.domicilio ?? "", localidad: p.localidad ?? "", cp: p.codigoPostal ?? "", telefono: p.telefono ?? "", fax: p.fax ?? "",
      mail: p.emailOC || c?.email || "", contacto: c ? [c.nombre, c.cargo, c.telefono].filter(Boolean).join(" · ") : "",
      anioAlta: p.anioAlta,
      inicial: ini ? { periodo: ini.periodo, criterios: (ini.criterios as Record<string, number> | null) ?? {}, total: ini.total, requiereVisita: ini.requiereVisita, calificacion: ini.calificacion } : null,
      desempeno: des ? { periodo: des.periodo, criterios: (des.criterios as Record<string, number> | null) ?? {}, total: des.total, calificacion: des.calificacion } : null,
      historial: p.evaluaciones.filter((e) => e.observaciones?.trim()).map((e) => ({ texto: e.observaciones!.trim(), anio: e.periodo.slice(0, 4) })),
    };
  });
  return filas.sort((a, b) => a.rubro.localeCompare(b.rubro, "es") || a.nombre.localeCompare(b.nombre, "es"));
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

const VERDE = "#008c32";
const VERDE_OSC = "#005f22";
const VERDE_CLARO = "#ebf7ef";
const NARANJA = "#ff7832";
const GRIS = "#64748b";
const LINEA = "#cbd5e1";
const TINTA = "#1e293b";

const COLOR_CALIF: Record<Calificacion, { fondo: string; texto: string }> = {
  EXCELENTE: { fondo: VERDE, texto: "#ffffff" },
  APTO: { fondo: "#cdebd7", texto: VERDE_OSC },
  APTO_SEGUIMIENTO: { fondo: "#ffe4d3", texto: "#9a3c12" },
  NO_APTO: { fondo: "#fee2e2", texto: "#991b1b" },
};

/** Etiquetas tal como figuran en el registro. */
const ETIQUETAS_INICIAL: Record<string, string> = {
  antiguedad: "Antigüedad", sgc: "Posee S.G.C.", calidad: "Calidad del producto", disponibilidad: "Disponibilidad del producto",
  precio: "Precio", condicionesPago: "Condiciones de pago", actitud: "Actitud", rapidez: "Rapidez de respuesta",
  entrega: "Entrega a domicilio", experiencia: "Experiencia", instalaciones: "Instalaciones", referencias: "Referencias",
};

const st = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 26, paddingHorizontal: 34, fontSize: 8, fontFamily: "Montserrat", color: TINTA },
  marco: { flexGrow: 1, border: `1pt solid ${VERDE}`, borderRadius: 6, padding: 14 },
  row: { flexDirection: "row" },
  seccion: { flexDirection: "row", alignItems: "center", marginTop: 10, marginBottom: 5 },
  seccionNum: { width: 14, height: 14, borderRadius: 7, backgroundColor: NARANJA, color: "#ffffff", fontSize: 7.5, fontWeight: 700, textAlign: "center", paddingTop: 2.5, marginRight: 6 },
  seccionTit: { fontSize: 9.5, fontWeight: 700, color: VERDE_OSC, textTransform: "uppercase", letterSpacing: 0.4 },
  caja: { border: `0.75pt solid ${LINEA}`, borderRadius: 4 },
  th: { backgroundColor: VERDE, color: "#ffffff", fontWeight: 600, fontSize: 7.5, paddingVertical: 3.5, paddingHorizontal: 6 },
  td: { paddingVertical: 2.6, paddingHorizontal: 6, borderBottom: `0.5pt solid #e2e8f0` },
  etiqueta: { fontSize: 6.5, color: GRIS, textTransform: "uppercase", letterSpacing: 0.3 },
  valor: { fontSize: 8.5, fontWeight: 600, marginTop: 1 },
  nota: { fontSize: 6.5, color: GRIS },
});

const t = (s: string | number | null | undefined) => (s === null || s === undefined ? "" : pdfSeguro(String(s)));
const vacio = (s: string | number | null | undefined) => (s === null || s === undefined || s === "" ? "—" : t(s));

function Seccion({ n, titulo, extra }: { n: number; titulo: string; extra?: string }) {
  return (
    <View style={st.seccion} wrap={false}>
      <Text style={st.seccionNum}>{n}</Text>
      <Text style={st.seccionTit}>{t(titulo)}</Text>
      {extra && <Text style={[st.nota, { marginLeft: "auto" }]}>{t(extra)}</Text>}
    </View>
  );
}

function Sello({ c, grande }: { c: Calificacion | null | undefined; grande?: boolean }) {
  if (!c) return <Text style={st.nota}>Sin calificar</Text>;
  const k = COLOR_CALIF[c];
  return (
    <Text style={{ backgroundColor: k.fondo, color: k.texto, fontWeight: 700, fontSize: grande ? 9 : 7.5, paddingVertical: grande ? 3 : 2, paddingHorizontal: 8, borderRadius: 8, textTransform: "uppercase" }}>
      {t(CALIFICACION[c])}
    </Text>
  );
}

function Encabezado({ e }: { e: EncabezadoRI12 }) {
  return (
    <View style={[st.row, { alignItems: "center", paddingBottom: 8, borderBottom: `2pt solid ${NARANJA}` }]}>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <Image src={LOGO_ECI_PNG} style={{ width: 30 * LOGO_ECI_ASPECTO, height: 30 }} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontSize: 15, fontWeight: 700, color: VERDE }}>{t(`Evaluación de proveedores ${e.anio}`)}</Text>
        <Text style={st.nota}>{t(`${e.empresa} · Sistema de gestión de la calidad`)}</Text>
      </View>
      <View style={{ border: `1pt solid ${VERDE}`, borderRadius: 4, overflow: "hidden", width: 92 }}>
        <Text style={{ backgroundColor: VERDE, color: "#ffffff", fontWeight: 700, fontSize: 8, textAlign: "center", paddingVertical: 2.5 }}>{t(`REGISTRO ${e.registro}`)}</Text>
        <Text style={{ fontSize: 7, textAlign: "center", paddingTop: 2.5 }}>{t(`Versión ${e.version}`)}</Text>
        <Text style={{ fontSize: 7, textAlign: "center", paddingBottom: 2.5, color: GRIS }}>{t(e.fechaVersion)}</Text>
      </View>
    </View>
  );
}

function Identificacion({ p }: { p: ProveedorRI12 }) {
  return (
    <View style={[st.row, { marginTop: 12, backgroundColor: VERDE_CLARO, borderRadius: 5, borderLeft: `4pt solid ${VERDE}`, paddingVertical: 8, paddingHorizontal: 10, alignItems: "center" }]} wrap={false}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 7, fontWeight: 600, color: VERDE, textTransform: "uppercase", letterSpacing: 0.5 }}>{t(p.rubro)}</Text>
        <Text style={{ fontSize: 14, fontWeight: 700, marginTop: 1 }}>{t(p.nombre)}</Text>
        <Text style={{ fontSize: 7.5, color: GRIS, marginTop: 1 }}>{t([p.nombre !== p.razonSocial ? p.razonSocial : null, `CUIT ${p.cuit}`, p.condicionIva].filter(Boolean).join(" · "))}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={st.etiqueta}>Estado en el registro</Text>
        <Text style={[st.valor, { color: VERDE_OSC }]}>{t(p.estado)}{p.critico ? t(" · Crítico") : ""}</Text>
      </View>
    </View>
  );
}

function Datos({ p }: { p: ProveedorRI12 }) {
  const campos: [string, string | number | null, number][] = [
    ["Domicilio", p.domicilio, 2], ["Localidad", p.localidad, 1], ["C.P.", p.cp, 1],
    ["Teléfono", p.telefono, 1], ["Fax", p.fax, 1], ["Mail", p.mail, 2],
    ["Contacto", p.contacto, 3], ["Proveedor desde", p.anioAlta, 1],
  ];
  return (
    <View style={[st.caja, st.row, { flexWrap: "wrap", paddingHorizontal: 8, paddingTop: 6 }]} wrap={false}>
      {campos.map(([k, v, span]) => (
        <View key={k} style={{ width: `${span * 25}%`, paddingRight: 8, marginBottom: 6 }}>
          <Text style={st.etiqueta}>{t(k)}</Text>
          <Text style={st.valor}>{vacio(v)}</Text>
        </View>
      ))}
    </View>
  );
}

function maximo(clave: string, lista = CRITERIOS_INICIAL): string {
  const c = lista.find((x) => x.clave === clave);
  return c?.opciones ? String(Math.max(...c.opciones.map((o) => o.valor))) : "1 c/5 años";
}

function Resultado({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={[st.caja, { flex: 1, paddingVertical: 5, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]}>
      <Text style={st.etiqueta}>{t(etiqueta)}</Text>
      <Text style={{ fontSize: 11, fontWeight: 700, color: VERDE_OSC }}>{valor}</Text>
    </View>
  );
}

function Inicial({ p }: { p: ProveedorRI12 }) {
  const v = p.inicial?.criterios ?? {};
  const mitad = Math.ceil(CRITERIOS_INICIAL.length / 2);
  const columna = (desde: number, hasta: number) => (
    <View style={{ flex: 1 }}>
      <View style={st.row}>
        <Text style={[st.th, { flex: 1 }]}>Criterio</Text>
        <Text style={[st.th, { width: 50, textAlign: "center" }]}>Máx.</Text>
        <Text style={[st.th, { width: 44, textAlign: "center" }]}>Puntaje</Text>
      </View>
      {CRITERIOS_INICIAL.slice(desde, hasta).map((c, i) => (
        <View key={c.clave} style={[st.row, { backgroundColor: i % 2 ? "#f8fafc" : "#ffffff" }]}>
          <Text style={[st.td, { flex: 1 }]}>{t(`${desde + i + 1}. ${ETIQUETAS_INICIAL[c.clave] ?? c.nombre}`)}</Text>
          <Text style={[st.td, { width: 50, textAlign: "center", color: GRIS, fontSize: 7 }]}>{t(maximo(c.clave))}</Text>
          <Text style={[st.td, { width: 44, textAlign: "center", fontWeight: 700 }]}>{vacio(v[c.clave])}</Text>
        </View>
      ))}
    </View>
  );
  return (
    <View wrap={false}>
      <View style={[st.row, { gap: 10 }]}>
        {columna(0, mitad)}
        {columna(mitad, CRITERIOS_INICIAL.length)}
      </View>
      <View style={[st.row, { marginTop: 7, alignItems: "center", gap: 10 }]}>
        <Resultado etiqueta={'Puntuación "P"'} valor={vacio(p.inicial?.total)} />
        <Resultado etiqueta="Requiere visita" valor={p.inicial?.requiereVisita == null ? "—" : p.inicial.requiereVisita ? "SÍ" : "NO"} />
        <View style={[st.caja, { flex: 1.4, paddingVertical: 5, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]}>
          <Text style={st.etiqueta}>Calificación inicial</Text>
          <Sello c={p.inicial?.calificacion} grande />
        </View>
      </View>
      <Text style={[st.nota, { marginTop: 3 }]}>{t(RANGOS_INICIAL)}</Text>
    </View>
  );
}

function Desempeno({ p }: { p: ProveedorRI12 }) {
  const v = p.desempeno?.criterios ?? {};
  return (
    <View>
      <View style={st.row}>
        <Text style={[st.th, { flex: 1 }]}>Criterio</Text>
        <Text style={[st.th, { width: 40, textAlign: "center" }]}>Máx.</Text>
        <Text style={[st.th, { width: 44, textAlign: "center" }]}>Puntaje</Text>
      </View>
      {CRITERIOS_DESEMPENO.map((c, i) => (
        <View key={c.clave} style={[st.row, { backgroundColor: i % 2 ? "#f8fafc" : "#ffffff" }]}>
          <Text style={[st.td, { flex: 1 }]}>{t(c.nombre)}</Text>
          <Text style={[st.td, { width: 40, textAlign: "center", color: GRIS, fontSize: 7 }]}>{maximo(c.clave, CRITERIOS_DESEMPENO)}</Text>
          <Text style={[st.td, { width: 44, textAlign: "center", fontWeight: 700 }]}>{vacio(v[c.clave])}</Text>
        </View>
      ))}
      <View style={[st.row, { alignItems: "center", backgroundColor: VERDE_CLARO, paddingVertical: 4, paddingLeft: 6 }]}>
        <Text style={{ flex: 1, fontWeight: 700 }}>Calificación</Text>
        <Sello c={p.desempeno?.calificacion} />
        <Text style={{ width: 44, textAlign: "center", fontWeight: 700, fontSize: 10, color: VERDE_OSC }}>{vacio(p.desempeno?.total)}</Text>
      </View>
      <Text style={[st.nota, { marginTop: 3 }]}>{t(RANGOS_DESEMPENO)}</Text>
    </View>
  );
}

function Historial({ p }: { p: ProveedorRI12 }) {
  const lista = p.historial.slice(-8);
  return (
    <View style={[st.caja, { flexGrow: 1, padding: 7, minHeight: 96 }]}>
      {!lista.length ? <Text style={st.nota}>Sin observaciones registradas.</Text> : lista.map((h, j) => (
        <View key={j} style={[st.row, { marginBottom: 4 }]} wrap={false}>
          <Text style={{ width: 30, fontWeight: 700, color: NARANJA }}>{h.anio}</Text>
          <Text style={{ flex: 1 }}>{t(h.texto.length > 260 ? `${h.texto.slice(0, 260)}…` : h.texto)}</Text>
        </View>
      ))}
    </View>
  );
}

function Pie({ e, pag, total }: { e: EncabezadoRI12; pag: number; total: number }) {
  const dos = (n: number) => String(n).padStart(2, "0");
  const celda = (etiqueta: string, valor: string, flex: number, ultima = false) => (
    <View style={{ flex, paddingVertical: 5, paddingHorizontal: 8, minHeight: 38, ...(ultima ? {} : { borderRight: `0.75pt solid ${LINEA}` }) }}>
      <Text style={st.etiqueta}>{t(etiqueta)}</Text>
      <Text style={[st.valor, { marginTop: 3 }]}>{t(valor)}</Text>
    </View>
  );
  return (
    <View style={[st.row, st.caja, { marginTop: 12 }]} wrap={false}>
      {celda("Elaboración informe", "", 1.6)}
      {celda("Fecha", fecha(e.fechaInforme), 1)}
      {celda("Firma", "", 1.6)}
      {celda("Pág.", `${dos(pag)}/${dos(total)}`, 0.7, true)}
    </View>
  );
}

export async function pdfRI12(provs: ProveedorRI12[], e: EncabezadoRI12): Promise<Buffer> {
  const doc = (
    <Document title={t(`RI-12 Evaluación de proveedores ${e.anio}`)} author={t(e.empresa)}>
      {provs.map((p, k) => (
        <Page key={k} size="A4" style={st.page}>
          <View style={st.marco}>
            <Encabezado e={e} />
            <Identificacion p={p} />
            <Seccion n={1} titulo="Datos del proveedor" />
            <Datos p={p} />
            <Seccion n={2} titulo="Evaluación inicial" extra={p.inicial ? `Alta: ${etiquetaPeriodo(p.inicial.periodo)}` : "Sin evaluación inicial registrada"} />
            <Inicial p={p} />
            <View style={[st.row, { gap: 12, flexGrow: 1 }]}>
              <View style={{ flex: 1 }}>
                <Seccion n={3} titulo="Desempeño" extra={p.desempeno ? etiquetaPeriodo(p.desempeno.periodo) : "Sin evaluar"} />
                <Desempeno p={p} />
              </View>
              <View style={{ flex: 1.15 }}>
                <Seccion n={4} titulo="Historial / Observaciones" />
                <Historial p={p} />
              </View>
            </View>
            <Pie e={e} pag={k + 1} total={provs.length} />
          </View>
        </Page>
      ))}
    </Document>
  );
  return renderToBuffer(doc);
}
