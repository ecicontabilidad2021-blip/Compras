// Carga de datos reales desde una planilla Excel: plantilla, validación e importación.
// Todo corre en una transacción: si hay un solo error, o si es "revisar sin guardar", no queda nada grabado.
import { esAliasCategoria, nombreCategoriaVigente } from "./categoriasEstandar";
import ExcelJS from "exceljs";
import bcrypt from "bcryptjs";
import type { CondicionIva, Controlado, EstadoProveedor, EstadoUnidad, Prisma, Rol, TipoSede, TipoUnidad } from "@prisma/client";
import { prisma } from "./db";
import { auditar } from "./auditoria";
import { mover } from "./stock";
import { CONDICION_IVA, CONTROLADO, ESTADO_PROVEEDOR, ESTADO_UNIDAD, GERENCIA_AREA, ROL, TIPO_SEDE } from "./labels";
import { ROLES_GLOBALES } from "./permisos";
import { isoDate } from "./format";
import { CRITERIOS_DESEMPENO, CRITERIOS_INICIAL, calificacionDesempeno, calificacionInicial, periodoValido, sumar } from "./evaluacion";
import { ordenarAreas } from "./areas";

type Tx = Prisma.TransactionClient;

// ---------------------------------------------------------------------------
// Definición de las hojas
// ---------------------------------------------------------------------------

const TIPO_UNIDAD_CORTO: Record<TipoUnidad, string> = { UTIM: "UTIM", UCM: "UCM", UMA: "UMA", CMD: "CMD" };
const ROL_PLANILLA: Record<string, string> = Object.fromEntries(Object.entries(ROL).filter(([k]) => k !== "RESPONSABLE_CC"));
const SI_NO = ["Sí", "No"];

type Col = { key: string; header: string; ayuda: string; req?: boolean; ancho?: number; lista?: string[]; ref?: string };
type Hoja = { nombre: string; para: string; cols: Col[] };

const ref = (hoja: string, col = "A") => `'${hoja}'!$${col}$3:$${col}$2000`;

export const HOJAS: Hoja[] = [
  {
    nombre: "Sedes",
    para: "Casa Central y cada base. Se reconoce por el nombre.",
    cols: [
      { key: "nombre", header: "Nombre", req: true, ancho: 28, ayuda: "Ej.: Base Godoy Cruz" },
      { key: "tipo", header: "Tipo", req: true, ancho: 16, lista: Object.values(TIPO_SEDE), ayuda: "Casa central o Base" },
      { key: "direccion", header: "Dirección", ancho: 40, ayuda: "Ej.: Perito Moreno 450, Godoy Cruz" },
      { key: "activa", header: "Activa", ancho: 10, lista: SI_NO, ayuda: "Sí o No. Vacío = Sí" },
    ],
  },
  {
    nombre: "Unidades",
    para: "Unidades móviles. Se reconocen por el código.",
    cols: [
      { key: "codigo", header: "Código", req: true, ancho: 14, ayuda: "Ej.: UTIM 03" },
      { key: "patente", header: "Patente", req: true, ancho: 12, ayuda: "Ej.: AF012PQ" },
      { key: "tipo", header: "Tipo", req: true, ancho: 10, lista: Object.values(TIPO_UNIDAD_CORTO), ayuda: "UTIM, UCM, UMA o CMD" },
      { key: "sede", header: "Sede", req: true, ancho: 26, ref: ref("Sedes"), ayuda: "Nombre de la hoja Sedes. Ej.: Base Godoy Cruz" },
      { key: "estado", header: "Estado", ancho: 18, lista: Object.values(ESTADO_UNIDAD), ayuda: "Vacío = Operativa" },
      { key: "marca", header: "Marca", ancho: 16, ayuda: "Opcional. Ej.: Mercedes Benz" },
      { key: "modelo", header: "Modelo", ancho: 24, ayuda: "Opcional. Ej.: Sprinter 415" },
      { key: "anio", header: "Año", ancho: 8, ayuda: "Opcional. Ej.: 2020" },
    ],
  },
  {
    nombre: "Usuarios",
    para: "Las personas que entran a la app. Se reconocen por el email. Los roles van en la hoja Roles.",
    cols: [
      { key: "nombre", header: "Nombre y apellido", req: true, ancho: 26, ayuda: "Ej.: Lucas Moyano" },
      { key: "email", header: "Email", req: true, ancho: 30, ayuda: "Con el que entra a la app y recibe avisos. Ej.: lmoyano@eci.com.ar" },
      { key: "cargo", header: "Cargo", ancho: 26, ayuda: "Ej.: Jefe de base Godoy Cruz" },
      { key: "contrasena", header: "Contraseña inicial", ancho: 20, ayuda: "Obligatoria para usuarios nuevos, mínimo 8 caracteres. Vacía = no se cambia" },
      { key: "activo", header: "Activo", ancho: 10, lista: SI_NO, ayuda: "Sí o No. Vacío = Sí" },
    ],
  },
  {
    nombre: "Roles",
    para: "Qué puede hacer cada usuario y en qué sede. Una fila por rol; un usuario puede tener varios.",
    cols: [
      { key: "email", header: "Email del usuario", req: true, ancho: 30, ref: ref("Usuarios", "B"), ayuda: "Email de la hoja Usuarios" },
      { key: "rol", header: "Rol", req: true, ancho: 34, lista: Object.values(ROL_PLANILLA), ayuda: "Elegí de la lista. Ej.: Jefatura (solicitante)" },
      { key: "sede", header: "Sede", ancho: 26, ref: ref("Sedes"), ayuda: "Nombre de la hoja Sedes. Vacío = todas las sedes" },
    ],
  },
  {
    nombre: "Áreas",
    para: "Áreas de la empresa y sus sectores (un sector lleva el área de la que forma parte). El jefe aprueba en el primer nivel (si el sector no tiene, el jefe del área); la gerencia de la que depende el área aprueba desde $500.000.",
    cols: [
      { key: "nombre", header: "Nombre", req: true, ancho: 26, ayuda: "Ej.: Operaciones, o Farmacia si es un sector" },
      { key: "padre", header: "Área (si es un sector)", ancho: 24, ref: ref("Áreas"), ayuda: "Ej.: Operaciones para el sector Farmacia. Vacío = es un área (o no se cambia)" },
      { key: "jefe", header: "Email del jefe", ancho: 30, ref: ref("Usuarios", "B"), ayuda: "Email de la hoja Usuarios. Vacío = aprueba la gerencia del área" },
      { key: "gerencia", header: "Gerencia", ancho: 26, lista: Object.values(GERENCIA_AREA), ayuda: "De qué gerencia depende: aprueba desde $500.000. Vacío = Operaciones (o la que ya tenía). Los sectores usan la de su área" },
    ],
  },
  {
    nombre: "Centros de costo",
    para: "Centros de costo. El responsable aprueba todas las solicitudes del centro.",
    cols: [
      { key: "codigo", header: "Código", req: true, ancho: 12, ayuda: "Ej.: CC-101" },
      { key: "nombre", header: "Nombre", req: true, ancho: 34, ayuda: "Ej.: Operaciones – Base Godoy Cruz" },
      { key: "area", header: "Área", req: true, ancho: 22, ref: ref("Áreas"), ayuda: "Sector (o área sin sectores) de la hoja Áreas. Ej.: Farmacia" },
      { key: "sede", header: "Sede", ancho: 26, ref: ref("Sedes"), ayuda: "Nombre de la hoja Sedes. Vacío = no es de una sede en particular" },
      { key: "responsable", header: "Email del responsable", ancho: 30, ref: ref("Usuarios", "B"), ayuda: "Email de la hoja Usuarios. Vacío = aprueba GAF o Dirección" },
      { key: "activo", header: "Activo", ancho: 10, lista: SI_NO, ayuda: "Sí o No. Vacío = Sí" },
    ],
  },
  {
    nombre: "Categorías",
    para: "Rubros de productos y servicios. Las críticas exigen proveedor alternativo y evaluación anual.",
    cols: [
      { key: "nombre", header: "Nombre", req: true, ancho: 32, ayuda: "Ej.: Medicamentos" },
      { key: "padre", header: "Categoría padre", ancho: 26, ref: ref("Categorías"), ayuda: "Opcional, si es una subcategoría" },
      { key: "critica", header: "Crítica", ancho: 10, lista: SI_NO, ayuda: "Sí o No. Vacío = No" },
      { key: "lote", header: "Lleva lote y vencimiento", ancho: 14, lista: SI_NO, ayuda: "Sí o No. Vacío = No" },
      { key: "servicio", header: "Es servicio", ancho: 12, lista: SI_NO, ayuda: "Sí o No. Vacío = No" },
    ],
  },
  {
    nombre: "Proveedores",
    para: "Proveedores con sus datos fiscales y un contacto. Se reconocen por el CUIT.",
    cols: [
      { key: "cuit", header: "CUIT", req: true, ancho: 15, ayuda: "11 números, con o sin guiones. Ej.: 30-71234567-1" },
      { key: "razonSocial", header: "Razón social", req: true, ancho: 30, ayuda: "Ej.: Droguería del Oeste S.A." },
      { key: "nombreFantasia", header: "Nombre de fantasía", ancho: 22, ayuda: "Opcional" },
      { key: "condicionIva", header: "Condición IVA", req: true, ancho: 22, lista: Object.values(CONDICION_IVA), ayuda: "Elegí de la lista" },
      { key: "estado", header: "Estado", ancho: 12, lista: Object.values(ESTADO_PROVEEDOR), ayuda: "Vacío = Potencial. Aprobado = ya evaluado por el comité" },
      { key: "rubros", header: "Rubros", ancho: 34, ayuda: "Categorías que provee, separadas por punto y coma. Ej.: Medicamentos; Oxígeno medicinal" },
      { key: "critico", header: "Proveedor crítico", ancho: 11, lista: SI_NO, ayuda: "Sí o No. Crítico para la operación (lo define el comité)" },
      { key: "anioAlta", header: "Proveedor desde (año)", ancho: 11, ayuda: "Año de alta, para la antigüedad. Ej.: 2015" },
      { key: "esFarmacia", header: "Es droguería o farmacia", ancho: 12, lista: SI_NO, ayuda: "Sí o No. Vacío = No" },
      { key: "domicilio", header: "Domicilio", ancho: 30, ayuda: "Ej.: Mitre 1500" },
      { key: "localidad", header: "Localidad", ancho: 18, ayuda: "Ej.: Ciudad de Mendoza" },
      { key: "codigoPostal", header: "Código postal", ancho: 10, ayuda: "Opcional. Ej.: 5500" },
      { key: "emailOC", header: "Email para órdenes de compra", ancho: 28, ayuda: "Ej.: ventas@proveedor.com.ar" },
      { key: "telefono", header: "Teléfono", ancho: 16, ayuda: "Ej.: 261 4123456" },
      { key: "fax", header: "Fax", ancho: 14, ayuda: "Opcional" },
      { key: "condicionPago", header: "Condición de pago", ancho: 22, ayuda: "Ej.: 30 días fecha factura" },
      { key: "contactoNombre", header: "Contacto: nombre", ancho: 22, ayuda: "Opcional" },
      { key: "contactoCargo", header: "Contacto: cargo", ancho: 18, ayuda: "Opcional" },
      { key: "contactoTelefono", header: "Contacto: teléfono", ancho: 16, ayuda: "Opcional" },
      { key: "contactoEmail", header: "Contacto: email", ancho: 26, ayuda: "Opcional" },
      { key: "observaciones", header: "Observaciones", ancho: 30, ayuda: "Opcional" },
    ],
  },
  {
    nombre: "Evaluaciones",
    para: "Evaluaciones del comité (RI-12) ya hechas: la inicial (12 criterios) y/o la de desempeño del semestre (4 criterios). Una fila por proveedor y semestre.",
    cols: [
      { key: "proveedor", header: "Proveedor (CUIT o razón social)", req: true, ancho: 30, ayuda: "CUIT o razón social igual que en la hoja Proveedores" },
      { key: "periodo", header: "Período", req: true, ancho: 10, ayuda: "Semestre: 2026-S1 (enero a junio) o 2026-S2 (julio a diciembre)" },
      ...CRITERIOS_INICIAL.map((c, i) => ({ key: `i_${c.clave}`, header: `${i + 1}- ${c.nombre}`, ancho: 10, ayuda: `Inicial. ${c.opciones ? c.opciones.map((o) => `${o.texto}: ${o.valor}`).join(" · ") : c.ayuda}` })),
      { key: "requiereVisita", header: "Requiere visita", ancho: 9, lista: SI_NO, ayuda: "Inicial. Sí o No" },
      ...CRITERIOS_DESEMPENO.map((c) => ({ key: `d_${c.clave}`, header: `Desemp. ${c.nombre}`, ancho: 10, ayuda: `Desempeño. ${c.opciones!.map((o) => `${o.texto}: ${o.valor}`).join(" · ")}` })),
      { key: "comite", header: "Comité", ancho: 22, ayuda: "Opcional. Integrantes" },
      { key: "observaciones", header: "Observaciones", ancho: 30, ayuda: "Opcional" },
    ],
  },
  {
    nombre: "Productos",
    para: "Catálogo de productos y servicios. Se reconocen por el código.",
    cols: [
      { key: "codigo", header: "Código", req: true, ancho: 12, ayuda: "Código interno. Ej.: MED-001" },
      { key: "descripcion", header: "Descripción", req: true, ancho: 40, ayuda: "Ej.: Adrenalina 1 mg/ml ampolla x 1 ml" },
      { key: "unidad", header: "Unidad de medida", ancho: 14, ayuda: "Ej.: ampolla, caja, litro. Vacío = unidad" },
      { key: "categoria", header: "Categoría", req: true, ancho: 28, ref: ref("Categorías"), ayuda: "Nombre de la hoja Categorías" },
      { key: "controlado", header: "Controlado", ancho: 14, lista: Object.values(CONTROLADO), ayuda: "Vacío = No" },
      { key: "precio", header: "Último precio ($ sin IVA)", ancho: 14, ayuda: "Opcional. Ej.: 1850" },
      { key: "proveedor", header: "CUIT del proveedor habitual", ancho: 16, ayuda: "Opcional. CUIT de la hoja Proveedores" },
      { key: "codigoProveedor", header: "Código del proveedor", ancho: 14, ayuda: "Opcional. Cómo lo llama el proveedor" },
      { key: "activo", header: "Activo", ancho: 10, lista: SI_NO, ayuda: "Sí o No. Vacío = Sí" },
    ],
  },
  {
    nombre: "Stock inicial",
    para: "Lo que hay hoy en cada sede según el recuento. Una fila por producto, o por lote si lleva lote.",
    cols: [
      { key: "sede", header: "Sede", req: true, ancho: 26, ref: ref("Sedes"), ayuda: "Nombre de la hoja Sedes" },
      { key: "producto", header: "Código de producto", req: true, ancho: 16, ref: ref("Productos"), ayuda: "Código de la hoja Productos. Ej.: MED-001" },
      { key: "cantidad", header: "Cantidad contada", req: true, ancho: 12, ayuda: "Ej.: 40" },
      { key: "lote", header: "Lote", ancho: 14, ayuda: "Obligatorio si la categoría lleva lote" },
      { key: "vencimiento", header: "Vencimiento", ancho: 13, ayuda: "dd/mm/aaaa. Obligatorio si hay lote" },
      { key: "minimo", header: "Stock mínimo", ancho: 11, ayuda: "Opcional. Ej.: 10" },
      { key: "puntoPedido", header: "Punto de pedido", ancho: 11, ayuda: "Opcional. Ej.: 20" },
      { key: "objetivo", header: "Stock objetivo", ancho: 11, ayuda: "Opcional. Vacío = 2 × punto de pedido" },
    ],
  },
];

// ---------------------------------------------------------------------------
// Plantilla (vacía o con los datos actuales)
// ---------------------------------------------------------------------------

const AZUL = "FF0369A1", GRIS = "FF64748B";

export async function generarPlantilla(conDatos: boolean): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Compras ECI";
  instrucciones(wb.addWorksheet("Instrucciones"));
  const filas = conDatos ? await datosActuales() : {};
  for (const h of HOJAS) {
    const ws = wb.addWorksheet(h.nombre, { views: [{ state: "frozen", ySplit: 2 }] });
    h.cols.forEach((c, i) => {
      ws.getColumn(i + 1).width = c.ancho ?? 16;
      const head = ws.getRow(1).getCell(i + 1);
      head.value = c.header + (c.req ? " *" : "");
      head.font = { bold: true, color: { argb: "FFFFFFFF" } };
      head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.req ? "FFB91C1C" : AZUL } };
      head.alignment = { vertical: "middle", wrapText: true };
      const ay = ws.getRow(2).getCell(i + 1);
      ay.value = c.ayuda;
      ay.font = { italic: true, size: 9, color: { argb: GRIS } };
      ay.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      ay.alignment = { vertical: "top", wrapText: true };
      const letra = ws.getColumn(i + 1).letter;
      const formula = c.lista ? `"${c.lista.join(",")}"` : c.ref;
      if (formula) {
        (ws as unknown as { dataValidations: { add: (a: string, v: ExcelJS.DataValidation) => void } }).dataValidations.add(`${letra}3:${letra}2000`, {
          type: "list", allowBlank: true, formulae: [formula], showErrorMessage: !!c.lista, errorStyle: "warning",
          errorTitle: "Valor fuera de la lista", error: "Elegí un valor de la lista.",
        });
      }
    });
    ws.getRow(1).height = 32;
    ws.getRow(2).height = 42;
    for (const f of filas[h.nombre] ?? []) ws.addRow(h.cols.map((c) => f[c.key] ?? null));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function instrucciones(ws: ExcelJS.Worksheet) {
  ws.getColumn(1).width = 22;
  ws.getColumn(2).width = 100;
  const t = ws.addRow(["Planilla de carga de datos · Compras ECI Emergencias Médicas"]);
  t.font = { bold: true, size: 14, color: { argb: AZUL } };
  ws.addRow([]);
  const pasos = [
    "Completá las hojas en orden, de izquierda a derecha: cada hoja usa datos de las anteriores.",
    "La fila 2 de cada hoja explica la columna y trae un ejemplo. No hace falta borrarla: la app la saltea. Escribí tus datos desde la fila 3.",
    "Las columnas en rojo y con * son obligatorias. Las azules son opcionales: podés dejarlas vacías y completarlas más adelante.",
    "Las celdas vacías nunca borran nada: si un dato ya estaba cargado en la app, queda como estaba. Así podés ir completando de a poco y volver a subir la planilla. Para borrar un dato puntual, hacelo desde la pantalla de la app.",
    "Donde la celda muestra una flechita, elegí el valor de la lista.",
    "Las referencias se escriben igual que en su hoja: la sede de una unidad es un nombre de la hoja Sedes, el jefe de un área es un email de la hoja Usuarios, etc.",
    "En la app entrá a Administración → Carga de datos desde Excel, subí la planilla y tocá «Revisar sin guardar». Te muestra cada error con la hoja y la fila.",
    "Cuando no haya errores, tocá «Importar». Si hay un solo error no se graba nada, así que no quedan datos a medias.",
    "Para empezar a usar la app en serio, marcá «Borrar los datos de ejemplo»: se borran las solicitudes, compras, stock, proveedores y usuarios de prueba, y queda sólo lo de esta planilla. Se mantienen las reglas de aprobación y los parámetros.",
    "Podés subir la planilla las veces que quieras: lo que ya existe se actualiza y lo nuevo se agrega. Se reconoce por nombre de sede, código de unidad, email, nombre de área, código de centro de costo, nombre de categoría, CUIT y código de producto. Sin esa opción marcada no se borra nada.",
    "Contraseñas: poné una contraseña inicial a cada usuario nuevo (mínimo 8 caracteres) y pedile que la cambie desde «Mi contraseña» la primera vez que entre. Después de importar, borrá las contraseñas de la planilla.",
    "Si marcás «Borrar los datos de ejemplo», incluí al menos un usuario con el rol Administrador: los usuarios de prueba se borran y vas a entrar con el tuyo.",
  ];
  pasos.forEach((p, i) => {
    const r = ws.addRow([`${i + 1}.`, p]);
    r.getCell(2).alignment = { wrapText: true, vertical: "top" };
    r.getCell(1).alignment = { horizontal: "right", vertical: "top" };
  });
  ws.addRow([]);
  const h = ws.addRow(["Hoja", "Para qué sirve"]);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL } }));
  for (const x of HOJAS) ws.addRow([x.nombre, x.para]).getCell(2).alignment = { wrapText: true };
}

type Fila = Record<string, string | number | Date | null>;
const siNo = (b: boolean) => (b ? "Sí" : "No");
const fechaExcel = (d: Date) => new Date(`${isoDate(d)}T00:00:00Z`);

async function datosActuales(): Promise<Record<string, Fila[]>> {
  const [sedes, unidades, usuarios, areas, ccs, cats, provs, prods, stock] = await Promise.all([
    prisma.sede.findMany({ orderBy: [{ tipo: "asc" }, { nombre: "asc" }] }),
    prisma.unidadMovil.findMany({ include: { sede: true }, orderBy: { codigo: "asc" } }),
    prisma.usuario.findMany({ include: { roles: { include: { sede: true } } }, orderBy: { nombre: "asc" } }),
    prisma.area.findMany({ include: { jefe: true, padre: true }, orderBy: { nombre: "asc" } }),
    prisma.centroCosto.findMany({ include: { area: true, sede: true, responsable: true }, orderBy: { codigo: "asc" } }),
    prisma.categoria.findMany({ include: { padre: true }, orderBy: { nombre: "asc" } }),
    prisma.proveedor.findMany({ include: { categorias: true, contactos: { take: 1 }, evaluaciones: { orderBy: { periodo: "asc" } } }, orderBy: { razonSocial: "asc" } }),
    prisma.producto.findMany({ include: { categoria: true, proveedores: { include: { proveedor: true }, orderBy: { fechaPrecio: "desc" }, take: 1 } }, orderBy: { codigo: "asc" } }),
    prisma.stockLote.findMany({ where: { cantidad: { gt: 0 } }, include: { sede: true, producto: true, lote: true }, orderBy: [{ sede: { nombre: "asc" } }, { producto: { codigo: "asc" } }] }),
  ]);
  const niveles = await prisma.stockProducto.findMany();
  const nivel = new Map(niveles.map((n) => [`${n.sedeId}|${n.productoId}`, n]));
  const yaNivel = new Set<string>();
  return {
    Sedes: sedes.map((s) => ({ nombre: s.nombre, tipo: TIPO_SEDE[s.tipo], direccion: s.direccion, activa: siNo(s.activa) })),
    Unidades: unidades.map((u) => ({ codigo: u.codigo, patente: u.dominio, tipo: u.tipo, sede: u.sede.nombre, estado: ESTADO_UNIDAD[u.estado], marca: u.marca, modelo: u.modelo, anio: u.anio })),
    Usuarios: usuarios.map((u) => ({ nombre: u.nombre, email: u.email, cargo: u.cargo, contrasena: null, activo: siNo(u.activo) })),
    Roles: usuarios.flatMap((u) => u.roles.filter((r) => r.rol !== "RESPONSABLE_CC").map((r) => ({ email: u.email, rol: ROL[r.rol], sede: r.sede?.nombre ?? null }))),
    Áreas: ordenarAreas(areas).map((a) => ({ nombre: a.nombre, padre: a.padre?.nombre ?? null, jefe: a.jefe?.email ?? null, gerencia: GERENCIA_AREA[a.gerencia] ?? null })),
    "Centros de costo": ccs.map((c) => ({ codigo: c.codigo, nombre: c.nombre, area: c.area.nombre, sede: c.sede?.nombre ?? null, responsable: c.responsable?.email ?? null, activo: siNo(c.activo) })),
    Categorías: cats.map((c) => ({ nombre: c.nombre, padre: c.padre?.nombre ?? null, critica: siNo(c.esCritica), lote: siNo(c.exigeLote), servicio: siNo(c.esServicio) })),
    Proveedores: provs.map((p) => ({
      cuit: formatoCuit(p.cuit), razonSocial: p.razonSocial, nombreFantasia: p.nombreFantasia, condicionIva: CONDICION_IVA[p.condicionIva], estado: ESTADO_PROVEEDOR[p.estado],
      rubros: p.categorias.map((c) => c.nombre).join("; "), critico: siNo(p.esCritico), anioAlta: p.anioAlta, esFarmacia: siNo(p.esFarmacia), domicilio: p.domicilio, localidad: p.localidad, codigoPostal: p.codigoPostal, emailOC: p.emailOC, telefono: p.telefono, fax: p.fax,
      condicionPago: p.condicionPago, contactoNombre: p.contactos[0]?.nombre ?? null, contactoCargo: p.contactos[0]?.cargo ?? null,
      contactoTelefono: p.contactos[0]?.telefono ?? null, contactoEmail: p.contactos[0]?.email ?? null, observaciones: p.observaciones,
    })),
    Evaluaciones: provs.flatMap((p) => {
      const porPeriodo = new Map<string, Fila>();
      for (const e of p.evaluaciones) {
        const crit = e.criterios as Record<string, number> | null;
        if (!crit) continue; // evaluaciones con la escala anterior
        const f = porPeriodo.get(e.periodo) ?? { proveedor: formatoCuit(p.cuit), periodo: e.periodo };
        for (const [k, v] of Object.entries(crit)) f[`${e.tipo === "INICIAL" ? "i" : "d"}_${k}`] = v;
        if (e.tipo === "INICIAL" && e.requiereVisita !== null) f.requiereVisita = siNo(e.requiereVisita);
        f.comite = e.comite ?? (f.comite as string | null) ?? null;
        f.observaciones = [f.observaciones, e.observaciones].filter(Boolean).join(" · ") || null;
        porPeriodo.set(e.periodo, f);
      }
      return [...porPeriodo.values()];
    }),
    Productos: prods.map((p) => ({
      codigo: p.codigo, descripcion: p.descripcion, unidad: p.unidadMedida, categoria: p.categoria.nombre, controlado: CONTROLADO[p.controlado],
      precio: p.ultimoPrecio ? Number(p.ultimoPrecio) : null, proveedor: p.proveedores[0] ? formatoCuit(p.proveedores[0].proveedor.cuit) : null,
      codigoProveedor: p.proveedores[0]?.codigoProveedor ?? null, activo: siNo(p.activo),
    })),
    "Stock inicial": stock.map((s) => {
      const k = `${s.sedeId}|${s.productoId}`;
      const n = !yaNivel.has(k) ? nivel.get(k) : undefined;
      yaNivel.add(k);
      return {
        sede: s.sede.nombre, producto: s.producto.codigo, cantidad: Number(s.cantidad), lote: s.lote?.numero ?? null, vencimiento: s.lote ? fechaExcel(s.lote.vencimiento) : null,
        minimo: n ? Number(n.minimo) : null, puntoPedido: n ? Number(n.puntoPedido) : null, objetivo: n?.objetivo ? Number(n.objetivo) : null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Lectura y validación
// ---------------------------------------------------------------------------

export type ErrorCarga = { hoja: string; fila: number | null; mensaje: string };
export type ResumenCarga = Record<string, { nuevos: number; actualizados: number }>;
export type ResultadoCarga = { errores: ErrorCarga[]; avisos?: ErrorCarga[]; resumen: ResumenCarga; aplicado: boolean; reemplazo: boolean; filas: number };

type Celda = string | number | Date | boolean | null;
type FilaLeida = { fila: number; v: Record<string, Celda> };

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

function valor(c: ExcelJS.CellValue): Celda {
  if (c === null || c === undefined) return null;
  if (c instanceof Date || typeof c === "number" || typeof c === "boolean") return c;
  if (typeof c === "string") return c.trim() === "" ? null : c.trim();
  if (typeof c === "object") {
    if ("richText" in c) return c.richText.map((r) => r.text).join("").trim() || null;
    if ("text" in c && typeof c.text === "string") return c.text.trim() || null; // hipervínculos (emails)
    if ("result" in c) return valor(c.result as ExcelJS.CellValue);
    if ("error" in c) return null;
  }
  return String(c);
}

function leerHoja(ws: ExcelJS.Worksheet | undefined, h: Hoja, errores: ErrorCarga[]): FilaLeida[] {
  if (!ws) return [];
  const pos: Record<string, number> = {};
  const porHeader = new Map(h.cols.map((c) => [norm(c.header), c.key]));
  ws.getRow(1).eachCell((cell, n) => {
    const t = valor(cell.value);
    const k = t !== null ? porHeader.get(norm(String(t)).replace(/\s*\*$/, "")) : undefined;
    if (k) pos[k] = n;
  });
  const faltan = h.cols.filter((c) => c.req && !pos[c.key]);
  if (faltan.length) {
    errores.push({ hoja: h.nombre, fila: 1, mensaje: `Faltan columnas obligatorias: ${faltan.map((c) => c.header).join(", ")}. No cambies los títulos de la fila 1.` });
    return [];
  }
  const filas: FilaLeida[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const v: Record<string, Celda> = {};
    for (const c of h.cols) v[c.key] = pos[c.key] ? valor(row.getCell(pos[c.key]).value) : null;
    const llenas = h.cols.filter((c) => v[c.key] !== null);
    if (!llenas.length) return;
    if (llenas.every((c) => String(v[c.key]) === c.ayuda)) return; // fila de ayuda
    filas.push({ fila: n, v });
  });
  return filas;
}

function txt(c: Celda): string {
  if (c === null) return "";
  if (c instanceof Date) return isoDate(c);
  if (typeof c === "number") return Number.isInteger(c) ? String(c) : String(c);
  return String(c).trim();
}

function numero(c: Celda): number | null | "error" {
  if (c === null) return null;
  if (typeof c === "number") return c;
  let s = String(c).replace(/\$/g, "").replace(/\s/g, "");
  if (s === "") return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return isFinite(n) ? n : "error";
}

function fechaCelda(c: Celda): Date | null | "error" {
  if (c === null) return null;
  const mediodia = (y: number, m: number, d: number) => {
    const f = new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00:00-03:00`);
    return isNaN(f.getTime()) || f.getUTCDate() !== d ? "error" : f;
  };
  if (c instanceof Date) return mediodia(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate());
  if (typeof c === "number") {
    const d = new Date(Math.round((c - 25569) * 86_400_000)); // número de serie de Excel
    return mediodia(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const m = String(c).trim().match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) return mediodia(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
  const iso = String(c).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return mediodia(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  return "error";
}

/** Vacío = undefined: al crear se usa el valor por defecto y al actualizar no se toca. */
function bool(c: Celda): boolean | undefined | "error" {
  if (c === null) return undefined;
  if (typeof c === "boolean") return c;
  const s = norm(String(c));
  if (["si", "s", "x", "1", "true", "verdadero"].includes(s)) return true;
  if (["no", "n", "0", "false", "falso"].includes(s)) return false;
  return "error";
}

/** Planillas anteriores: «Solicitante» y «Jefe de área» eran dos roles y ahora son uno solo (Jefatura); «Depósito / farmacia» ahora es «Farmacia». */
const ROL_ALIAS: Record<string, Rol> = {
  solicitante: "JEFE_AREA", "jefe de area": "JEFE_AREA", jefatura: "JEFE_AREA",
  "deposito / farmacia": "DEPOSITO", "deposito/farmacia": "DEPOSITO", deposito: "DEPOSITO",
};
function rolDe(c: Celda): Rol | null | "error" {
  if (c !== null && ROL_ALIAS[norm(String(c))]) return ROL_ALIAS[norm(String(c))];
  return enumDe<Rol>(ROL_PLANILLA, c);
}

/** Gerencia de un área: acepta el texto de la lista y los nombres habituales de cada gerencia. */
const GERENCIA_ALIAS: Record<string, Rol> = {
  "gerente de operaciones": "GERENTE_OPERACIONES", "gerencia de operaciones": "GERENTE_OPERACIONES",
  gaf: "GERENTE_AF", "gerente de administracion y finanzas": "GERENTE_AF", "gerencia de administracion y finanzas": "GERENTE_AF", administracion: "GERENTE_AF",
  "gerencia general": "DIRECCION", "gerente general": "DIRECCION",
};
function gerenciaDe(c: Celda): Rol | null | "error" {
  if (c !== null && GERENCIA_ALIAS[norm(String(c))]) return GERENCIA_ALIAS[norm(String(c))];
  return enumDe<Rol>(GERENCIA_AREA, c);
}

function enumDe<T extends string>(mapa: Record<string, string>, c: Celda): T | null | "error" {
  if (c === null) return null;
  const s = norm(String(c));
  for (const [k, label] of Object.entries(mapa)) if (s === norm(k) || s === norm(label) || s === norm(k.replace(/_/g, " "))) return k as T;
  return "error";
}

export function cuitValido(c: string): boolean {
  if (!/^\d{11}$/.test(c)) return false;
  const m = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = m.reduce((a, w, i) => a + w * Number(c[i]), 0);
  let dv = 11 - (sum % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  return dv === Number(c[10]);
}
const formatoCuit = (c: string) => (c.length === 11 ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c.slice(10)}` : c);
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---------------------------------------------------------------------------
// Importación
// ---------------------------------------------------------------------------

/** Fecha de una evaluación importada: el último día del semestre (o hoy, si el semestre está en curso). */
function rangoFin(periodo: string): Date {
  const y = Number(periodo.slice(0, 4));
  const fin = new Date(`${y}-${periodo.endsWith("1") ? "06-30" : "12-31"}T12:00:00-03:00`);
  return fin > new Date() ? new Date() : fin;
}

class Revertir extends Error {
  constructor(public resultado: ResultadoCarga) {
    super("revertir");
  }
}

const MAX_ERRORES = 300;

export async function importarPlanilla(archivo: Buffer, opciones: { aplicar: boolean; reemplazar: boolean; usuario: { id: string; nombre: string; email: string } }): Promise<ResultadoCarga> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(archivo as unknown as ArrayBuffer);
  } catch {
    return { errores: [{ hoja: "Archivo", fila: null, mensaje: "No se pudo leer el archivo. Tiene que ser una planilla Excel (.xlsx), por ejemplo la que se descarga de esta misma página." }], resumen: {}, aplicado: false, reemplazo: opciones.reemplazar, filas: 0 };
  }
  const errores: ErrorCarga[] = [];
  const datos: Record<string, FilaLeida[]> = {};
  for (const h of HOJAS) {
    const ws = wb.worksheets.find((w) => norm(w.name) === norm(h.nombre));
    datos[h.nombre] = leerHoja(ws, h, errores);
  }
  const filas = Object.values(datos).reduce((a, f) => a + f.length, 0);
  if (!filas && !errores.length) errores.push({ hoja: "Archivo", fila: null, mensaje: "La planilla no tiene datos: completá las hojas desde la fila 3." });
  if (errores.length) return { errores, resumen: {}, aplicado: false, reemplazo: opciones.reemplazar, filas };

  // Contraseñas: se calculan antes de abrir la transacción (bcrypt es lento).
  const hashes = new Map<number, string>();
  for (const r of datos["Usuarios"]) {
    const p = txt(r.v.contrasena);
    if (p.length >= 8) hashes.set(r.fila, await bcrypt.hash(p, 10));
  }

  let resultadoFinal: ResultadoCarga | undefined;
  try {
    await prisma.$transaction(
      async (tx) => {
        const res = await procesar(tx, datos, hashes, opciones);
        if (res.errores.length || !opciones.aplicar) throw new Revertir(res);
        resultadoFinal = res;
      },
      { timeout: 280_000, maxWait: 15_000 },
    );
  } catch (e) {
    if (e instanceof Revertir) return { ...e.resultado, aplicado: false };
    throw e;
  }
  return resultadoFinal!;
}

async function procesar(tx: Tx, datos: Record<string, FilaLeida[]>, hashes: Map<number, string>, op: { reemplazar: boolean; usuario: { id: string; nombre: string; email: string } }): Promise<ResultadoCarga> {
  const errores: ErrorCarga[] = [];
  const avisos: ErrorCarga[] = [];
  const resumen: ResumenCarga = {};
  let hoja = "";
  const err = (fila: number, mensaje: string) => {
    if (errores.length < MAX_ERRORES) errores.push({ hoja, fila, mensaje });
  };
  const cuenta = (nuevo: boolean) => {
    resumen[hoja] ??= { nuevos: 0, actualizados: 0 };
    resumen[hoja][nuevo ? "nuevos" : "actualizados"]++;
  };
  const obligatorio = (r: FilaLeida, key: string, nombre: string) => {
    const t = txt(r.v[key]);
    if (!t) err(r.fila, `Falta «${nombre}».`);
    return t;
  };
  /** Controla que una clave no se repita dentro de la hoja. */
  const repetidos = () => {
    const vistos = new Map<string, number>();
    return (r: FilaLeida, clave: string, nombre: string) => {
      const k = norm(clave);
      const prev = vistos.get(k);
      if (prev) {
        err(r.fila, `${nombre} «${clave}» se repite: también está en la fila ${prev}.`);
        return true;
      }
      vistos.set(k, r.fila);
      return false;
    };
  };

  // --- Borrado de los datos de ejemplo -------------------------------------
  let reglasPrevias: { id: string; nombre: string; nivel: number; montoDesde: Prisma.Decimal; montoHasta: Prisma.Decimal | null; roles: Rol[]; activa: boolean; categoria: string | null }[] = [];
  if (op.reemplazar) {
    reglasPrevias = (await tx.reglaAprobacion.findMany({ include: { categoria: true } })).map((r) => ({ ...r, categoria: r.categoria?.nombre ?? null }));
    await tx.$executeRawUnsafe(`
      TRUNCATE "RecepcionItem","Recepcion","Lote","OrdenCompraItem","OrdenCompra","CotizacionItem","Cotizacion",
      "Aprobacion","SolicitudItem","Solicitud","ReglaAprobacion","ProductoProveedor","Producto","EvaluacionProveedor",
      "DocumentoProveedor","ContactoProveedor","Proveedor","_ProveedorCategorias","Categoria","CentroCosto","Area",
      "UsuarioRol","Notificacion","Comentario","EventoAuditoria","Adjunto","Usuario","UnidadMovil","Sede",
      "Secuencia","MovimientoStock","StockLote","StockProducto","Pago","DiferenciaControl","FacturaItem","Factura" CASCADE`);
    await tx.tipoCambio.deleteMany({ where: { fuente: { contains: "ejemplo", mode: "insensitive" } } });
  }

  // --- Sedes ---------------------------------------------------------------
  hoja = "Sedes";
  const sedes = new Map((await tx.sede.findMany()).map((s) => [norm(s.nombre), s.id]));
  {
    const rep = repetidos();
    for (const r of datos[hoja]) {
      const nombre = obligatorio(r, "nombre", "Nombre");
      const tipo = enumDe<TipoSede>(TIPO_SEDE, r.v.tipo);
      const activa = bool(r.v.activa);
      if (!r.v.tipo) err(r.fila, "Falta «Tipo».");
      else if (tipo === "error") err(r.fila, `Tipo «${txt(r.v.tipo)}» no válido: tiene que ser Casa central o Base.`);
      if (activa === "error") err(r.fila, "«Activa» tiene que ser Sí o No.");
      if (!nombre || rep(r, nombre, "La sede") || !tipo || tipo === "error" || activa === "error") continue;
      const data = { nombre, tipo, direccion: txt(r.v.direccion) || undefined, activa };
      const id = sedes.get(norm(nombre));
      if (id) await tx.sede.update({ where: { id }, data });
      else sedes.set(norm(nombre), (await tx.sede.create({ data })).id);
      cuenta(!id);
    }
  }
  const sedeDe = (r: FilaLeida, key: string, req: boolean): string | null | undefined => {
    const t = txt(r.v[key]);
    if (!t) {
      if (req) err(r.fila, "Falta «Sede».");
      return req ? undefined : null;
    }
    const id = sedes.get(norm(t));
    if (!id) err(r.fila, `La sede «${t}» no existe: tiene que estar escrita igual que en la hoja Sedes.`);
    return id;
  };

  // --- Unidades ------------------------------------------------------------
  hoja = "Unidades";
  {
    const existentes = await tx.unidadMovil.findMany();
    const porCodigo = new Map(existentes.map((u) => [norm(u.codigo), u]));
    const porPatente = new Map(existentes.map((u) => [norm(u.dominio), u.codigo]));
    const rep = repetidos(), repPat = repetidos();
    for (const r of datos[hoja]) {
      const codigo = obligatorio(r, "codigo", "Código").toUpperCase();
      const patente = obligatorio(r, "patente", "Patente").toUpperCase().replace(/[\s-]/g, "");
      const tipo = r.v.tipo === null ? (err(r.fila, "Falta «Tipo»."), null) : enumDe<TipoUnidad>(TIPO_UNIDAD_CORTO, txt(r.v.tipo).split(/\s/)[0]);
      if (tipo === "error") err(r.fila, `Tipo «${txt(r.v.tipo)}» no válido: UTIM, UCM, UMA o CMD.`);
      const estado = enumDe<EstadoUnidad>(ESTADO_UNIDAD, r.v.estado);
      if (estado === "error") err(r.fila, `Estado «${txt(r.v.estado)}» no válido.`);
      const anio = numero(r.v.anio);
      const anioMal = anio === "error" || (typeof anio === "number" && (!Number.isInteger(anio) || anio < 1950 || anio > new Date().getFullYear() + 1));
      if (anioMal) err(r.fila, `El año «${txt(r.v.anio)}» no es válido.`);
      const sedeId = sedeDe(r, "sede", true);
      if (!codigo || !patente || rep(r, codigo, "El código") || repPat(r, patente, "La patente")) continue;
      const otra = porPatente.get(norm(patente));
      if (otra && norm(otra) !== norm(codigo)) {
        err(r.fila, `La patente ${patente} ya está cargada en la unidad ${otra}.`);
        continue;
      }
      if (!tipo || tipo === "error" || estado === "error" || !sedeId || anioMal) continue;
      const data = {
        codigo, dominio: patente, tipo, sedeId, estado: estado ?? undefined,
        marca: txt(r.v.marca) || undefined, modelo: txt(r.v.modelo) || undefined, anio: typeof anio === "number" ? anio : undefined,
      };
      const ex = porCodigo.get(norm(codigo));
      if (ex) await tx.unidadMovil.update({ where: { id: ex.id }, data });
      else await tx.unidadMovil.create({ data });
      cuenta(!ex);
    }
  }

  // --- Usuarios y roles ----------------------------------------------------
  const usuarios = new Map((await tx.usuario.findMany({ select: { id: true, email: true } })).map((u) => [u.email.toLowerCase(), u.id]));
  const rolesPorEmail = new Map<string, { rol: Rol; sedeId: string | null }[]>();
  hoja = "Roles";
  {
    const emailsPlanilla = new Set(datos["Usuarios"].map((r) => txt(r.v.email).toLowerCase()));
    const vistos = new Set<string>();
    for (const r of datos[hoja]) {
      const email = obligatorio(r, "email", "Email del usuario").toLowerCase();
      const rol = r.v.rol === null ? (err(r.fila, "Falta «Rol»."), null) : rolDe(r.v.rol);
      if (rol === "error") err(r.fila, `Rol «${txt(r.v.rol)}» no válido: elegilo de la lista.`);
      const sedeLeida = sedeDe(r, "sede", false);
      // Gerencias, Compras, Tesorería y Administrador valen para todas las sedes: la sede se ignora.
      const sedeId = rol && rol !== "error" && ROLES_GLOBALES.includes(rol) && sedeLeida !== undefined ? null : sedeLeida;
      if (email && !emailsPlanilla.has(email) && !usuarios.has(email)) err(r.fila, `El email ${email} no está en la hoja Usuarios.`);
      if (!email || !rol || rol === "error" || sedeId === undefined) continue;
      const k = `${email}|${rol}|${sedeId ?? ""}`;
      if (vistos.has(k)) continue; // rol repetido: se ignora
      vistos.add(k);
      rolesPorEmail.set(email, [...(rolesPorEmail.get(email) ?? []), { rol, sedeId }]);
      resumen[hoja] ??= { nuevos: 0, actualizados: 0 };
      resumen[hoja].nuevos++;
    }
  }
  hoja = "Usuarios";
  let admins = 0;
  let primerAdmin: string | null = null;
  {
    const rep = repetidos();
    for (const r of datos[hoja]) {
      const nombre = obligatorio(r, "nombre", "Nombre y apellido");
      const email = obligatorio(r, "email", "Email").toLowerCase();
      const activo = bool(r.v.activo);
      if (activo === "error") err(r.fila, "«Activo» tiene que ser Sí o No.");
      if (email && !emailOk(email)) err(r.fila, `El email «${email}» no es válido.`);
      const pass = txt(r.v.contrasena);
      const id = usuarios.get(email);
      if (pass && pass.length < 8) err(r.fila, "La contraseña tiene que tener al menos 8 caracteres.");
      if (!id && !pass) err(r.fila, "Usuario nuevo: falta la «Contraseña inicial».");
      const roles = rolesPorEmail.get(email);
      if (!id && email && !roles?.length) err(r.fila, `${email} no tiene ningún rol: agregalo en la hoja Roles.`);
      if (!nombre || !email || !emailOk(email) || rep(r, email, "El email") || activo === "error" || (pass && pass.length < 8) || (!id && (!pass || !roles?.length))) continue;
      const data = { nombre, email, cargo: txt(r.v.cargo) || undefined, activo, ...(hashes.get(r.fila) ? { passwordHash: hashes.get(r.fila)! } : {}) };
      let uid = id;
      if (id) await tx.usuario.update({ where: { id }, data });
      else uid = (await tx.usuario.create({ data: { ...data, passwordHash: data.passwordHash! } })).id;
      usuarios.set(email, uid!);
      if (roles?.length) {
        await tx.usuarioRol.deleteMany({ where: { usuarioId: uid, rol: { not: "RESPONSABLE_CC" } } });
        await tx.usuarioRol.createMany({ data: roles.map((x) => ({ ...x, usuarioId: uid! })) });
      }
      if (activo !== false && roles?.some((x) => x.rol === "ADMIN" && !x.sedeId)) {
        admins++;
        primerAdmin ??= uid!;
      }
      cuenta(!id);
    }
    // Roles de usuarios que ya existían y no están en la hoja Usuarios.
    const enHoja = new Set(datos["Usuarios"].map((r) => txt(r.v.email).toLowerCase()));
    for (const [email, roles] of rolesPorEmail) {
      if (enHoja.has(email) || !usuarios.has(email)) continue;
      const uid = usuarios.get(email)!;
      await tx.usuarioRol.deleteMany({ where: { usuarioId: uid, rol: { not: "RESPONSABLE_CC" } } });
      await tx.usuarioRol.createMany({ data: roles.map((x) => ({ ...x, usuarioId: uid })) });
    }
    if (op.reemplazar && !admins)
      errores.unshift({ hoja, fila: null, mensaje: "Para borrar los datos de ejemplo tiene que haber al menos un usuario activo con el rol Administrador (con la sede vacía), porque los usuarios de prueba se borran." });
  }
  /** Email de un usuario: vacío = undefined (no se toca lo cargado), inexistente = "error". */
  const usuarioDe = (r: FilaLeida, key: string, nombre: string): string | undefined | "error" => {
    const t = txt(r.v[key]).toLowerCase();
    if (!t) return undefined;
    const id = usuarios.get(t);
    if (!id) err(r.fila, `${nombre}: el email ${t} no está en la hoja Usuarios.`);
    return id ?? "error";
  };

  // --- Áreas ---------------------------------------------------------------
  hoja = "Áreas";
  const areas = new Map((await tx.area.findMany()).map((a) => [norm(a.nombre), a.id]));
  {
    const rep = repetidos();
    const padres: [FilaLeida, string, string][] = [];
    for (const r of datos[hoja]) {
      const nombre = obligatorio(r, "nombre", "Nombre");
      const jefeId = usuarioDe(r, "jefe", "Jefe");
      const gerencia = gerenciaDe(r.v.gerencia);
      if (gerencia === "error") err(r.fila, `Gerencia «${txt(r.v.gerencia)}» no válida: elegila de la lista.`);
      if (!nombre || rep(r, nombre, "El área") || jefeId === "error" || gerencia === "error") continue;
      const id = areas.get(norm(nombre));
      const g = gerencia ? { gerencia } : {}; // vacía = no se cambia (nueva: Operaciones)
      if (id) await tx.area.update({ where: { id }, data: { nombre, jefeId, ...g } });
      else areas.set(norm(nombre), (await tx.area.create({ data: { nombre, jefeId, ...g } })).id);
      cuenta(!id);
      const padre = txt(r.v.padre);
      if (padre) padres.push([r, areas.get(norm(nombre))!, padre]);
    }
    // Sectores: se vinculan a su área (que no puede ser a su vez un sector) y toman su gerencia.
    const esSector = new Set(padres.map(([, id]) => id));
    for (const [r, id, padre] of padres) {
      const pid = areas.get(norm(padre));
      if (!pid) { err(r.fila, `El área «${padre}» no existe: tiene que estar escrita igual que en la columna Nombre.`); continue; }
      if (pid === id) { err(r.fila, "Un área no puede ser sector de sí misma."); continue; }
      if (esSector.has(pid)) { err(r.fila, `«${padre}» es un sector: un sector tiene que formar parte de un área.`); continue; }
      const p = await tx.area.findUniqueOrThrow({ where: { id: pid } });
      if (p.padreId) { err(r.fila, `«${padre}» es un sector: un sector tiene que formar parte de un área.`); continue; }
      await tx.area.update({ where: { id }, data: { padreId: pid, gerencia: p.gerencia } });
    }
    // Las áreas que tienen sectores se los pasan a su gerencia.
    for (const a of await tx.area.findMany({ where: { padreId: null, sectores: { some: {} } } }))
      await tx.area.updateMany({ where: { padreId: a.id }, data: { gerencia: a.gerencia } });
  }

  // --- Centros de costo ----------------------------------------------------
  hoja = "Centros de costo";
  {
    const existentes = new Map((await tx.centroCosto.findMany()).map((c) => [norm(c.codigo), c.id]));
    const rep = repetidos();
    for (const r of datos[hoja]) {
      const codigo = obligatorio(r, "codigo", "Código").toUpperCase();
      const nombre = obligatorio(r, "nombre", "Nombre");
      const areaTxt = obligatorio(r, "area", "Área");
      const areaId = areaTxt ? areas.get(norm(areaTxt)) : undefined;
      if (areaTxt && !areaId) err(r.fila, `El área «${areaTxt}» no existe: tiene que estar escrita igual que en la hoja Áreas.`);
      const sedeId = sedeDe(r, "sede", false);
      const responsableId = usuarioDe(r, "responsable", "Responsable");
      const activo = bool(r.v.activo);
      if (activo === "error") err(r.fila, "«Activo» tiene que ser Sí o No.");
      if (!codigo || !nombre || rep(r, codigo, "El código") || !areaId || sedeId === undefined || responsableId === "error" || activo === "error") continue;
      const data = { codigo, nombre, areaId, sedeId: sedeId ?? undefined, responsableId, activo };
      const id = existentes.get(norm(codigo));
      if (id) await tx.centroCosto.update({ where: { id }, data });
      else await tx.centroCosto.create({ data });
      cuenta(!id);
    }
  }

  // --- Categorías ----------------------------------------------------------
  hoja = "Categorías";
  const categorias = new Map((await tx.categoria.findMany({ select: { id: true, nombre: true, exigeLote: true } })).map((c) => [norm(c.nombre), c]));
  // Los nombres anteriores a la unificación (p. ej. «Combustibles», «TIC») se traducen al actual.
  const buscarCat = (n: string) => categorias.get(norm(n)) ?? categorias.get(norm(nombreCategoriaVigente(n)));
  {
    const rep = repetidos();
    const padres: [FilaLeida, string, string][] = [];
    for (const r of datos[hoja]) {
      const nombre = obligatorio(r, "nombre", "Nombre");
      const [esCritica, exigeLote, esServicio] = [bool(r.v.critica), bool(r.v.lote), bool(r.v.servicio)];
      if ([esCritica, exigeLote, esServicio].includes("error")) err(r.fila, "«Crítica», «Lleva lote» y «Es servicio» tienen que ser Sí o No.");
      if (!nombre || rep(r, nombre, "La categoría") || [esCritica, exigeLote, esServicio].includes("error")) continue;
      if (esAliasCategoria(nombre) && buscarCat(nombre)) {
        avisos.push({ hoja, fila: r.fila, mensaje: `«${nombre}» se unificó en «${nombreCategoriaVigente(nombre)}»: se usa esa y no se vuelve a crear la anterior.` });
        continue;
      }
      const data = { nombre, esCritica: esCritica as boolean | undefined, exigeLote: exigeLote as boolean | undefined, esServicio: esServicio as boolean | undefined };
      const ex = categorias.get(norm(nombre));
      const c = ex ? await tx.categoria.update({ where: { id: ex.id }, data }) : await tx.categoria.create({ data });
      categorias.set(norm(nombre), c);
      cuenta(!ex);
      const padre = txt(r.v.padre);
      if (padre) padres.push([r, c.id, padre]);
    }
    for (const [r, id, padre] of padres) {
      const p = buscarCat(padre);
      if (!p) err(r.fila, `La categoría padre «${padre}» no existe en la hoja Categorías.`);
      else if (p.id === id) err(r.fila, "Una categoría no puede ser padre de sí misma.");
      else await tx.categoria.update({ where: { id }, data: { padreId: p.id } });
    }
  }
  if (op.reemplazar) {
    // Se restauran las reglas de aprobación; si eran de una categoría que ya no está, quedan inactivas.
    for (const r of reglasPrevias) {
      const cat = r.categoria ? buscarCat(r.categoria) : null;
      await tx.reglaAprobacion.create({
        data: { id: r.id, nombre: r.nombre, nivel: r.nivel, montoDesde: r.montoDesde, montoHasta: r.montoHasta, roles: r.roles, activa: r.activa && (!r.categoria || !!cat), categoriaId: cat?.id ?? null },
      });
    }
  }

  // --- Proveedores ---------------------------------------------------------
  hoja = "Proveedores";
  const proveedores = new Map((await tx.proveedor.findMany({ select: { id: true, cuit: true } })).map((p) => [p.cuit, p.id]));
  const cuitDe = (c: Celda) => txt(c).replace(/\D/g, "");
  {
    const rep = repetidos();
    for (const r of datos[hoja]) {
      const cuitTxt = obligatorio(r, "cuit", "CUIT");
      const cuit = cuitDe(r.v.cuit);
      if (cuitTxt && !cuitValido(cuit)) err(r.fila, `El CUIT «${cuitTxt}» no es válido (tienen que ser 11 números y el último es el dígito verificador).`);
      const razonSocial = obligatorio(r, "razonSocial", "Razón social");
      const iva = r.v.condicionIva === null ? (err(r.fila, "Falta «Condición IVA»."), null) : enumDe<CondicionIva>(CONDICION_IVA, r.v.condicionIva);
      if (iva === "error") err(r.fila, `Condición IVA «${txt(r.v.condicionIva)}» no válida: elegila de la lista.`);
      const estado = enumDe<EstadoProveedor>(ESTADO_PROVEEDOR, r.v.estado);
      if (estado === "error") err(r.fila, `Estado «${txt(r.v.estado)}» no válido: Potencial, Aprobado, Suspendido o Baja.`);
      const esFarmacia = bool(r.v.esFarmacia);
      const esCritico = bool(r.v.critico);
      if (esCritico === "error") err(r.fila, "«Proveedor crítico» tiene que ser Sí o No.");
      const anioAlta = numero(r.v.anioAlta);
      const anioMal = anioAlta === "error" || (typeof anioAlta === "number" && (!Number.isInteger(anioAlta) || anioAlta < 1900 || anioAlta > new Date().getFullYear()));
      if (anioMal) err(r.fila, `«Proveedor desde (año)» no es un año válido: ${txt(r.v.anioAlta)}.`);
      if (esFarmacia === "error") err(r.fila, "«Es droguería o farmacia» tiene que ser Sí o No.");
      const rubros: string[] = [];
      for (const n of txt(r.v.rubros).split(/[;\n]/).map((x) => x.trim()).filter(Boolean)) {
        const c = buscarCat(n);
        if (!c) err(r.fila, `El rubro «${n}» no existe en la hoja Categorías (separá los rubros con punto y coma).`);
        else rubros.push(c.id);
      }
      const emails = (["emailOC", "contactoEmail"] as const).map((k) => txt(r.v[k]).toLowerCase());
      emails.forEach((e) => e && !emailOk(e) && err(r.fila, `El email «${e}» no es válido.`));
      if (!cuitValido(cuit) || !razonSocial || rep(r, cuit, "El CUIT") || !iva || iva === "error" || estado === "error" || esFarmacia === "error" || esCritico === "error" || anioMal || emails.some((e) => e && !emailOk(e))) continue;
      const data = {
        cuit, razonSocial, nombreFantasia: txt(r.v.nombreFantasia) || undefined, condicionIva: iva, esFarmacia, domicilio: txt(r.v.domicilio) || undefined,
        localidad: txt(r.v.localidad) || undefined, emailOC: emails[0] || undefined, telefono: txt(r.v.telefono) || undefined,
        codigoPostal: txt(r.v.codigoPostal) || undefined, fax: txt(r.v.fax) || undefined, condicionPago: txt(r.v.condicionPago) || undefined,
        observaciones: txt(r.v.observaciones) || undefined, ...(estado ? { estado } : {}),
        esCritico, anioAlta: typeof anioAlta === "number" ? anioAlta : undefined,
      };
      const id = proveedores.get(cuit);
      const p = id
        ? await tx.proveedor.update({ where: { id }, data: { ...data, ...(txt(r.v.rubros) ? { categorias: { set: rubros.map((x) => ({ id: x })) } } : {}) } })
        : await tx.proveedor.create({ data: { ...data, categorias: { connect: rubros.map((x) => ({ id: x })) } } });
      proveedores.set(cuit, p.id);
      const contacto = txt(r.v.contactoNombre);
      if (contacto) {
        const cdata = { nombre: contacto, cargo: txt(r.v.contactoCargo) || undefined, telefono: txt(r.v.contactoTelefono) || undefined, email: emails[1] || undefined };
        const ex = (await tx.contactoProveedor.findMany({ where: { proveedorId: p.id } })).find((c) => norm(c.nombre) === norm(contacto));
        if (ex) await tx.contactoProveedor.update({ where: { id: ex.id }, data: cdata });
        else await tx.contactoProveedor.create({ data: { ...cdata, proveedorId: p.id } });
      }
      cuenta(!id);
    }
  }

  // --- Evaluaciones (RI-12) -------------------------------------------------
  hoja = "Evaluaciones";
  if (datos[hoja].length) {
    const porRazon = new Map<string, string | null>(); // razón social normalizada → id (null si hay dos iguales)
    for (const p of await tx.proveedor.findMany({ select: { id: true, razonSocial: true } })) {
      const k = norm(p.razonSocial);
      porRazon.set(k, porRazon.has(k) ? null : p.id);
    }
    const rep = repetidos();
    for (const r of datos[hoja]) {
      const provTxt = obligatorio(r, "proveedor", "Proveedor");
      const periodo = obligatorio(r, "periodo", "Período").toUpperCase().replace(/\s/g, "");
      let proveedorId: string | null | undefined;
      if (provTxt) {
        const c = cuitDe(r.v.proveedor);
        proveedorId = c.length === 11 ? proveedores.get(c) : porRazon.get(norm(provTxt));
        if (proveedorId === null) err(r.fila, `Hay dos proveedores llamados «${provTxt}»: identificalo por CUIT.`);
        else if (!proveedorId) err(r.fila, `El proveedor «${provTxt}» no está en la hoja Proveedores.`);
      }
      if (periodo && !periodoValido(periodo)) err(r.fila, `El período «${periodo}» no es válido: tiene que ser un semestre, por ejemplo 2026-S1.`);
      const visita = bool(r.v.requiereVisita);
      if (visita === "error") err(r.fila, "«Requiere visita» tiene que ser Sí o No.");
      const bloques: { tipo: "INICIAL" | "DESEMPENO"; valores: Record<string, number | null>; total: number }[] = [];
      let malo = false;
      for (const [tipo, criterios, pre, nombre] of [["INICIAL", CRITERIOS_INICIAL, "i_", "inicial"], ["DESEMPENO", CRITERIOS_DESEMPENO, "d_", "de desempeño"]] as const) {
        const cargados = criterios.filter((c) => r.v[pre + c.clave] !== null);
        if (!cargados.length) continue;
        const valores: Record<string, number | null> = {};
        for (const c of criterios) {
          const n = numero(r.v[pre + c.clave]);
          valores[c.clave] = n === "error" ? NaN : n;
        }
        const { total, error, fueraDeRubrica } = sumar(criterios, valores, true);
        if (!error && fueraDeRubrica.length) avisos.push({ hoja, fila: r.fila, mensaje: `Evaluación ${nombre}: puntajes mayores al máximo de la rúbrica RI-12: ${fueraDeRubrica.join(", ")}. Se cargan igual, tal como están.` });
        if (error) {
          err(r.fila, `Evaluación ${nombre}: ${error}${cargados.length < criterios.length ? " Completá todos los criterios o dejalos todos vacíos." : ""}`);
          malo = true;
        } else bloques.push({ tipo, valores, total });
      }
      if (!bloques.length && !malo) err(r.fila, "La fila no tiene puntajes: completá los criterios de la evaluación inicial, los de desempeño, o ambos.");
      if (!proveedorId || !periodoValido(periodo) || visita === "error" || malo || !bloques.length || rep(r, `${proveedorId}|${periodo}`, "El proveedor y período")) continue;
      for (const b of bloques) {
        const data = {
          criterios: b.valores as Prisma.InputJsonValue, total: b.total,
          calificacion: b.tipo === "INICIAL" ? calificacionInicial(b.total) : calificacionDesempeno(b.total),
          requiereVisita: b.tipo === "INICIAL" ? visita ?? null : null,
          comite: txt(r.v.comite) || undefined, observaciones: txt(r.v.observaciones) || undefined,
        };
        const ex = await tx.evaluacionProveedor.findUnique({ where: { proveedorId_tipo_periodo: { proveedorId, tipo: b.tipo, periodo } } });
        if (ex) await tx.evaluacionProveedor.update({ where: { id: ex.id }, data });
        else await tx.evaluacionProveedor.create({ data: { ...data, proveedorId, tipo: b.tipo, periodo, fecha: rangoFin(periodo) } });
        cuenta(!ex);
      }
    }
  }

  // --- Productos -----------------------------------------------------------
  hoja = "Productos";
  const productos = new Map((await tx.producto.findMany({ select: { id: true, codigo: true, categoriaId: true } })).map((p) => [norm(p.codigo), p]));
  {
    const rep = repetidos();
    for (const r of datos[hoja]) {
      const codigo = obligatorio(r, "codigo", "Código").toUpperCase();
      const descripcion = obligatorio(r, "descripcion", "Descripción");
      const catTxt = obligatorio(r, "categoria", "Categoría");
      const cat = catTxt ? buscarCat(catTxt) : undefined;
      if (catTxt && !cat) err(r.fila, `La categoría «${catTxt}» no existe: tiene que estar escrita igual que en la hoja Categorías.`);
      const controlado = enumDe<Controlado>(CONTROLADO, r.v.controlado);
      if (controlado === "error") err(r.fila, `«Controlado» tiene que ser No, Psicotrópico o Estupefaciente.`);
      const precio = numero(r.v.precio);
      if (precio === "error" || (typeof precio === "number" && precio < 0)) err(r.fila, `El precio «${txt(r.v.precio)}» no es un número válido.`);
      const activo = bool(r.v.activo);
      if (activo === "error") err(r.fila, "«Activo» tiene que ser Sí o No.");
      let proveedorId: string | undefined;
      if (r.v.proveedor !== null) {
        proveedorId = proveedores.get(cuitDe(r.v.proveedor));
        if (!proveedorId) err(r.fila, `El proveedor con CUIT ${txt(r.v.proveedor)} no está en la hoja Proveedores.`);
      }
      if (!codigo || !descripcion || rep(r, codigo, "El código") || !cat || controlado === "error" || precio === "error" || (typeof precio === "number" && precio < 0) || activo === "error" || (r.v.proveedor !== null && !proveedorId)) continue;
      const ex = productos.get(norm(codigo));
      const data = {
        codigo, descripcion, unidadMedida: txt(r.v.unidad) || (ex ? undefined : "unidad"), categoriaId: cat.id, controlado: controlado ?? undefined, activo,
        ...(precio !== null ? { ultimoPrecio: precio, ultimaMoneda: "ARS" as const } : {}),
      };
      const p = ex ? await tx.producto.update({ where: { id: ex.id }, data }) : await tx.producto.create({ data: { ...data, unidadMedida: data.unidadMedida ?? "unidad" } });
      productos.set(norm(codigo), p);
      if (proveedorId) {
        const pp = { codigoProveedor: txt(r.v.codigoProveedor) || undefined, ...(precio !== null ? { ultimoPrecio: precio, fechaPrecio: new Date() } : {}) };
        await tx.productoProveedor.upsert({
          where: { productoId_proveedorId: { productoId: p.id, proveedorId } },
          update: pp, create: { productoId: p.id, proveedorId, ...pp },
        });
      }
      cuenta(!ex);
    }
  }

  // --- Stock inicial -------------------------------------------------------
  hoja = "Stock inicial";
  if (datos[hoja].length) {
    const ejecutor = usuarios.get(op.usuario.email.toLowerCase()) ?? primerAdmin;
    const vistos = new Map<string, number>();
    const niveles = new Map<string, { sedeId: string; productoId: string; minimo: number; puntoPedido: number; objetivo: number | null; fila: number }>();
    const catPorId = new Map([...categorias.values()].map((c) => [c.id, c]));
    for (const r of datos[hoja]) {
      const sedeId = sedeDe(r, "sede", true);
      const codigo = obligatorio(r, "producto", "Código de producto").toUpperCase();
      const prod = codigo ? productos.get(norm(codigo)) : undefined;
      if (codigo && !prod) err(r.fila, `El producto ${codigo} no está en la hoja Productos.`);
      const cantidad = numero(r.v.cantidad);
      if (r.v.cantidad === null) err(r.fila, "Falta «Cantidad contada».");
      else if (cantidad === "error" || cantidad === null || cantidad < 0) err(r.fila, `La cantidad «${txt(r.v.cantidad)}» no es válida.`);
      const lote = txt(r.v.lote);
      const venc = fechaCelda(r.v.vencimiento);
      if (venc === "error") err(r.fila, `El vencimiento «${txt(r.v.vencimiento)}» no es una fecha válida (dd/mm/aaaa).`);
      const nums = (["minimo", "puntoPedido", "objetivo"] as const).map((k) => numero(r.v[k]));
      if (nums.some((n) => n === "error" || (typeof n === "number" && n < 0))) err(r.fila, "Mínimo, punto de pedido y objetivo tienen que ser números positivos.");
      if (!sedeId || !prod || typeof cantidad !== "number" || cantidad < 0 || venc === "error" || nums.some((n) => n === "error")) continue;
      if (catPorId.get(prod.categoriaId)?.exigeLote && !lote) {
        err(r.fila, `${codigo} lleva control de lote: completá «Lote» y «Vencimiento».`);
        continue;
      }
      const k = `${sedeId}|${prod.id}|${norm(lote)}`;
      if (vistos.has(k)) {
        err(r.fila, `${codigo}${lote ? ` lote ${lote}` : ""} se repite para esa sede: también está en la fila ${vistos.get(k)}.`);
        continue;
      }
      vistos.set(k, r.fila);
      const [minimo, puntoPedido, objetivo] = nums as (number | null)[];
      if (minimo !== null || puntoPedido !== null || objetivo !== null) {
        const n = { sedeId, productoId: prod.id, minimo: minimo ?? 0, puntoPedido: puntoPedido ?? minimo ?? 0, objetivo, fila: r.fila };
        if (n.puntoPedido < n.minimo) err(r.fila, "El punto de pedido tiene que ser mayor o igual al mínimo.");
        else if (n.objetivo !== null && n.objetivo < n.puntoPedido) err(r.fila, "El stock objetivo tiene que ser mayor o igual al punto de pedido.");
        else niveles.set(`${sedeId}|${prod.id}`, n);
      }
      let loteId: string | null = null;
      if (lote) {
        const ex = await tx.lote.findUnique({ where: { productoId_numero: { productoId: prod.id, numero: lote } } });
        if (ex) loteId = ex.id;
        else if (!venc) {
          err(r.fila, `Lote ${lote}: falta el vencimiento.`);
          continue;
        } else loteId = (await tx.lote.create({ data: { productoId: prod.id, numero: lote, vencimiento: venc } })).id;
      }
      if (!ejecutor) continue; // sin administrador: ya hay un error en Usuarios
      const sl = await tx.stockLote.findFirst({ where: { sedeId, productoId: prod.id, loteId } });
      const dif = cantidad - (sl ? Number(sl.cantidad) : 0);
      if (Math.abs(dif) > 1e-9)
        await mover(tx, { sedeId, productoId: prod.id, loteId, cantidad: dif, tipo: "INVENTARIO_INICIAL", usuarioId: ejecutor, motivo: "Carga inicial desde planilla" });
      cuenta(!sl);
    }
    for (const n of niveles.values())
      await tx.stockProducto.upsert({
        where: { sedeId_productoId: { sedeId: n.sedeId, productoId: n.productoId } },
        update: { minimo: n.minimo, puntoPedido: n.puntoPedido, objetivo: n.objetivo },
        create: { sedeId: n.sedeId, productoId: n.productoId, minimo: n.minimo, puntoPedido: n.puntoPedido, objetivo: n.objetivo },
      });
  }

  const filas = Object.values(datos).reduce((a, f) => a + f.length, 0);
  if (!errores.length) {
    const quien = usuarios.get(op.usuario.email.toLowerCase()) ?? primerAdmin;
    await auditar(tx, {
      entidad: "Importacion", entidadId: "planilla", usuarioId: quien ?? null,
      accion: op.reemplazar ? "Borró los datos de ejemplo e importó la planilla de carga" : "Importó la planilla de carga",
      detalle: { resumen, ejecutadoPor: `${op.usuario.nombre} <${op.usuario.email}>` },
    });
  }
  return { errores, avisos, resumen, aplicado: true, reemplazo: op.reemplazar, filas };
}
