// Lista estándar de categorías de compra: 8 grupos y sus subcategorías.
// La usan los datos de ejemplo y la importación de planillas. La migración
// 20261203170000_categorias_unificadas aplica esta misma lista a una base existente:
// si se cambia acá, revisar también esa migración (o la próxima).
//
// Los grupos sólo ordenan listas, filtros y reportes. Productos, rubros de proveedores,
// ítems y reglas se asignan a la subcategoría, que es la que lleva las marcas.

export type CategoriaEstandar = { nombre: string; critica?: boolean; lote?: boolean; servicio?: boolean };
export type GrupoEstandar = { nombre: string; subcategorias: CategoriaEstandar[] };

export const CATEGORIAS_ESTANDAR: GrupoEstandar[] = [
  {
    nombre: "Insumos y equipamiento médico",
    subcategorias: [
      { nombre: "Medicamentos", critica: true, lote: true },
      { nombre: "Descartables y materiales", critica: true, lote: true },
      { nombre: "Oxígeno medicinal", critica: true, lote: true },
      { nombre: "Baterías, electrodos y accesorios", critica: true, lote: true },
      { nombre: "Compra de equipos biomédicos", critica: true },
      { nombre: "Mantenimiento y calibración de equipos", critica: true, servicio: true },
      { nombre: "Residuos patológicos", critica: true, servicio: true },
    ],
  },
  {
    nombre: "Flota y movilidad",
    subcategorias: [
      { nombre: "Mantenimiento y repuestos de unidades", critica: true },
      { nombre: "Neumáticos", critica: true },
      { nombre: "Combustible y lubricantes", critica: true },
      { nombre: "Seguros y patentes", servicio: true },
      { nombre: "Habilitaciones y revisión técnica", servicio: true },
      { nombre: "Lavado y desinfección", servicio: true },
      { nombre: "Carrozado y equipamiento sanitario" },
    ],
  },
  {
    nombre: "Edificios e instalaciones",
    subcategorias: [
      { nombre: "Mantenimiento edilicio" },
      { nombre: "Limpieza" },
      { nombre: "Matafuegos e higiene y seguridad", servicio: true }, // incluye cámaras y alarmas
      { nombre: "Mobiliario y equipamiento de bases" },
    ],
  },
  {
    nombre: "Tecnología y comunicaciones",
    subcategorias: [
      { nombre: "Telefonía fija y móvil", critica: true, servicio: true },
      { nombre: "Radiocomunicaciones", critica: true },
      { nombre: "Internet", critica: true, servicio: true },
      { nombre: "Software, licencias y GPS", critica: true, servicio: true },
      { nombre: "Hardware y soporte informático" },
    ],
  },
  {
    nombre: "Personal",
    subcategorias: [
      { nombre: "Capacitación (RCP, soporte vital)", servicio: true },
      { nombre: "Uniformes" },
      { nombre: "Exámenes médicos laborales", servicio: true },
      { nombre: "Elementos de protección personal" },
      { nombre: "Lavado y confección textil", servicio: true },
      { nombre: "Movilidad y viáticos", servicio: true },
    ],
  },
  {
    nombre: "Administración y comercial",
    subcategorias: [
      { nombre: "Librería y cafetería" },
      { nombre: "Imprenta", servicio: true },
      { nombre: "Publicidad y marketing", servicio: true },
      { nombre: "Eventos y patrocinios", servicio: true },
      { nombre: "Viáticos y representación", servicio: true },
    ],
  },
  {
    nombre: "Servicios generales y profesionales",
    subcategorias: [
      { nombre: "Servicios públicos", servicio: true },
      { nombre: "Seguros generales", servicio: true },
      { nombre: "Alquileres", servicio: true },
      { nombre: "Honorarios profesionales", servicio: true },
      { nombre: "Fletes, mensajería y correo", servicio: true },
    ],
  },
  { nombre: "Otros", subcategorias: [{ nombre: "Varios" }] },
];

/**
 * Nombres anteriores (datos de ejemplo del MVP y planilla RI-12) y la categoría que los reemplaza.
 * La importación los traduce, así una planilla vieja no vuelve a crear las categorías duplicadas.
 */
export const ALIAS_CATEGORIAS: Record<string, string> = {
  "Combustible": "Combustible y lubricantes",
  "Combustibles": "Combustible y lubricantes",
  "Oxígeno": "Oxígeno medicinal",
  "Oxígeno y gases medicinales": "Oxígeno medicinal",
  "Descartables": "Descartables y materiales",
  "Descartables e insumos médicos": "Descartables y materiales",
  "Equipamiento médico": "Compra de equipos biomédicos",
  "Equipamiento biomédico": "Compra de equipos biomédicos",
  "Mantenimiento de equipos médicos": "Mantenimiento y calibración de equipos",
  "Servicios técnicos": "Mantenimiento y calibración de equipos",
  "Artículos de oficina": "Librería y cafetería",
  "Papelería": "Librería y cafetería",
  "Repuestos y servicios de flota": "Mantenimiento y repuestos de unidades",
  "Repuestos y reparaciones unidades móviles": "Mantenimiento y repuestos de unidades",
  "Electricidad de unidades móviles": "Mantenimiento y repuestos de unidades",
  "Lavado y fabricación textil": "Lavado y confección textil",
  "Mantenimiento edificios": "Mantenimiento edilicio",
  "Comunicaciones": "Telefonía fija y móvil",
  "TIC": "Hardware y soporte informático",
};

/** Minúsculas, sin acentos ni espacios repetidos: para comparar nombres. */
export const normCategoria = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const aliasNorm = new Map(Object.entries(ALIAS_CATEGORIAS).map(([a, d]) => [normCategoria(a), d]));

/** Si el nombre es uno anterior, devuelve el actual; si no, el mismo nombre. */
export const nombreCategoriaVigente = (nombre: string) => aliasNorm.get(normCategoria(nombre)) ?? nombre;
export const esAliasCategoria = (nombre: string) => aliasNorm.has(normCategoria(nombre));
