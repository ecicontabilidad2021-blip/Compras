// Textos en español para los enums.
export const ROL: Record<string, string> = {
  COMPRAS: "Responsable de compras",
  JEFE_AREA: "Jefatura (solicitante)",
  RESPONSABLE_CC: "Responsable del centro de costo",
  GERENTE_OPERACIONES: "Gerente de operaciones",
  DIRECCION: "Dirección",
  GERENTE_AF: "Gerente de administración y finanzas",
  DEPOSITO: "Depósito / farmacia",
  TESORERIA: "Administración / tesorería",
  ADMIN: "Administrador",
};

/** Gerencias de las que puede depender un área (aprueban el nivel «Gerencia del área»). */
export const GERENCIA_AREA: Record<string, string> = {
  GERENTE_OPERACIONES: "Operaciones",
  GERENTE_AF: "Administración y finanzas",
  DIRECCION: "Dirección",
};

export const ESTADO_SOLICITUD: Record<string, string> = {
  BORRADOR: "Borrador",
  EN_APROBACION: "En aprobación",
  OBSERVADA: "Observada",
  RECHAZADA: "Rechazada",
  APROBADA: "Aprobada",
  COMPRA_CRITICA: "Compra crítica en curso",
  EN_COTIZACION: "En cotización",
  ADJUDICADA: "Adjudicada",
  OC_EMITIDA: "OC emitida",
  RECIBIDA_PARCIAL: "Recibida parcial",
  RECIBIDA: "Recibida",
  CERRADA: "Cerrada",
  CANCELADA: "Cancelada",
};

export const COLOR_ESTADO: Record<string, string> = {
  BORRADOR: "bg-slate-100 text-slate-700",
  EN_APROBACION: "bg-amber-100 text-amber-800",
  OBSERVADA: "bg-orange-100 text-orange-800",
  RECHAZADA: "bg-red-100 text-red-800",
  APROBADA: "bg-emerald-100 text-emerald-800",
  COMPRA_CRITICA: "bg-red-600 text-white",
  EN_COTIZACION: "bg-sky-100 text-sky-800",
  ADJUDICADA: "bg-indigo-100 text-indigo-800",
  OC_EMITIDA: "bg-violet-100 text-violet-800",
  RECIBIDA_PARCIAL: "bg-teal-100 text-teal-800",
  RECIBIDA: "bg-teal-200 text-teal-900",
  CERRADA: "bg-slate-200 text-slate-800",
  CANCELADA: "bg-slate-100 text-slate-500 line-through",
};

export const PRIORIDAD: Record<string, string> = {
  NORMAL: "Normal",
  URGENTE: "Urgente",
  CRITICA: "Crítica – unidad fuera de servicio",
};

export const COLOR_PRIORIDAD: Record<string, string> = {
  NORMAL: "bg-slate-100 text-slate-700",
  URGENTE: "bg-amber-500 text-white",
  CRITICA: "bg-red-600 text-white",
};

export const ORIGEN: Record<string, string> = {
  PROGRAMADA: "Programada",
  NECESIDAD_ACTUAL: "Necesidad actual",
};

export const ESTADO_POSTERIOR: Record<string, string> = {
  NO_APLICA: "",
  PENDIENTE: "Aprobación posterior pendiente",
  RATIFICADA: "Ratificada",
  OBJETADA: "Objetada",
};

export const DECISION: Record<string, string> = {
  PENDIENTE: "Pendiente",
  APROBADA: "Aprobada",
  RECHAZADA: "Rechazada",
  OBSERVADA: "Observada",
};

export const ESTADO_COTIZACION: Record<string, string> = {
  PEDIDA: "Pedida",
  RECIBIDA: "Recibida",
  DESCARTADA: "Descartada",
  ELEGIDA: "Elegida",
};

export const ESTADO_OC: Record<string, string> = {
  BORRADOR: "Borrador",
  EMITIDA: "Emitida",
  ENVIADA: "Enviada al proveedor",
  RECIBIDA_PARCIAL: "Recibida parcial",
  RECIBIDA: "Recibida",
  ANULADA: "Anulada",
};

export const ESTADO_PROVEEDOR: Record<string, string> = {
  POTENCIAL: "Potencial",
  APROBADO: "Aprobado",
  SUSPENDIDO: "Suspendido",
  BAJA: "Baja",
};

export const CONDICION_IVA: Record<string, string> = {
  RESPONSABLE_INSCRIPTO: "Responsable inscripto",
  MONOTRIBUTO: "Monotributo",
  EXENTO: "Exento",
  CONSUMIDOR_FINAL: "Consumidor final",
};

export const ESTADO_PRODUCTO: Record<string, string> = {
  CONFORME: "Conforme",
  DANADO: "Dañado",
  CADENA_FRIO_ROTA: "Cadena de frío rota",
  VENCIDO: "Vencido o vencimiento corto",
  OTRO: "Otro",
};

export const CONTROLADO: Record<string, string> = {
  NO: "No",
  PSICOTROPICO: "Psicotrópico",
  ESTUPEFACIENTE: "Estupefaciente",
};

export const TIPO_UNIDAD: Record<string, string> = {
  UTIM: "UTIM – Terapia intensiva móvil",
  UCM: "UCM – Unidad coronaria móvil",
  UMA: "UMA – Unidad médica de apoyo",
  CMD: "CMD – Consulta médica domiciliaria",
};

export const TIPO_MOVIMIENTO: Record<string, string> = {
  INGRESO_RECEPCION: "Ingreso por recepción",
  INVENTARIO_INICIAL: "Inventario inicial",
  EGRESO_CONSUMO: "Consumo",
  EGRESO_UNIDAD: "Entrega a unidad móvil",
  TRANSFERENCIA_SALIDA: "Transferencia (salida)",
  TRANSFERENCIA_ENTRADA: "Transferencia (entrada)",
  AJUSTE_POSITIVO: "Ajuste por recuento (+)",
  AJUSTE_NEGATIVO: "Ajuste por recuento (−)",
  BAJA_VENCIMIENTO: "Baja por vencimiento",
  BAJA_ROTURA: "Baja por rotura o pérdida",
};

export const ESTADO_PAGO: Record<string, string> = { PENDIENTE: "Pendiente", PROGRAMADA: "Programada", PAGADA: "Pagada", ANULADA: "Anulada" };
export const COLOR_PAGO: Record<string, string> = {
  PENDIENTE: "bg-amber-100 text-amber-800", PROGRAMADA: "bg-sky-100 text-sky-800", PAGADA: "bg-emerald-100 text-emerald-800", ANULADA: "bg-slate-100 text-slate-500 line-through",
};
export const ESTADO_CONTROL: Record<string, string> = { OK: "Control OK", CON_DIFERENCIAS: "Con diferencias", DIFERENCIAS_APROBADAS: "Diferencias aprobadas" };
export const COLOR_CONTROL: Record<string, string> = { OK: "bg-emerald-100 text-emerald-800", CON_DIFERENCIAS: "bg-red-100 text-red-800", DIFERENCIAS_APROBADAS: "bg-orange-100 text-orange-800" };
export const TIPO_DIFERENCIA: Record<string, string> = {
  PRECIO: "Precio", CANTIDAD: "Cantidad", NO_RECIBIDO: "No recibido", CUIT: "CUIT", TIPO_COMPROBANTE: "Tipo de comprobante", TOTAL: "Total",
};

export const TIPO_SEDE: Record<string, string> = { CENTRAL: "Casa central", BASE: "Base" };

export const ESTADO_UNIDAD: Record<string, string> = { OPERATIVA: "Operativa", FUERA_DE_SERVICIO: "Fuera de servicio", EN_TALLER: "En taller" };
