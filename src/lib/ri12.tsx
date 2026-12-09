// Registro RI-12 «Evaluación de proveedores» (sistema de calidad) en PDF, con el mismo formato que la
// planilla: tres proveedores por hoja, agrupados por rubro. Cada hoja A4 lleva dos páginas del registro:
// la de datos y puntuación inicial, y la de evaluación de desempeño con el historial de observaciones.
import { Document, Page, Text, View, Image, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { Prisma } from "@prisma/client";
import { LOGO_ECI_PNG, LOGO_ECI_ASPECTO } from "./logoPdf";
import { prisma } from "./db";
import { idsConHijas } from "./categorias";
import { CALIFICACION, CRITERIOS_DESEMPENO, CRITERIOS_INICIAL } from "./evaluacion";
import { pdfSeguro } from "./exportar";
import { fecha } from "./format";

export type ProveedorRI12 = {
  nombre: string;
  domicilio: string; localidad: string; cp: string; telefono: string; fax: string; mail: string; contacto: string;
  inicial: { criterios: Record<string, number>; total: number | null; requiereVisita: boolean | null; calificacion: string } | null;
  anioAlta: number | null;
  desempeno: { criterios: Record<string, number>; total: number | null } | null;
  historial: { texto: string; anio: string }[];
};
export type GrupoRI12 = { rubro: string; proveedores: ProveedorRI12[] };
export type EncabezadoRI12 = { anio: number; registro: string; version: string; fechaVersion: string; fechaInforme: Date; empresa: string };

/** Etiquetas tal como figuran en el registro (mismo orden que CRITERIOS_INICIAL). */
const ETIQUETAS_INICIAL: Record<string, string> = {
  antiguedad: "1- Antigüedad", sgc: "2- Posee S.G.C.?", calidad: "3- Calidad del Producto", disponibilidad: "4- Disponib Prod",
  precio: "5- Precio", condicionesPago: "6- Condiciones de Pago", actitud: "7- Actitud", rapidez: "8- Rapidez de respuesta",
  entrega: "9- Entrega a domicilio", experiencia: "10- Experiencia", instalaciones: "11- Instalaciones", referencias: "12- Referencias",
};
const ETIQUETAS_DESEMPENO: Record<string, string> = { calidad: "Calidad", precio: "Precio", condicionesPago: "Condiciones de Pago", actitud: "Actitud" };

const POR_HOJA = 3;

/**
 * Proveedores agrupados por rubro, de a tres. Sin filtro de estado quedan afuera los dados de baja.
 * Con filtro de categoría, cada proveedor va en el rubro filtrado que provee; sin filtro, en su primer rubro.
 */
export async function datosRI12(f: { anio: number; categoriaId?: string; proveedorId?: string; critico?: boolean; estado?: string }): Promise<GrupoRI12[]> {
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
  const grupos = new Map<string, ProveedorRI12[]>();
  for (const p of provs) {
    const rubro = (idsCat ? p.categorias.find((c) => idsCat.has(c.id)) : p.categorias[0])?.nombre ?? "Sin rubro";
    const ini = p.evaluaciones.filter((e) => e.tipo === "INICIAL").at(-1);
    const des = p.evaluaciones.filter((e) => e.tipo === "DESEMPENO").at(-1);
    const c = p.contactos[0];
    const fila: ProveedorRI12 = {
      nombre: p.nombreFantasia || p.razonSocial,
      domicilio: p.domicilio ?? "", localidad: p.localidad ?? "", cp: p.codigoPostal ?? "", telefono: p.telefono ?? "", fax: p.fax ?? "",
      mail: p.emailOC || c?.email || "", contacto: c ? [c.nombre, c.telefono].filter(Boolean).join(" · ") : "",
      inicial: ini ? { criterios: (ini.criterios as Record<string, number> | null) ?? {}, total: ini.total, requiereVisita: ini.requiereVisita, calificacion: ini.calificacion ? CALIFICACION[ini.calificacion].toUpperCase() : "" } : null,
      anioAlta: p.anioAlta,
      desempeno: des ? { criterios: (des.criterios as Record<string, number> | null) ?? {}, total: des.total } : null,
      historial: p.evaluaciones.filter((e) => e.observaciones?.trim()).map((e) => ({ texto: e.observaciones!.trim(), anio: e.periodo.slice(0, 4) })),
    };
    grupos.set(rubro, [...(grupos.get(rubro) ?? []), fila]);
  }
  const res: GrupoRI12[] = [];
  for (const rubro of [...grupos.keys()].sort((a, b) => a.localeCompare(b, "es"))) {
    const lista = grupos.get(rubro)!;
    for (let i = 0; i < lista.length; i += POR_HOJA) res.push({ rubro, proveedores: lista.slice(i, i + POR_HOJA) });
  }
  return res;
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

const NEGRO = "#000000";
const AZUL = "#9bc2e6";
const FILA = 10.5;
const W_ROT = 62; // rótulo de sección (DATOS, PUNTUACIÓN...)
const W_CAMPO = 84;

const st = StyleSheet.create({
  page: { paddingVertical: 30, paddingHorizontal: 48, fontSize: 7, fontFamily: "Helvetica", color: NEGRO },
  row: { flexDirection: "row" },
  rot: { width: W_ROT, height: FILA, paddingTop: 1.5, fontSize: 6.5 },
  campo: { width: W_CAMPO, height: FILA, overflow: "hidden", borderLeft: `0.5pt solid ${NEGRO}`, borderBottom: `0.5pt solid ${NEGRO}`, paddingHorizontal: 2, paddingTop: 1.5 },
  prov: { flex: 1, height: FILA, overflow: "hidden", borderLeft: `0.5pt solid ${NEGRO}`, borderBottom: `0.5pt solid ${NEGRO}`, paddingHorizontal: 2, paddingTop: 1.5 },
  ultima: { borderRight: `0.5pt solid ${NEGRO}` },
  bold: { fontFamily: "Helvetica-Bold" },
});

const t = (s: string | number | null | undefined) => (s === null || s === undefined ? "" : pdfSeguro(String(s)));
/** Las celdas son de un renglón, como en la planilla: el texto que no entra se recorta. */
const corto = (s: string | number | null | undefined, max: number) => {
  const x = t(s);
  return x.length > max ? `${x.slice(0, max - 1)}…` : x;
};

function Celda({ v, ultima, der, centro, fondo, top }: { v: string | number | null | undefined; ultima?: boolean; der?: boolean; centro?: boolean; fondo?: string; top?: boolean }) {
  return (
    <View style={[st.prov, ultima ? st.ultima : {}, fondo ? { backgroundColor: fondo } : {}, top ? { borderTop: `0.5pt solid ${NEGRO}` } : {}]}>
      <Text style={{ textAlign: der ? "right" : centro ? "center" : "left" }}>{corto(v, 30)}</Text>
    </View>
  );
}

/** Una fila: rótulo de sección (sólo en la primera), nombre del campo y un valor por proveedor. */
function Fila({ rot, campo, valores, der, centro, fondo, top }: { rot?: string; campo: string; valores: (string | number | null | undefined)[]; der?: boolean; centro?: boolean; fondo?: string; top?: boolean }) {
  return (
    <View style={st.row}>
      <Text style={st.rot}>{rot ?? ""}</Text>
      <View style={[st.campo, top ? { borderTop: `0.5pt solid ${NEGRO}` } : {}]}><Text>{corto(campo, 24)}</Text></View>
      {valores.map((v, i) => <Celda key={i} v={v} der={der} centro={centro} fondo={v === "" ? undefined : fondo} top={top} ultima={i === valores.length - 1} />)}
    </View>
  );
}

function Encabezado({ e }: { e: EncabezadoRI12 }) {
  const b = `1.2pt solid ${NEGRO}`;
  const caja = { borderTop: b, borderBottom: b, borderLeft: b, height: 30, justifyContent: "center" as const };
  return (
    <View style={[st.row, { marginBottom: 9 }]}>
      <View style={[caja, { width: W_ROT, alignItems: "center" }]}>
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        <Image src={LOGO_ECI_PNG} style={{ width: 16 * LOGO_ECI_ASPECTO, height: 16 }} />
      </View>
      <View style={[caja, { flex: 1, alignItems: "center" }]}>
        <Text style={{ fontSize: 13 }}>{t(`EVALUACIÓN DE PROVEEDORES ${e.anio}`)}</Text>
      </View>
      <View style={[caja, { width: (595 - 96 - W_ROT - W_CAMPO) / 3, alignItems: "center", fontSize: 6.5, borderRight: b }]}>
        <Text>{t(`REGISTRO ${e.registro}`)}</Text>
        <Text>{t(`Versión ${e.version}`)}</Text>
        <Text>{t(e.fechaVersion)}</Text>
      </View>
    </View>
  );
}

function Pie({ e, pag, total }: { e: EncabezadoRI12; pag: number; total: number }) {
  const b = `0.5pt solid ${NEGRO}`;
  const caja = { borderTop: b, borderBottom: b, borderLeft: b, height: 27, paddingTop: 2 };
  const dos = (n: number) => String(n).padStart(2, "0");
  return (
    <View style={[st.row, { marginTop: 9 }]}>
      <View style={[caja, { width: W_ROT + W_CAMPO, paddingLeft: 2 }]}><Text>{t("ELABORACIÓN INFORME")}</Text></View>
      <View style={[caja, { flex: 1, alignItems: "center" }]}><Text>FECHA:</Text><Text>{fecha(e.fechaInforme)}</Text></View>
      <View style={[caja, { flex: 1, alignItems: "center" }]}><Text>FIRMA</Text></View>
      <View style={[caja, { flex: 1, alignItems: "center", borderRight: b }]}><Text>{t("Pág")}</Text><Text>{`${dos(pag)}/${dos(total)}`}</Text></View>
    </View>
  );
}

/** Rubro (abarca las tres columnas) y nombre de cada proveedor. */
function Cabecera({ g, ps }: { g: GrupoRI12; ps: (ProveedorRI12 | null)[] }) {
  return (
    <>
      <View style={st.row}>
        <View style={{ width: W_ROT + W_CAMPO }} />
        <View style={[st.prov, st.ultima, { borderTop: `0.5pt solid ${NEGRO}`, alignItems: "center" }]}><Text>{corto(g.rubro, 95)}</Text></View>
      </View>
      <View style={st.row}>
        <View style={{ width: W_ROT + W_CAMPO }} />
        {ps.map((p, i) => <Celda key={i} v={p?.nombre} centro ultima={i === ps.length - 1} />)}
      </View>
    </>
  );
}

const sep = <View style={{ height: 9 }} />;

function PaginaDatos({ g, ps }: { g: GrupoRI12; ps: (ProveedorRI12 | null)[] }) {
  const v = (fn: (p: ProveedorRI12) => string | number | null | undefined) => ps.map((p) => (p ? fn(p) : ""));
  const datos: [string, (p: ProveedorRI12) => string, boolean?][] = [
    ["Domicilio", (p) => p.domicilio], ["Localidad", (p) => p.localidad], ["C.P.", (p) => p.cp, true], ["Teléfono", (p) => p.telefono, true],
    ["Fax", (p) => p.fax, true], ["Mail", (p) => p.mail], ["Contacto", (p) => p.contacto],
  ];
  return (
    <>
      <Cabecera g={g} ps={ps} />
      {datos.map(([campo, fn, der], i) => <Fila key={campo} rot={i === 0 ? "DATOS" : undefined} campo={campo} valores={v(fn)} der={der} />)}
      {sep}
      {CRITERIOS_INICIAL.map((c, i) => (
        <Fila key={c.clave} rot={i === 0 ? "PUNTUACIÓN" : undefined} campo={ETIQUETAS_INICIAL[c.clave] ?? c.nombre} valores={v((p) => p.inicial?.criterios[c.clave])} der top={i === 0} />
      ))}
      {sep}
      <Fila campo={'Puntuación "P"'} valores={v((p) => p.inicial?.total)} der top />
      <Fila campo="Requiere Visita" valores={v((p) => (p.inicial?.requiereVisita == null ? "" : p.inicial.requiereVisita ? "SI" : "NO"))} />
      <Fila campo="Calificación Inicial" valores={v((p) => p.inicial?.calificacion)} centro fondo={AZUL} />
      <Fila campo="Fecha de alta" valores={v((p) => p.anioAlta)} der />
    </>
  );
}

function PaginaDesempeno({ g, ps }: { g: GrupoRI12; ps: (ProveedorRI12 | null)[] }) {
  const v = (fn: (p: ProveedorRI12) => string | number | null | undefined) => ps.map((p) => (p ? fn(p) : ""));
  return (
    <>
      <Cabecera g={g} ps={ps} />
      {CRITERIOS_DESEMPENO.map((c, i) => <Fila key={c.clave} rot={i === 0 ? "EVALUAC DESEMP" : undefined} campo={ETIQUETAS_DESEMPENO[c.clave] ?? c.nombre} valores={v((p) => p.desempeno?.criterios[c.clave])} der />)}
      <Fila campo="Calificación" valores={v((p) => p.desempeno?.total)} der />
      {sep}
      <View style={st.row}>
        <Text style={{ width: W_ROT + W_CAMPO }}>{"HISTORIAL /\nOBSERVACIONES"}</Text>
        {ps.map((p, i) => (
          <View key={i} style={{ flex: 1, height: 165, overflow: "hidden", borderTop: `0.5pt solid ${NEGRO}`, borderBottom: `0.5pt solid ${NEGRO}`, borderLeft: `0.5pt solid ${NEGRO}`, ...(i === ps.length - 1 ? { borderRight: `0.5pt solid ${NEGRO}` } : {}), padding: 2 }}>
            {(p?.historial ?? []).slice(-6).map((h, j) => (
              <View key={j} style={{ marginBottom: 2 }}>
                <Text>{t(`${j + 1}- ${h.texto.length > 180 ? `${h.texto.slice(0, 180)}…` : h.texto}`)}</Text>
                <Text style={{ textAlign: "right" }}>{h.anio}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}

export async function pdfRI12(grupos: GrupoRI12[], e: EncabezadoRI12): Promise<Buffer> {
  const total = grupos.length * 2;
  const doc = (
    <Document title={t(`RI-12 Evaluación de proveedores ${e.anio}`)} author={t(e.empresa)}>
      {grupos.map((g, k) => {
        const ps: (ProveedorRI12 | null)[] = [...g.proveedores, ...Array(POR_HOJA - g.proveedores.length).fill(null)];
        return (
          <Page key={k} size="A4" style={st.page}>
            <Encabezado e={e} />
            <PaginaDatos g={g} ps={ps} />
            <Pie e={e} pag={2 * k + 1} total={total} />
            <View style={{ height: 22 }} />
            <Encabezado e={e} />
            <PaginaDesempeno g={g} ps={ps} />
            <Pie e={e} pag={2 * k + 2} total={total} />
          </Page>
        );
      })}
    </Document>
  );
  return renderToBuffer(doc);
}
