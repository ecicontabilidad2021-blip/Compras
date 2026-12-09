// Datos de ejemplo: sedes de Mendoza, flota, usuarios por rol, catálogo, proveedores ficticios
// y solicitudes en distintos estados generadas con las mismas reglas de negocio de la app.
// Todos los nombres, CUIT y patentes son inventados. Contraseña de todos los usuarios: compras123
process.env.SEED = "1";

import { PrismaClient, type Rol } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PARAMETROS_DEFAULT } from "../src/lib/parametros";
import { CATEGORIAS_ESTANDAR } from "../src/lib/categoriasEstandar";
import type { UsuarioSesion } from "../src/lib/permisos";
import { guardarSolicitud, enviarSolicitud, decidirAprobacion, aprobadoresDe, type ItemInput } from "../src/lib/solicitudes";
import { pedirCotizaciones, cargarCotizacion, adjudicar, emitirOC, compraDirectaCritica, marcarOCEnviada } from "../src/lib/compras";
import { registrarRecepcion, validarRecepcion } from "../src/lib/recepcion";
import { cargarFactura, registrarPago, tipoEsperado } from "../src/lib/facturacion";
import { ajustarRecuento, configurarNiveles, registrarEgreso, transferir } from "../src/lib/stock";

const prisma = new PrismaClient();

function cuit(prefijo: string, dni: string): string {
  const base = prefijo + dni.padStart(8, "0");
  const m = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = m.reduce((a, w, i) => a + w * Number(base[i]), 0);
  let dv = 11 - (sum % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  return base + dv;
}

const enDias = (d: number) => new Date(Date.now() + d * 86_400_000);

const DIA_MS = 86_400_000;

async function main() {
  console.log("Limpiando base...");
  await prisma.$executeRawUnsafe(`
    TRUNCATE "RecepcionItem","Recepcion","Lote","OrdenCompraItem","OrdenCompra","CotizacionItem","Cotizacion",
    "Aprobacion","SolicitudItem","Solicitud","ReglaAprobacion","ProductoProveedor","Producto","EvaluacionProveedor",
    "DocumentoProveedor","ContactoProveedor","Proveedor","_ProveedorCategorias","Categoria","CentroCosto","Area",
    "UsuarioRol","Notificacion","Comentario","EventoAuditoria","Adjunto","Usuario","UnidadMovil","Sede",
    "Secuencia","TipoCambio","Parametro","MovimientoStock","StockLote","StockProducto",
    "Pago","DiferenciaControl","FacturaItem","Factura" CASCADE`);

  // --- Parámetros y tipo de cambio ---------------------------------------
  for (const [clave, p] of Object.entries(PARAMETROS_DEFAULT)) await prisma.parametro.create({ data: { clave, valor: p.valor, descripcion: p.descripcion } });
  await prisma.tipoCambio.create({ data: { fecha: enDias(-1), valor: 1450, fuente: "BNA vendedor (valor de ejemplo)" } });

  // --- Sedes y flota -------------------------------------------------------
  const sedesData = [
    { key: "central", nombre: "Casa Central", tipo: "CENTRAL", direccion: "Av. San Martín 1200, Ciudad de Mendoza" },
    { key: "godoy", nombre: "Base Godoy Cruz", tipo: "BASE", direccion: "Perito Moreno 450, Godoy Cruz" },
    { key: "guaymallen", nombre: "Base Guaymallén", tipo: "BASE", direccion: "Bandera de los Andes 3100, Guaymallén" },
    { key: "lasheras", nombre: "Base Las Heras", tipo: "BASE", direccion: "San Miguel 1800, Las Heras" },
    { key: "lujan", nombre: "Base Luján de Cuyo", tipo: "BASE", direccion: "Roque Sáenz Peña 900, Luján de Cuyo" },
    { key: "maipu", nombre: "Base Maipú", tipo: "BASE", direccion: "Ozamis 650, Maipú" },
  ] as const;
  const sede: Record<string, string> = {};
  for (const s of sedesData) sede[s.key] = (await prisma.sede.create({ data: { nombre: s.nombre, tipo: s.tipo, direccion: s.direccion } })).id;

  const unidadesData = [
    ["UTIM 01", "AE123KD", "UTIM", "central"], ["UTIM 02", "AE456LM", "UTIM", "godoy"], ["UTIM 03", "AF012PQ", "UTIM", "guaymallen"],
    ["UTIM 04", "AF345RS", "UTIM", "lasheras"], ["UTIM 05", "AG678TU", "UTIM", "lujan"], ["UTIM 06", "AG901VW", "UTIM", "maipu"],
    ["UCM 01", "AD234XY", "UCM", "central"], ["UCM 02", "AD567ZA", "UCM", "godoy"],
    ["UMA 01", "AC890BC", "UMA", "central"], ["UMA 02", "AE111DE", "UMA", "guaymallen"],
  ] as const;
  const unidad: Record<string, string> = {};
  for (const [codigo, dominio, tipo, s] of unidadesData)
    unidad[codigo] = (await prisma.unidadMovil.create({ data: { codigo, dominio, tipo, sedeId: sede[s] } })).id;
  await prisma.unidadMovil.update({ where: { id: unidad["UTIM 03"] }, data: { estado: "FUERA_DE_SERVICIO" } });

  // --- Usuarios ------------------------------------------------------------
  const hash = await bcrypt.hash("compras123", 10);
  const usuariosData: { key: string; nombre: string; email: string; cargo: string; roles: [Rol, string | null][] }[] = [
    { key: "admin", nombre: "Admin Sistema", email: "admin@eci.test", cargo: "Administrador del sistema", roles: [["ADMIN", null]] },
    { key: "compras", nombre: "Carolina Pereyra", email: "compras@eci.test", cargo: "Responsable de compras", roles: [["COMPRAS", null], ["JEFE_AREA", "central"]] },
    { key: "farmacia", nombre: "Pablo Quiroga", email: "farmacia@eci.test", cargo: "Encargado de farmacia", roles: [["JEFE_AREA", "central"], ["DEPOSITO", "central"]] },
    { key: "deposito", nombre: "Sofía Videla", email: "deposito@eci.test", cargo: "Auxiliar de farmacia y depósito", roles: [["DEPOSITO", "central"]] },
    { key: "coordmed", nombre: "Dra. Laura Giménez", email: "coordinacion.medica@eci.test", cargo: "Coordinadora médica", roles: [["JEFE_AREA", null]] },
    { key: "flota", nombre: "Diego Ferreyra", email: "flota@eci.test", cargo: "Jefe de flota", roles: [["JEFE_AREA", null]] },
    { key: "jefeops", nombre: "Martín Sosa", email: "jefe.operaciones@eci.test", cargo: "Jefe de operaciones", roles: [["JEFE_AREA", null]] },
    { key: "godoy", nombre: "Lucas Moyano", email: "base.godoycruz@eci.test", cargo: "Jefe de base Godoy Cruz", roles: [["JEFE_AREA", "godoy"], ["DEPOSITO", "godoy"]] },
    { key: "guaymallen", nombre: "Valeria Ortiz", email: "base.guaymallen@eci.test", cargo: "Jefa de base Guaymallén", roles: [["JEFE_AREA", "guaymallen"], ["DEPOSITO", "guaymallen"]] },
    { key: "lasheras", nombre: "Gustavo Funes", email: "base.lasheras@eci.test", cargo: "Jefe de base Las Heras", roles: [["JEFE_AREA", "lasheras"], ["DEPOSITO", "lasheras"]] },
    { key: "gerops", nombre: "Ricardo Lucero", email: "gerencia.operaciones@eci.test", cargo: "Gerente de operaciones", roles: [["GERENTE_OPERACIONES", null]] },
    { key: "gaf", nombre: "Lic. Andrea Torres", email: "gaf@eci.test", cargo: "Gerente de administración y finanzas", roles: [["GERENTE_AF", null], ["JEFE_AREA", null]] },
    { key: "direccion", nombre: "Dr. Jorge Castillo", email: "direccion@eci.test", cargo: "Director", roles: [["DIRECCION", null]] },
    { key: "tesoreria", nombre: "Mariela Aguirre", email: "tesoreria@eci.test", cargo: "Tesorería", roles: [["TESORERIA", null]] },
  ];
  const user: Record<string, string> = {};
  for (const u of usuariosData) {
    const created = await prisma.usuario.create({
      data: {
        nombre: u.nombre, email: u.email, cargo: u.cargo, passwordHash: hash,
        roles: { create: u.roles.map(([rol, s]) => ({ rol, sedeId: s ? sede[s] : null })) },
      },
    });
    user[u.key] = created.id;
  }
  const ses = async (key: string): Promise<UsuarioSesion> => {
    const u = await prisma.usuario.findUniqueOrThrow({ where: { id: user[key] }, include: { roles: true } });
    return { id: u.id, nombre: u.nombre, email: u.email, cargo: u.cargo, roles: u.roles.map((r) => ({ rol: r.rol, sedeId: r.sedeId })) };
  };

  // --- Áreas, sectores y centros de costo ----------------------------------
  // Áreas: [nombre, jefe, gerencia de la que depende, sectores [nombre, jefe]]. Los sectores usan la gerencia de su área
  // y, si no tienen jefe, aprueba el jefe del área.
  const areasData: [string, string | null, Rol, [string, string | null][]][] = [
    ["Operaciones", "jefeops", "GERENTE_OPERACIONES", [["Farmacia", "coordmed"], ["Movilidad", "flota"], ["Logística", null], ["Operativa", null], ["Sala de Radio", null]]],
    ["Administración", "gaf", "GERENTE_AF", [["Contabilidad", null], ["Cobranzas", null], ["Tesorería", null], ["Compras", null], ["CAC", null]]],
    ["Recursos Humanos", null, "DIRECCION", []],
    ["Calidad", null, "DIRECCION", []],
    ["Comercial", null, "DIRECCION", [["Ventas", null], ["Ventas Corporativas", null], ["Licitaciones", null]]],
    ["Dirección Médica", "coordmed", "DIRECCION", []],
    ["Gerencia General", null, "DIRECCION", []],
  ];
  const area: Record<string, string> = {};
  for (const [nombre, jefe, gerencia, sectores] of areasData) {
    const padreId = (area[nombre] = (await prisma.area.create({ data: { nombre, jefeId: jefe ? user[jefe] : null, gerencia } })).id);
    for (const [s, j] of sectores) area[s] = (await prisma.area.create({ data: { nombre: s, padreId, jefeId: j ? user[j] : null, gerencia } })).id;
  }
  // Cada centro de costo se vincula a un sector (o a un área sin sectores).
  const ccData = [
    ["CC-100", "Operativa – Casa Central", "Operativa", "central"],
    ["CC-101", "Operativa – Base Godoy Cruz", "Operativa", "godoy"],
    ["CC-102", "Operativa – Base Guaymallén", "Operativa", "guaymallen"],
    ["CC-103", "Operativa – Base Las Heras", "Operativa", "lasheras"],
    ["CC-104", "Operativa – Base Luján de Cuyo", "Operativa", "lujan"],
    ["CC-105", "Operativa – Base Maipú", "Operativa", "maipu"],
    ["CC-110", "Sala de Radio", "Sala de Radio", "central"],
    ["CC-120", "Logística y depósito", "Logística", "central"],
    ["CC-200", "Farmacia central", "Farmacia", null],
    ["CC-300", "Flota y mantenimiento", "Movilidad", null],
    ["CC-400", "Administración y contabilidad", "Contabilidad", null],
    ["CC-410", "Compras", "Compras", null],
    ["CC-420", "Atención al cliente (CAC)", "CAC", null],
    ["CC-500", "Compra de equipos biomédicos", "Dirección Médica", null],
    ["CC-600", "Recursos Humanos", "Recursos Humanos", null],
    ["CC-700", "Calidad", "Calidad", null],
    ["CC-800", "Ventas", "Ventas", null],
  ] as const;
  const cc: Record<string, string> = {};
  // Responsable (gestor del costo) de cada centro: aprueba todas sus solicitudes después del jefe de área.
  const responsableCC: Record<string, string> = {
    "CC-100": "jefeops", "CC-101": "godoy", "CC-102": "guaymallen", "CC-103": "lasheras", "CC-104": "jefeops", "CC-105": "jefeops",
    "CC-110": "jefeops", "CC-120": "jefeops", "CC-200": "coordmed", "CC-300": "flota", "CC-400": "gaf", "CC-410": "compras", "CC-420": "gaf", "CC-500": "coordmed",
  };
  for (const [codigo, nombre, a, s] of ccData)
    cc[codigo] = (await prisma.centroCosto.create({ data: { codigo, nombre, areaId: area[a], sedeId: s ? sede[s] : null, responsableId: user[responsableCC[codigo]] } })).id;

  // --- Categorías ----------------------------------------------------------
  const cat: Record<string, string> = {};
  for (const g of CATEGORIAS_ESTANDAR) {
    const grupo = await prisma.categoria.create({ data: { nombre: g.nombre } });
    for (const c of g.subcategorias)
      cat[c.nombre] = (await prisma.categoria.create({
        data: { nombre: c.nombre, padreId: grupo.id, esCritica: !!c.critica, exigeLote: !!c.lote, esServicio: !!c.servicio },
      })).id;
  }

  // --- Reglas de aprobación (jefe de área y responsable del centro de costo siempre + escalamiento por monto) ---
  await prisma.reglaAprobacion.createMany({
    data: [
      { nombre: "Jefe de área", nivel: 1, montoDesde: 0, montoHasta: null, roles: ["JEFE_AREA"] },
      { id: "regla_responsable_cc", nombre: "Responsable del centro de costo", nivel: 2, montoDesde: 0, montoHasta: null, roles: ["RESPONSABLE_CC"], activa: false },
      { nombre: "Gerencia del área", nivel: 3, montoDesde: 500000, montoHasta: null, roles: ["GERENTE_OPERACIONES"] },
      { nombre: "Dirección o gerencia de administración y finanzas", nivel: 4, montoDesde: 2000000, montoHasta: null, roles: ["DIRECCION", "GERENTE_AF"] },
    ],
  });

  // --- Productos -------------------------------------------------------------
  type P = [codigo: string, descripcion: string, um: string, categoria: string, precio: number, controlado?: "PSICOTROPICO" | "ESTUPEFACIENTE"];
  const productosData: P[] = [
    ["MED-001", "Adrenalina 1 mg/ml ampolla x 1 ml", "ampolla", "Medicamentos", 1850],
    ["MED-002", "Amiodarona 150 mg/3 ml ampolla", "ampolla", "Medicamentos", 2900],
    ["MED-003", "Atropina 1 mg/ml ampolla", "ampolla", "Medicamentos", 1400],
    ["MED-004", "Furosemida 20 mg/2 ml ampolla", "ampolla", "Medicamentos", 950],
    ["MED-005", "Salbutamol aerosol 100 mcg x 200 dosis", "unidad", "Medicamentos", 7800],
    ["MED-006", "Solución fisiológica 0,9 % sachet 500 ml", "sachet", "Medicamentos", 1350],
    ["MED-007", "Ringer lactato sachet 500 ml", "sachet", "Medicamentos", 1600],
    ["MED-008", "Dextrosa 5 % sachet 500 ml", "sachet", "Medicamentos", 1500],
    ["MED-009", "Midazolam 15 mg/3 ml ampolla", "ampolla", "Medicamentos", 3200, "PSICOTROPICO"],
    ["MED-010", "Diazepam 10 mg/2 ml ampolla", "ampolla", "Medicamentos", 1900, "PSICOTROPICO"],
    ["MED-011", "Morfina clorhidrato 10 mg/ml ampolla", "ampolla", "Medicamentos", 4100, "ESTUPEFACIENTE"],
    ["MED-012", "Fentanilo 0,05 mg/ml ampolla x 5 ml", "ampolla", "Medicamentos", 5600, "ESTUPEFACIENTE"],
    ["DES-001", "Guantes de nitrilo talle M caja x 100", "caja", "Descartables y materiales", 9800],
    ["DES-002", "Jeringa descartable 10 ml con aguja 21G", "unidad", "Descartables y materiales", 210],
    ["DES-003", "Catéter intravenoso 18G", "unidad", "Descartables y materiales", 620],
    ["DES-004", "Catéter intravenoso 20G", "unidad", "Descartables y materiales", 620],
    ["DES-005", "Equipo de venoclisis macrogotero", "unidad", "Descartables y materiales", 780],
    ["DES-006", "Máscara de oxígeno con reservorio adulto", "unidad", "Descartables y materiales", 2400],
    ["DES-007", "Tubo endotraqueal con balón 7,5", "unidad", "Descartables y materiales", 3100],
    ["DES-008", "Electrodos ECG adulto bolsa x 50", "bolsa", "Baterías, electrodos y accesorios", 6900],
    ["DES-009", "Gasas estériles 10x10 sobre x 10", "sobre", "Descartables y materiales", 450],
    ["DES-010", "Collar cervical adulto regulable", "unidad", "Descartables y materiales", 14500],
    ["OXI-001", "Recarga oxígeno medicinal tubo 1 m³", "recarga", "Oxígeno medicinal", 18000],
    ["OXI-002", "Recarga oxígeno medicinal tubo 6 m³", "recarga", "Oxígeno medicinal", 62000],
    ["BIO-001", "Desfibrilador externo automático (DEA)", "unidad", "Compra de equipos biomédicos", 2950000],
    ["BIO-002", "Monitor multiparamétrico de transporte", "unidad", "Compra de equipos biomédicos", 4800000],
    ["BIO-003", "Respirador de transporte", "unidad", "Compra de equipos biomédicos", 9500000],
    ["BIO-004", "Oxímetro de pulso de dedo", "unidad", "Compra de equipos biomédicos", 38000],
    ["FLO-001", "Cubierta 225/75 R16 carga reforzada", "unidad", "Neumáticos", 265000],
    ["FLO-002", "Pastillas de freno delanteras furgón", "juego", "Mantenimiento y repuestos de unidades", 98000],
    ["FLO-003", "Aceite 15W40 bidón 4 l", "bidón", "Combustible y lubricantes", 42000],
    ["FLO-004", "Service de 10.000 km furgón", "servicio", "Mantenimiento y repuestos de unidades", 310000],
    ["COM-001", "Gasoil grado 3", "litro", "Combustible y lubricantes", 1520],
    ["UNI-001", "Ambo azul marino talle M", "unidad", "Uniformes", 32000],
    ["UNI-002", "Campera reflectiva alta visibilidad", "unidad", "Uniformes", 89000],
    ["OFI-001", "Resma papel A4 75 g", "resma", "Librería y cafetería", 7900],
    ["OFI-002", "Tóner compatible 85A", "unidad", "Librería y cafetería", 24000],
    ["SER-001", "Mantenimiento preventivo de desfibrilador", "servicio", "Mantenimiento y calibración de equipos", 180000],
    ["SER-002", "Calibración de monitor multiparamétrico", "servicio", "Mantenimiento y calibración de equipos", 150000],
  ];
  const prod: Record<string, { id: string; descripcion: string; um: string; precio: number }> = {};
  for (const [codigo, descripcion, um, c, precio, controlado] of productosData) {
    const p = await prisma.producto.create({
      data: { codigo, descripcion, unidadMedida: um, categoriaId: cat[c], ultimoPrecio: precio, ultimaMoneda: "ARS", controlado: controlado ?? "NO" },
    });
    prod[codigo] = { id: p.id, descripcion, um, precio };
  }

  // --- Proveedores (ficticios) ------------------------------------------------
  type Prov = { key: string; razon: string; dni: string; tipo: "30" | "33" | "20"; iva: "RESPONSABLE_INSCRIPTO" | "MONOTRIBUTO"; estado: "APROBADO" | "POTENCIAL" | "SUSPENDIDO"; farmacia?: boolean; cats: string[]; email: string; cond: string; loc: string; docs: [string, number | null][] };
  let evaluacionesViejas = 0;
  const provData: Prov[] = [
    { key: "andina", razon: "Droguería Andina del Cuyo S.A.", dni: "71234561", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Medicamentos", "Descartables y materiales"], email: "ventas@drogueria-andina.test", cond: "30 días fecha factura", loc: "Godoy Cruz", docs: [["Habilitación ANMAT", 420], ["Seguro de responsabilidad civil", 45]] },
    { key: "dimemsa", razon: "Distribuidora Médica Mendoza S.R.L.", dni: "71555442", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Descartables y materiales", "Medicamentos"], email: "pedidos@dimemsa.test", cond: "15 días fecha factura", loc: "Ciudad de Mendoza", docs: [["Habilitación ANMAT", 25], ["Constancia de inscripción AFIP", null]] },
    { key: "farmacia", razon: "Farmacia San Martín Centro S.C.S.", dni: "71888123", tipo: "33", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", farmacia: true, cats: ["Medicamentos"], email: "compras@farmaciasanmartin.test", cond: "Contado", loc: "Ciudad de Mendoza", docs: [["Habilitación Ministerio de Salud Mendoza", 300]] },
    { key: "oxicuyo", razon: "Oxígeno Cuyo S.A.", dni: "70999311", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Oxígeno medicinal"], email: "atencion@oxigenocuyo.test", cond: "30 días fecha factura", loc: "Las Heras", docs: [["Habilitación ANMAT gases medicinales", -10], ["Certificado de calidad de producto", 180]] },
    { key: "biomed", razon: "BioMed Electromedicina S.A.", dni: "71444777", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Compra de equipos biomédicos", "Mantenimiento y calibración de equipos"], email: "comercial@biomed-electro.test", cond: "50 % anticipo, saldo a 30 días", loc: "Ciudad de Mendoza", docs: [["Habilitación ANMAT productos médicos", 200]] },
    { key: "cardiotec", razon: "Cardiotec Equipamiento Médico S.R.L.", dni: "71666001", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Compra de equipos biomédicos"], email: "ventas@cardiotec.test", cond: "30 días fecha factura", loc: "Córdoba", docs: [["Habilitación ANMAT productos médicos", 90]] },
    { key: "neumaticos", razon: "Neumáticos Los Andes S.R.L.", dni: "71222333", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Neumáticos"], email: "ventas@neumaticoslosandes.test", cond: "30 días fecha factura", loc: "Guaymallén", docs: [] },
    { key: "repuestos", razon: "Repuestos Furgones Mendoza S.A.", dni: "71333444", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Mantenimiento y repuestos de unidades"], email: "mostrador@repuestosfurgones.test", cond: "15 días fecha factura", loc: "Maipú", docs: [] },
    { key: "combustibles", razon: "Combustibles del Oeste S.A.", dni: "70888999", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Combustible y lubricantes"], email: "flotas@combustiblesoeste.test", cond: "Cuenta corriente quincenal", loc: "Luján de Cuyo", docs: [] },
    { key: "textil", razon: "Textil Sanitaria S.R.L.", dni: "71777888", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "APROBADO", cats: ["Uniformes"], email: "ventas@textilsanitaria.test", cond: "30 días fecha factura", loc: "Buenos Aires", docs: [] },
    { key: "libreria", razon: "Librería Comercial Godoy Cruz", dni: "28456789", tipo: "20", iva: "MONOTRIBUTO", estado: "APROBADO", cats: ["Librería y cafetería"], email: "libreriagc@correo.test", cond: "Contado", loc: "Godoy Cruz", docs: [] },
    { key: "sbi", razon: "Servicios Biomédicos Integrales S.A.S.", dni: "71999000", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "POTENCIAL", cats: ["Mantenimiento y calibración de equipos", "Compra de equipos biomédicos"], email: "contacto@sbi-biomedicos.test", cond: "30 días fecha factura", loc: "San Juan", docs: [["Habilitación ANMAT productos médicos", 365]] },
    { key: "medsur", razon: "MedSur Insumos S.R.L.", dni: "71000111", tipo: "30", iva: "RESPONSABLE_INSCRIPTO", estado: "SUSPENDIDO", cats: ["Descartables y materiales"], email: "ventas@medsur.test", cond: "30 días fecha factura", loc: "San Rafael", docs: [["Habilitación ANMAT", -40]] },
  ];
  const prov: Record<string, string> = {};
  for (const p of provData) {
    const created = await prisma.proveedor.create({
      data: {
        razonSocial: p.razon, cuit: cuit(p.tipo, p.dni), condicionIva: p.iva, estado: p.estado, esFarmacia: !!p.farmacia,
        emailOC: p.email, condicionPago: p.cond, localidad: p.loc, domicilio: "Domicilio de ejemplo 123",
        telefono: "261 400-0000",
        categorias: { connect: p.cats.map((c) => ({ id: cat[c] })) },
        contactos: { create: [{ nombre: "Contacto comercial", cargo: "Ventas", email: p.email, telefono: "261 400-0000" }] },
        documentos: { create: p.docs.map(([tipo, dias]) => ({ tipo, numero: `N° ${Math.floor(1000 + Math.random() * 9000)}`, venceEl: dias === null ? null : enDias(dias) })) },
      },
    });
    prov[p.key] = created.id;
    // Evaluaciones RI-12: inicial al alta y desempeño semestral. Dos aprobados sin la del último semestre, para ver la alerta.
    const idx = Object.keys(prov).length - 1;
    const anioAlta = [2009, 2015, 2018, 2003, 2020, 2022, 2018, 2012, 2010, 2019, 2023, 2026, 2021][idx] ?? 2020;
    const critico = p.cats.some((c) => ["Medicamentos", "Descartables y materiales", "Oxígeno medicinal", "Compra de equipos biomédicos", "Mantenimiento y repuestos de unidades", "Neumáticos", "Combustible y lubricantes", "Mantenimiento y calibración de equipos"].includes(c));
    await prisma.proveedor.update({ where: { id: created.id }, data: { anioAlta, esCritico: critico } });
    if (p.estado !== "POTENCIAL") {
      const ant = Math.floor((2026 - anioAlta) / 5);
      const ini = { antiguedad: ant, sgc: idx % 3 === 0 ? 2 : idx % 3 === 1 ? 1 : 0, calidad: 3, disponibilidad: 1, precio: 2, condicionesPago: 2 + (idx % 2), actitud: 3, rapidez: 2, entrega: idx % 4 === 0 ? 0 : 2, experiencia: 2, instalaciones: 2, referencias: 3 };
      const P = Object.values(ini).reduce((x, y) => x + y, 0);
      await prisma.evaluacionProveedor.create({
        data: { proveedorId: created.id, tipo: "INICIAL", periodo: `${Math.max(anioAlta, 2020)}-S1`, fecha: new Date(`${Math.max(anioAlta, 2020)}-03-15T12:00:00-03:00`), criterios: ini, total: P, calificacion: P >= 30 ? "EXCELENTE" : P >= 15 ? "APTO" : P >= 10 ? "APTO_SEGUIMIENTO" : "NO_APTO", requiereVisita: false, comite: "Torres, Pereyra, Quiroga" },
      });
      const susp = p.estado === "SUSPENDIDO";
      const semestres: [string, Record<string, number>][] = [
        ["2025-S1", susp ? { calidad: 1, precio: 1, condicionesPago: 1, actitud: 1 } : { calidad: 2, precio: 1 + (idx % 2), condicionesPago: 2, actitud: 1 + (idx % 2) }],
        ["2025-S2", susp ? { calidad: 0, precio: 1, condicionesPago: 1, actitud: 1 } : { calidad: 2, precio: 2, condicionesPago: 1 + ((idx + 1) % 2), actitud: 2 }],
      ];
      const vieja = p.estado === "APROBADO" && evaluacionesViejas++ < 2;
      if (!vieja && !susp) semestres.push(["2026-S1", { calidad: idx % 5 === 0 ? 1 : 2, precio: 2, condicionesPago: 2, actitud: idx % 3 === 0 ? 1 : 2 }]);
      for (const [periodo, c] of semestres) {
        const t = Object.values(c).reduce((x, y) => x + y, 0);
        await prisma.evaluacionProveedor.create({
          data: {
            proveedorId: created.id, tipo: "DESEMPENO", periodo, fecha: new Date(`${periodo.slice(0, 4)}-${periodo.endsWith("1") ? "07-10" : "12-18"}T12:00:00-03:00`),
            criterios: c, total: t, calificacion: t >= 7 ? "EXCELENTE" : t >= 5 ? "APTO" : "NO_APTO", resultado: p.estado, comite: "Torres, Pereyra, Quiroga",
            observaciones: susp && periodo === "2025-S2" ? "Entregas con vencimientos cortos y habilitación vencida." : null,
          },
        });
      }
    }
  }

  // --- Solicitudes de ejemplo, con las reglas reales -------------------------
  const it = (codigo: string, cantidad: number): ItemInput => ({
    productoId: prod[codigo].id, descripcion: prod[codigo].descripcion, cantidad, unidadMedida: prod[codigo].um,
    precioEstimado: prod[codigo].precio, moneda: "ARS",
  });
  // Ítem genérico: producto o servicio sin código en el catálogo.
  const gen = (descripcion: string, categoria: string, cantidad: number, unidadMedida: string, precioEstimado: number, detalle?: string): ItemInput => ({
    productoId: null, categoriaId: cat[categoria], descripcion, detalle, cantidad, unidadMedida, precioEstimado, moneda: "ARS",
  });
  const base = { origen: "PROGRAMADA" as const, fechaNecesaria: enDias(10) };
  const S = {
    farmacia: await ses("farmacia"), godoy: await ses("godoy"), guaymallen: await ses("guaymallen"), lasheras: await ses("lasheras"),
    flota: await ses("flota"), coordmed: await ses("coordmed"), jefeops: await ses("jefeops"), gerops: await ses("gerops"),
    gaf: await ses("gaf"), direccion: await ses("direccion"), compras: await ses("compras"), deposito: await ses("deposito"),
    tesoreria: await ses("tesoreria"),
  };
  const pendiente = async (solicitudId: string) =>
    (await prisma.aprobacion.findFirstOrThrow({ where: { solicitudId, decision: "PENDIENTE" }, orderBy: { nivel: "asc" } })).id;
  const sesPorId = async (id: string) => ses(Object.keys(user).find((k) => user[k] === id)!);
  /** Aprueba todos los niveles pendientes con quien corresponde a cada uno (comentario en el último). */
  const aprobarTodo = async (solicitudId: string, comentario = "") => {
    for (;;) {
      const sol = await prisma.solicitud.findUniqueOrThrow({ where: { id: solicitudId } });
      const a = await prisma.aprobacion.findFirst({ where: { solicitudId, decision: "PENDIENTE", esPosterior: false }, orderBy: { nivel: "asc" } });
      if (!a || sol.estado !== "EN_APROBACION") return;
      const ids = await aprobadoresDe(prisma, a, sol.solicitanteId);
      const quedan = await prisma.aprobacion.count({ where: { solicitudId, decision: "PENDIENTE", esPosterior: false } });
      await decidirAprobacion(await sesPorId(ids[0]), a.id, "APROBADA", quedan === 1 ? comentario : "");
    }
  };

  console.log("Generando solicitudes de ejemplo...");

  // 1. Borrador de la base Las Heras
  await guardarSolicitud(S.lasheras, {
    ...base, sedeId: sede.lasheras, areaId: area.Operativa, centroCostoId: cc["CC-103"], prioridad: "NORMAL",
    justificacion: "Reposición mensual de descartables de la base.", items: [it("DES-001", 6), it("DES-009", 40), gen("Reparación de pérdida en canilla del office de la base", "Mantenimiento edilicio", 1, "servicio", 45000, "Canilla monocomando de la mesada; incluye cambio de flexibles si hace falta.")],
  });

  // 2. En aprobación, nivel 1 (jefe de operaciones)
  const s2 = await guardarSolicitud(S.godoy, {
    ...base, sedeId: sede.godoy, unidadId: unidad["UTIM 02"], areaId: area.Operativa, centroCostoId: cc["CC-101"], prioridad: "NORMAL",
    justificacion: "Reposición de caja de medicamentos de UTIM 02.", items: [it("MED-001", 30), it("MED-006", 60), it("DES-003", 50)],
  });
  await enviarSolicitud(S.godoy, s2);

  // 3. Urgente en aprobación nivel 2 (gerente de operaciones): uniformes > $500.000
  const s3 = await guardarSolicitud(S.guaymallen, {
    ...base, sedeId: sede.guaymallen, areaId: area.Operativa, centroCostoId: cc["CC-102"], prioridad: "URGENTE", origen: "NECESIDAD_ACTUAL",
    justificacion: "Ingresan 4 enfermeros nuevos y faltan camperas reflectivas para la guardia nocturna.", items: [it("UNI-002", 8), it("UNI-001", 8)],
  });
  await enviarSolicitud(S.guaymallen, s3);
  await decidirAprobacion(S.jefeops, await pendiente(s3), "APROBADA", "");

  // 4. Observada por la coordinadora médica
  const s4 = await guardarSolicitud(S.farmacia, {
    ...base, sedeId: sede.central, areaId: area.Farmacia, centroCostoId: cc["CC-200"], prioridad: "NORMAL",
    justificacion: "Stock de oxímetros.", items: [it("BIO-004", 10)],
  });
  await enviarSolicitud(S.farmacia, s4);
  await decidirAprobacion(S.coordmed, await pendiente(s4), "OBSERVADA", "¿Para qué bases son? Indicá cuántos por unidad.");

  // 5. Aprobada, lista para cotizar (respirador > $2.000.000: jefe de área + dirección)
  const s5 = await guardarSolicitud(S.coordmed, {
    ...base, sedeId: sede.central, areaId: area["Dirección Médica"], centroCostoId: cc["CC-500"], prioridad: "NORMAL",
    justificacion: "Renovación del respirador de transporte de UTIM 01 (equipo con 9 años de uso).", items: [it("BIO-003", 1)],
  });
  await enviarSolicitud(S.coordmed, s5);
  // La coordinadora es jefa de su área: el nivel 1 lo toma el gerente de operaciones.
  await aprobarTodo(s5, "Prioridad para el primer trimestre.");

  // 6. En cotización con 2 cotizaciones cargadas (descartables > $500.000)
  const s6 = await guardarSolicitud(S.farmacia, {
    ...base, sedeId: sede.central, areaId: area.Farmacia, centroCostoId: cc["CC-200"], prioridad: "NORMAL",
    justificacion: "Compra trimestral de descartables para farmacia central.", items: [it("DES-001", 40), it("DES-002", 1000), it("DES-005", 300)],
  });
  await enviarSolicitud(S.farmacia, s6);
  await aprobarTodo(s6);
  await pedirCotizaciones(S.compras, s6, [prov.andina, prov.dimemsa], false);
  const cots6 = await prisma.cotizacion.findMany({ where: { solicitudId: s6 }, include: { items: { include: { solicitudItem: true } } } });
  for (const [i, c] of cots6.entries()) {
    const factor = i === 0 ? 0.97 : 1.04;
    await cargarCotizacion(S.compras, c.id, {
      moneda: "ARS", plazoEntregaDias: i === 0 ? 5 : 2, condicionPago: i === 0 ? "30 días fecha factura" : "15 días fecha factura", validezDias: 15,
      numeroProveedor: `P-${1000 + i}`,
      items: c.items.map((x) => ({ id: x.id, cantidad: Number(x.cantidad), alicuotaIva: 21, precioUnitario: Math.round(Number(x.solicitudItem.precioEstimado) * factor) })),
    });
  }

  // 7. OC emitida y enviada, esperando recepción (oxígeno)
  const s7 = await guardarSolicitud(S.farmacia, {
    ...base, sedeId: sede.central, areaId: area.Farmacia, centroCostoId: cc["CC-200"], prioridad: "NORMAL",
    justificacion: "Recarga semanal de tubos de oxígeno.", items: [it("OXI-001", 12), it("OXI-002", 4)],
  });
  await enviarSolicitud(S.farmacia, s7);
  await aprobarTodo(s7);
  await pedirCotizaciones(S.compras, s7, [prov.oxicuyo], false);
  const c7 = await prisma.cotizacion.findFirstOrThrow({ where: { solicitudId: s7 }, include: { items: { include: { solicitudItem: true } } } });
  await cargarCotizacion(S.compras, c7.id, {
    moneda: "ARS", plazoEntregaDias: 1, condicionPago: "30 días fecha factura", validezDias: 7, numeroProveedor: "OX-5521",
    items: c7.items.map((x) => ({ id: x.id, cantidad: Number(x.cantidad), alicuotaIva: 21, precioUnitario: Number(x.solicitudItem.precioEstimado) })),
  });
  await adjudicar(S.compras, c7.id, "");
  const oc7 = await emitirOC(S.compras, s7, "Entregar en farmacia central, de 8 a 16 h.");
  await marcarOCEnviada(S.compras, oc7.id);

  // 8. Recibida parcial (medicamentos con lote y vencimiento)
  const s8 = await guardarSolicitud(S.farmacia, {
    ...base, sedeId: sede.central, areaId: area.Farmacia, centroCostoId: cc["CC-200"], prioridad: "NORMAL",
    justificacion: "Reposición de medicamentos de emergencia.", items: [it("MED-002", 40), it("MED-003", 60), it("MED-004", 80)],
  });
  await enviarSolicitud(S.farmacia, s8);
  await aprobarTodo(s8);
  await pedirCotizaciones(S.compras, s8, [prov.andina, prov.farmacia], false);
  // Dos cotizaciones: la farmacia cotiza 9 % más caro (el dashboard lo muestra como ahorro por cotización).
  const cots8 = await prisma.cotizacion.findMany({ where: { solicitudId: s8 }, include: { items: { include: { solicitudItem: true } } } });
  for (const c of cots8) {
    const andina = c.proveedorId === prov.andina;
    await cargarCotizacion(S.compras, c.id, {
      moneda: "ARS", plazoEntregaDias: andina ? 3 : 2, condicionPago: andina ? "30 días fecha factura" : "Contado", validezDias: 10, numeroProveedor: andina ? "DA-88213" : "FSM-702",
      items: c.items.map((x) => ({ id: x.id, cantidad: Number(x.cantidad), alicuotaIva: 21, precioUnitario: Math.round(Number(x.solicitudItem.precioEstimado) * (andina ? 1 : 1.09)) })),
    });
  }
  const c8 = cots8.find((c) => c.proveedorId === prov.andina)!;
  await adjudicar(S.compras, c8.id, "");
  const oc8 = await emitirOC(S.compras, s8, null);
  const items8 = await prisma.ordenCompraItem.findMany({ where: { ordenId: oc8.id }, orderBy: { descripcion: "asc" } });
  await registrarRecepcion(S.farmacia, oc8.id, {
    numeroRemito: "0003-00045123", observaciones: "Falta la furosemida, el proveedor la entrega la semana próxima.",
    items: items8.map((x, i) => ({
      ordenItemId: x.id, cantidadRecibida: x.descripcion.startsWith("Furosemida") ? 0 : Number(x.cantidad) - (i === 0 ? 2 : 0),
      cantidadRechazada: i === 0 ? 2 : 0, motivoRechazo: i === 0 ? "2 ampollas rotas en el embalaje" : null,
      estadoProducto: "CONFORME", lote: x.descripcion.startsWith("Furosemida") ? null : `L${24000 + i}`, vencimiento: x.descripcion.startsWith("Furosemida") ? null : enDias(400 + i * 30),
    })),
  });

  // 9. Crítica: UTIM 03 fuera de servicio por cubiertas; compra directa con aprobación posterior pendiente
  const s9 = await guardarSolicitud(S.flota, {
    sedeId: sede.guaymallen, unidadId: unidad["UTIM 03"], areaId: area.Movilidad, centroCostoId: cc["CC-300"], prioridad: "CRITICA", origen: "NECESIDAD_ACTUAL",
    motivoCritico: "UTIM 03 fuera de servicio: dos cubiertas traseras con corte lateral tras el servicio de anoche.",
    justificacion: "Reemplazo inmediato de cubiertas traseras para volver a poner la unidad en servicio.", items: [it("FLO-001", 2)],
  });
  await enviarSolicitud(S.flota, s9);
  const it9 = await prisma.solicitudItem.findMany({ where: { solicitudId: s9 } });
  await compraDirectaCritica(S.compras, s9, prov.neumaticos, {
    moneda: "ARS", plazoEntregaDias: 0, condicionPago: "30 días fecha factura", validezDias: null, numeroProveedor: "NLA-3301",
    items: it9.map((x) => ({ id: x.id, cantidad: Number(x.cantidad), alicuotaIva: 21, precioUnitario: 279000 })),
  }, "Retira el jefe de flota en el local.");

  // 10. Controlados: recepción esperando la segunda validación
  const s10 = await guardarSolicitud(S.farmacia, {
    ...base, sedeId: sede.central, areaId: area.Farmacia, centroCostoId: cc["CC-200"], prioridad: "NORMAL",
    justificacion: "Reposición de psicofármacos para cajas de UTIM (con receta del director médico) y atropina.", items: [it("MED-009", 20), it("MED-011", 10), it("MED-003", 30)],
  });
  await prisma.adjunto.create({ data: { entidad: "Solicitud", entidadId: s10, nombre: "receta-psicofarmacos.pdf", ruta: "ejemplo/receta-psicofarmacos.pdf", tamano: 0, subidoPorId: user.farmacia } });
  await enviarSolicitud(S.farmacia, s10);
  await aprobarTodo(s10);
  await pedirCotizaciones(S.compras, s10, [prov.farmacia], false);
  const c10 = await prisma.cotizacion.findFirstOrThrow({ where: { solicitudId: s10 }, include: { items: { include: { solicitudItem: true } } } });
  await cargarCotizacion(S.compras, c10.id, {
    moneda: "ARS", plazoEntregaDias: 1, condicionPago: "Contado", validezDias: 5, numeroProveedor: "FSM-771",
    // La atropina (MED-003) ya se compró en la solicitud 8: acá viene 8 % más cara (variación de precios del dashboard).
    items: c10.items.map((x) => ({ id: x.id, cantidad: Number(x.cantidad), alicuotaIva: 0, precioUnitario: Math.round(Number(x.solicitudItem.precioEstimado) * (x.solicitudItem.productoId === prod["MED-003"].id ? 1.08 : 1)) })),
  });
  await adjudicar(S.compras, c10.id, "");
  const oc10 = await emitirOC(S.compras, s10, "Psicofármacos: entregar sólo al encargado de farmacia.");
  const items10 = await prisma.ordenCompraItem.findMany({ where: { ordenId: oc10.id } });
  await registrarRecepcion(S.farmacia, oc10.id, {
    numeroRemito: "0001-00012877", observaciones: null,
    items: items10.map((x, i) => ({
      ordenItemId: x.id, cantidadRecibida: Number(x.cantidad), cantidadRechazada: 0, motivoRechazo: null, estadoProducto: "CONFORME",
      lote: `PS${7700 + i}`, vencimiento: enDias(540),
    })),
  });

  // 11. Cerrada (artículos de oficina, recibida y cerrada)
  const s11 = await guardarSolicitud(S.gaf, {
    ...base, sedeId: sede.central, areaId: area.Contabilidad, centroCostoId: cc["CC-400"], prioridad: "NORMAL",
    justificacion: "Insumos de oficina para administración.", items: [it("OFI-001", 20), it("OFI-002", 2), gen("Sello automático con logo de ECI", "Librería y cafetería", 2, "unidad", 28000, "Tipo Trodat 4913, tinta azul. Texto: ECI Emergencias – Recibido – fecha.")],
  });
  await enviarSolicitud(S.gaf, s11); // la GAF es jefa de su área: aprueba el gerente de operaciones
  await aprobarTodo(s11);
  await pedirCotizaciones(S.compras, s11, [prov.libreria], false);
  const c11 = await prisma.cotizacion.findFirstOrThrow({ where: { solicitudId: s11 }, include: { items: { include: { solicitudItem: true } } } });
  await cargarCotizacion(S.compras, c11.id, {
    moneda: "ARS", plazoEntregaDias: 1, condicionPago: "Contado", validezDias: 7, numeroProveedor: null,
    items: c11.items.map((x) => ({ id: x.id, cantidad: Number(x.cantidad), alicuotaIva: 21, precioUnitario: Number(x.solicitudItem.precioEstimado) })),
  });
  await adjudicar(S.compras, c11.id, "");
  const oc11 = await emitirOC(S.compras, s11, null);
  const items11 = await prisma.ordenCompraItem.findMany({ where: { ordenId: oc11.id } });
  await registrarRecepcion(S.farmacia, oc11.id, {
    numeroRemito: "R-2231", observaciones: null,
    items: items11.map((x) => ({ ordenItemId: x.id, cantidadRecibida: Number(x.cantidad), cantidadRechazada: 0, motivoRechazo: null, estadoProducto: "CONFORME", lote: null, vencimiento: null })),
  });
  const { cerrarSolicitud } = await import("../src/lib/compras");
  await cerrarSolicitud(S.compras, s11, "");

  // 12. Rechazada
  const s12 = await guardarSolicitud(S.lasheras, {
    ...base, sedeId: sede.lasheras, areaId: area.Operativa, centroCostoId: cc["CC-103"], prioridad: "NORMAL",
    justificacion: "Monitor adicional para la base.", items: [it("BIO-002", 1)],
  });
  await enviarSolicitud(S.lasheras, s12);
  await decidirAprobacion(S.jefeops, await pendiente(s12), "RECHAZADA", "La base ya tiene monitor; se reasigna uno de Casa Central.");

  // --- Stock inicial por sede (fase 2) -----------------------------------------
  console.log("Cargando stock inicial...");
  const admin = await ses("admin");
  // [sede, código, cantidad, lote, días al vencimiento, mínimo, punto de pedido]
  type Inv = [string, string, number, string | null, number | null, number, number];
  const inventario: Inv[] = [
    ["central", "MED-001", 120, "AD2611", 20, 40, 80], ["central", "MED-001", 200, "AD2702", 380, 40, 80],
    ["central", "MED-002", 30, "AM2590", 300, 20, 40], ["central", "MED-003", 25, "AT2550", 240, 30, 60],
    ["central", "MED-006", 400, "SF2701", 500, 150, 300], ["central", "MED-007", 60, "RL2612", 45, 80, 150],
    ["central", "MED-008", 90, "DX2702", 420, 40, 80], ["central", "MED-009", 12, "MZ2588", 320, 10, 15],
    ["central", "MED-011", 6, "MF2577", 260, 5, 8],
    ["central", "DES-001", 25, "GN2540", 700, 20, 35], ["central", "DES-002", 1500, "JR2601", 900, 500, 1000],
    ["central", "DES-003", 180, "CT2555", 800, 100, 200], ["central", "DES-005", 140, "VC2560", 650, 100, 200],
    ["central", "DES-006", 35, "MO2521", 15, 30, 50],
    ["central", "OFI-001", 18, null, null, 10, 20],
    ["godoy", "MED-001", 15, "AD2611", 20, 10, 20], ["godoy", "MED-006", 40, "SF2701", 500, 30, 60],
    ["godoy", "DES-001", 3, "GN2540", 700, 4, 8], ["godoy", "DES-003", 30, "CT2555", 800, 20, 40],
    ["guaymallen", "MED-006", 18, "SF2701", 500, 30, 60], ["guaymallen", "DES-001", 9, "GN2540", 700, 4, 8],
    ["guaymallen", "DES-008", 2, "EL2533", 365, 3, 5],
    ["lasheras", "MED-003", 8, "AT2499", -12, 10, 20], ["lasheras", "MED-003", 12, "AT2550", 240, 10, 20],
    ["lasheras", "DES-001", 6, "GN2540", 700, 4, 8], ["lasheras", "DES-007", 6, "TE2520", 55, 4, 8],
    ["lujan", "MED-006", 50, "SF2701", 500, 30, 60], ["lujan", "DES-001", 7, "GN2540", 700, 4, 8],
    ["maipu", "MED-006", 22, "SF2701", 500, 30, 60], ["maipu", "DES-001", 5, "GN2540", 700, 4, 8],
  ];
  for (const [s, cod, cant, lote, dias, min, pp] of inventario) {
    await ajustarRecuento(admin, {
      sedeId: sede[s], productoId: prod[cod].id, loteNumero: lote, vencimiento: dias === null ? null : enDias(dias),
      contado: cant, motivo: "Inventario inicial", inicial: true,
    });
    await configurarNiveles(admin, { sedeId: sede[s], productoId: prod[cod].id, minimo: min, puntoPedido: pp, objetivo: null });
  }
  // Algunos movimientos de ejemplo
  await registrarEgreso(S.farmacia, { sedeId: sede.central, productoId: prod["MED-009"].id, cantidad: 2, tipo: "EGRESO_UNIDAD", unidadId: unidad["UTIM 01"],
    motivo: "Reposición de caja UTIM 01", medico: "Dr. Martín Aguilera", receta: "R-10233", paciente: "Servicio 2026-118734" });
  await registrarEgreso(S.farmacia, { sedeId: sede.central, productoId: prod["MED-001"].id, cantidad: 10, tipo: "EGRESO_UNIDAD", unidadId: unidad["UCM 01"], motivo: "Reposición de caja UCM 01" });
  await transferir(S.farmacia, { origenId: sede.central, destinoId: sede.guaymallen, productoId: prod["MED-006"].id, cantidad: 20, motivo: "Refuerzo de base" });

  // --- Fechas históricas: las solicitudes se crearon recién; se las lleva al pasado con tiempos de
  // etapa verosímiles para que el dashboard (gasto por mes, tiempo por etapa) muestre algo útil.
  const antiguedad: Record<string, number> = {
    "SC-2026-00002": 1, "SC-2026-00003": 0.3, "SC-2026-00004": 4, "SC-2026-00005": 6, "SC-2026-00006": 12, "SC-2026-00007": 20,
    "SC-2026-00008": 90, "SC-2026-00009": 0.5, "SC-2026-00010": 9, "SC-2026-00011": 75, "SC-2026-00012": 30,
  };
  for (const [numero, d] of Object.entries(antiguedad)) {
    const sol = await prisma.solicitud.findUniqueOrThrow({ where: { numero } });
    const t = (frac: number) => new Date(Date.now() - d * DIA_MS + frac * d * DIA_MS);
    await prisma.solicitud.update({ where: { id: sol.id }, data: { createdAt: t(-0.02), enviadaEl: t(0), ...(sol.aprobadaEl ? { aprobadaEl: t(0.15) } : {}) } });
    await prisma.aprobacion.updateMany({ where: { solicitudId: sol.id, decididaEl: { not: null } }, data: { decididaEl: t(0.15) } });
    await prisma.cotizacion.updateMany({ where: { solicitudId: sol.id }, data: { pedidaEl: t(0.17) } });
    await prisma.cotizacion.updateMany({ where: { solicitudId: sol.id, recibidaEl: { not: null } }, data: { recibidaEl: t(0.28) } });
    for (const oc of await prisma.ordenCompra.findMany({ where: { solicitudId: sol.id } })) {
      await prisma.ordenCompra.update({ where: { id: oc.id }, data: { emitidaEl: t(0.35), ...(oc.enviadaEl ? { enviadaEl: t(0.36) } : {}) } });
      for (const r of await prisma.recepcion.findMany({ where: { ordenId: oc.id } })) {
        await prisma.recepcion.update({ where: { id: r.id }, data: { fecha: t(0.38), ...(r.validadaEl ? { validadaEl: t(0.39) } : {}) } });
        await prisma.movimientoStock.updateMany({ where: { recepcionId: r.id }, data: { fecha: t(0.38) } });
      }
    }
    await prisma.$executeRaw`UPDATE "EventoAuditoria" SET "createdAt" = "createdAt" - make_interval(secs => ${d * 86400 * 0.9}) WHERE "entidad" = 'Solicitud' AND "entidadId" = ${sol.id}`;
  }

  // --- Facturas y pagos (fase 3) ---------------------------------------------
  const facturar = async (ocId: string, numero: string, dias: number, renglones: { id: string; cantidad: number; precio: number; iva: number }[]) => {
    const oc = await prisma.ordenCompra.findUniqueOrThrow({ where: { id: ocId }, include: { proveedor: true } });
    const tipo = tipoEsperado(oc.proveedor.condicionIva)[0];
    if (tipo !== "A") renglones = renglones.map((r) => ({ ...r, iva: 0 })); // B y C no discriminan IVA
    return cargarFactura(S.tesoreria, {
      ordenId: ocId, tipo, puntoVenta: "3", numero, fecha: enDias(dias), cuitEmisor: oc.proveedor.cuit,
      cae: "7" + numero.padStart(13, "4"), percepciones: 0,
      items: renglones.map((r) => ({ ordenItemId: r.id, cantidad: r.cantidad, precioUnitario: r.precio, alicuotaIva: r.iva })),
    });
  };
  const oi8 = await prisma.ordenCompraItem.findMany({ where: { ordenId: oc8.id }, orderBy: { descripcion: "asc" } });
  const recibidos8 = oi8.filter((x) => Number(x.cantidadRecibida) > 0);
  // a) OC 8, primer renglón: sin diferencias, vencida (30 días fecha factura, emitida hace 40 días)
  await facturar(oc8.id, "18820", -40, [{ id: recibidos8[0].id, cantidad: Number(recibidos8[0].cantidadRecibida), precio: Number(recibidos8[0].precioUnitario), iva: 21 }]);
  // b) OC 8, segundo renglón: precio 5 % arriba de la OC, espera aprobación de la GAF
  await facturar(oc8.id, "18977", -3, [{ id: recibidos8[1].id, cantidad: Number(recibidos8[1].cantidadRecibida), precio: Math.round(Number(recibidos8[1].precioUnitario) * 1.05), iva: 21 }]);
  // c) OC 11 (oficina): sin diferencias y pagada
  const oi11 = await prisma.ordenCompraItem.findMany({ where: { ordenId: oc11.id } });
  const f11 = await facturar(oc11.id, "2231", -6, oi11.map((x) => ({ id: x.id, cantidad: Number(x.cantidadRecibida), precio: Number(x.precioUnitario), iva: 21 })));
  const tot11 = await prisma.factura.findUniqueOrThrow({ where: { id: f11 } });
  await registrarPago(S.tesoreria, f11, { fecha: enDias(-5), importe: Number(tot11.total), medio: "Transferencia", referencia: "TRF 000981233" });

  void validarRecepcion; // disponible para probar desde la app con deposito@eci.test
  console.log("Listo. Usuarios de prueba (contraseña compras123):");
  for (const u of usuariosData) console.log(`  ${u.email.padEnd(34)} ${u.cargo}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
