-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('SOLICITANTE', 'COMPRAS', 'JEFE_AREA', 'GERENTE_OPERACIONES', 'DIRECCION', 'GERENTE_AF', 'DEPOSITO', 'TESORERIA', 'ADMIN');

-- CreateEnum
CREATE TYPE "TipoSede" AS ENUM ('CENTRAL', 'BASE');

-- CreateEnum
CREATE TYPE "TipoUnidad" AS ENUM ('UTIM', 'UCM', 'UMA', 'CMD');

-- CreateEnum
CREATE TYPE "EstadoUnidad" AS ENUM ('OPERATIVA', 'FUERA_DE_SERVICIO', 'EN_TALLER');

-- CreateEnum
CREATE TYPE "Controlado" AS ENUM ('NO', 'PSICOTROPICO', 'ESTUPEFACIENTE');

-- CreateEnum
CREATE TYPE "Moneda" AS ENUM ('ARS', 'USD');

-- CreateEnum
CREATE TYPE "CondicionIva" AS ENUM ('RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO', 'EXENTO', 'CONSUMIDOR_FINAL');

-- CreateEnum
CREATE TYPE "EstadoProveedor" AS ENUM ('POTENCIAL', 'APROBADO', 'SUSPENDIDO', 'BAJA');

-- CreateEnum
CREATE TYPE "Prioridad" AS ENUM ('NORMAL', 'URGENTE', 'CRITICA');

-- CreateEnum
CREATE TYPE "Origen" AS ENUM ('PROGRAMADA', 'NECESIDAD_ACTUAL');

-- CreateEnum
CREATE TYPE "EstadoSolicitud" AS ENUM ('BORRADOR', 'EN_APROBACION', 'OBSERVADA', 'RECHAZADA', 'APROBADA', 'COMPRA_CRITICA', 'EN_COTIZACION', 'ADJUDICADA', 'OC_EMITIDA', 'RECIBIDA_PARCIAL', 'RECIBIDA', 'CERRADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "EstadoPosterior" AS ENUM ('NO_APLICA', 'PENDIENTE', 'RATIFICADA', 'OBJETADA');

-- CreateEnum
CREATE TYPE "Decision" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'OBSERVADA');

-- CreateEnum
CREATE TYPE "EstadoCotizacion" AS ENUM ('PEDIDA', 'RECIBIDA', 'DESCARTADA', 'ELEGIDA');

-- CreateEnum
CREATE TYPE "EstadoOC" AS ENUM ('BORRADOR', 'EMITIDA', 'ENVIADA', 'RECIBIDA_PARCIAL', 'RECIBIDA', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoProducto" AS ENUM ('CONFORME', 'DANADO', 'CADENA_FRIO_ROTA', 'VENCIDO', 'OTRO');

-- CreateTable
CREATE TABLE "Sede" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "tipo" "TipoSede" NOT NULL,
    "direccion" TEXT,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sede_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnidadMovil" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "dominio" TEXT NOT NULL,
    "tipo" "TipoUnidad" NOT NULL,
    "estado" "EstadoUnidad" NOT NULL DEFAULT 'OPERATIVA',
    "sedeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UnidadMovil_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Area" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "jefeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CentroCosto" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "areaId" TEXT NOT NULL,
    "sedeId" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CentroCosto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "cargo" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsuarioRol" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "rol" "Rol" NOT NULL,
    "sedeId" TEXT,

    CONSTRAINT "UsuarioRol_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Categoria" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "padreId" TEXT,
    "esCritica" BOOLEAN NOT NULL DEFAULT false,
    "exigeLote" BOOLEAN NOT NULL DEFAULT false,
    "esServicio" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Categoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Producto" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "unidadMedida" TEXT NOT NULL,
    "categoriaId" TEXT NOT NULL,
    "controlado" "Controlado" NOT NULL DEFAULT 'NO',
    "ultimoPrecio" DECIMAL(14,2),
    "ultimaMoneda" "Moneda",
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductoProveedor" (
    "id" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "codigoProveedor" TEXT,
    "ultimoPrecio" DECIMAL(14,2),
    "moneda" "Moneda" NOT NULL DEFAULT 'ARS',
    "fechaPrecio" TIMESTAMP(3),

    CONSTRAINT "ProductoProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Proveedor" (
    "id" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "nombreFantasia" TEXT,
    "cuit" TEXT NOT NULL,
    "condicionIva" "CondicionIva" NOT NULL,
    "domicilio" TEXT,
    "localidad" TEXT,
    "emailOC" TEXT,
    "telefono" TEXT,
    "estado" "EstadoProveedor" NOT NULL DEFAULT 'POTENCIAL',
    "esFarmacia" BOOLEAN NOT NULL DEFAULT false,
    "condicionPago" TEXT,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactoProveedor" (
    "id" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "cargo" TEXT,
    "telefono" TEXT,
    "email" TEXT,

    CONSTRAINT "ContactoProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentoProveedor" (
    "id" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "numero" TEXT,
    "venceEl" TIMESTAMP(3),
    "archivo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentoProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluacionProveedor" (
    "id" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "periodo" TEXT NOT NULL,
    "plazos" INTEGER NOT NULL,
    "calidad" INTEGER NOT NULL,
    "precio" INTEGER NOT NULL,
    "puntaje" DECIMAL(3,2) NOT NULL,
    "resultado" "EstadoProveedor" NOT NULL,
    "comite" TEXT,
    "observaciones" TEXT,

    CONSTRAINT "EvaluacionProveedor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Solicitud" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "solicitanteId" TEXT NOT NULL,
    "sedeId" TEXT NOT NULL,
    "unidadId" TEXT,
    "areaId" TEXT NOT NULL,
    "centroCostoId" TEXT NOT NULL,
    "prioridad" "Prioridad" NOT NULL DEFAULT 'NORMAL',
    "origen" "Origen" NOT NULL DEFAULT 'NECESIDAD_ACTUAL',
    "justificacion" TEXT NOT NULL,
    "motivoCritico" TEXT,
    "fechaNecesaria" TIMESTAMP(3),
    "montoEstimado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "montoAprobado" DECIMAL(14,2),
    "tipoCambio" DECIMAL(12,4),
    "estado" "EstadoSolicitud" NOT NULL DEFAULT 'BORRADOR',
    "estadoPosterior" "EstadoPosterior" NOT NULL DEFAULT 'NO_APLICA',
    "enviadaEl" TIMESTAMP(3),
    "aprobadaEl" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Solicitud_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SolicitudItem" (
    "id" TEXT NOT NULL,
    "solicitudId" TEXT NOT NULL,
    "productoId" TEXT,
    "descripcion" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "unidadMedida" TEXT NOT NULL,
    "precioEstimado" DECIMAL(14,2),
    "moneda" "Moneda" NOT NULL DEFAULT 'ARS',

    CONSTRAINT "SolicitudItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReglaAprobacion" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "nivel" INTEGER NOT NULL,
    "montoDesde" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "montoHasta" DECIMAL(14,2),
    "categoriaId" TEXT,
    "roles" "Rol"[],
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ReglaAprobacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Aprobacion" (
    "id" TEXT NOT NULL,
    "solicitudId" TEXT NOT NULL,
    "reglaId" TEXT,
    "nivel" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "roles" "Rol"[],
    "aprobadorId" TEXT,
    "decision" "Decision" NOT NULL DEFAULT 'PENDIENTE',
    "comentario" TEXT,
    "esPosterior" BOOLEAN NOT NULL DEFAULT false,
    "ronda" INTEGER NOT NULL DEFAULT 1,
    "decididaEl" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Aprobacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cotizacion" (
    "id" TEXT NOT NULL,
    "solicitudId" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "estado" "EstadoCotizacion" NOT NULL DEFAULT 'PEDIDA',
    "moneda" "Moneda" NOT NULL DEFAULT 'ARS',
    "plazoEntregaDias" INTEGER,
    "condicionPago" TEXT,
    "validezDias" INTEGER,
    "numeroProveedor" TEXT,
    "total" DECIMAL(14,2),
    "justificacionEleccion" TEXT,
    "pedidaEl" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recibidaEl" TIMESTAMP(3),

    CONSTRAINT "Cotizacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CotizacionItem" (
    "id" TEXT NOT NULL,
    "cotizacionId" TEXT NOT NULL,
    "solicitudItemId" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "precioUnitario" DECIMAL(14,2) NOT NULL,
    "alicuotaIva" DECIMAL(5,2) NOT NULL DEFAULT 21,

    CONSTRAINT "CotizacionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrdenCompra" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "solicitudId" TEXT NOT NULL,
    "cotizacionId" TEXT,
    "proveedorId" TEXT NOT NULL,
    "sedeEntregaId" TEXT NOT NULL,
    "moneda" "Moneda" NOT NULL DEFAULT 'ARS',
    "tipoCambio" DECIMAL(12,4),
    "subtotal" DECIMAL(14,2) NOT NULL,
    "iva" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "condicionPago" TEXT,
    "plazoEntregaDias" INTEGER,
    "observaciones" TEXT,
    "estado" "EstadoOC" NOT NULL DEFAULT 'EMITIDA',
    "emitidaEl" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviadaEl" TIMESTAMP(3),
    "motivoAnulacion" TEXT,

    CONSTRAINT "OrdenCompra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrdenCompraItem" (
    "id" TEXT NOT NULL,
    "ordenId" TEXT NOT NULL,
    "solicitudItemId" TEXT,
    "productoId" TEXT,
    "descripcion" TEXT NOT NULL,
    "unidadMedida" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "precioUnitario" DECIMAL(14,2) NOT NULL,
    "alicuotaIva" DECIMAL(5,2) NOT NULL DEFAULT 21,
    "cantidadRecibida" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "OrdenCompraItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recepcion" (
    "id" TEXT NOT NULL,
    "ordenId" TEXT NOT NULL,
    "sedeId" TEXT NOT NULL,
    "numeroRemito" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recibioId" TEXT NOT NULL,
    "validoId" TEXT,
    "validadaEl" TIMESTAMP(3),
    "requiereValidacion" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" TEXT,

    CONSTRAINT "Recepcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecepcionItem" (
    "id" TEXT NOT NULL,
    "recepcionId" TEXT NOT NULL,
    "ordenItemId" TEXT NOT NULL,
    "cantidadRecibida" DECIMAL(12,2) NOT NULL,
    "cantidadRechazada" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "motivoRechazo" TEXT,
    "estadoProducto" "EstadoProducto" NOT NULL DEFAULT 'CONFORME',
    "loteId" TEXT,

    CONSTRAINT "RecepcionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lote" (
    "id" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "vencimiento" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Adjunto" (
    "id" TEXT NOT NULL,
    "entidad" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "ruta" TEXT NOT NULL,
    "tamano" INTEGER NOT NULL,
    "subidoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Adjunto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Comentario" (
    "id" TEXT NOT NULL,
    "entidad" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventoAuditoria" (
    "id" TEXT NOT NULL,
    "entidad" TEXT NOT NULL,
    "entidadId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "accion" TEXT NOT NULL,
    "estadoAnterior" TEXT,
    "estadoNuevo" TEXT,
    "detalle" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventoAuditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notificacion" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "mensaje" TEXT NOT NULL,
    "url" TEXT,
    "leida" BOOLEAN NOT NULL DEFAULT false,
    "emailEnviado" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Secuencia" (
    "id" TEXT NOT NULL,
    "ultimo" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Secuencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TipoCambio" (
    "id" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "valor" DECIMAL(12,4) NOT NULL,
    "fuente" TEXT NOT NULL DEFAULT 'BNA vendedor',

    CONSTRAINT "TipoCambio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Parametro" (
    "clave" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "descripcion" TEXT,

    CONSTRAINT "Parametro_pkey" PRIMARY KEY ("clave")
);

-- CreateTable
CREATE TABLE "_ProveedorCategorias" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ProveedorCategorias_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "Sede_nombre_key" ON "Sede"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "UnidadMovil_codigo_key" ON "UnidadMovil"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "UnidadMovil_dominio_key" ON "UnidadMovil"("dominio");

-- CreateIndex
CREATE UNIQUE INDEX "Area_nombre_key" ON "Area"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "CentroCosto_codigo_key" ON "CentroCosto"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_email_key" ON "Usuario"("email");

-- CreateIndex
CREATE UNIQUE INDEX "UsuarioRol_usuarioId_rol_sedeId_key" ON "UsuarioRol"("usuarioId", "rol", "sedeId");

-- CreateIndex
CREATE UNIQUE INDEX "Categoria_nombre_key" ON "Categoria"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "Producto_codigo_key" ON "Producto"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "ProductoProveedor_productoId_proveedorId_key" ON "ProductoProveedor"("productoId", "proveedorId");

-- CreateIndex
CREATE UNIQUE INDEX "Proveedor_cuit_key" ON "Proveedor"("cuit");

-- CreateIndex
CREATE UNIQUE INDEX "Solicitud_numero_key" ON "Solicitud"("numero");

-- CreateIndex
CREATE INDEX "Solicitud_estado_idx" ON "Solicitud"("estado");

-- CreateIndex
CREATE INDEX "Solicitud_sedeId_idx" ON "Solicitud"("sedeId");

-- CreateIndex
CREATE INDEX "Aprobacion_solicitudId_ronda_idx" ON "Aprobacion"("solicitudId", "ronda");

-- CreateIndex
CREATE UNIQUE INDEX "Cotizacion_solicitudId_proveedorId_key" ON "Cotizacion"("solicitudId", "proveedorId");

-- CreateIndex
CREATE UNIQUE INDEX "OrdenCompra_numero_key" ON "OrdenCompra"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "OrdenCompra_cotizacionId_key" ON "OrdenCompra"("cotizacionId");

-- CreateIndex
CREATE UNIQUE INDEX "Lote_productoId_numero_key" ON "Lote"("productoId", "numero");

-- CreateIndex
CREATE INDEX "Adjunto_entidad_entidadId_idx" ON "Adjunto"("entidad", "entidadId");

-- CreateIndex
CREATE INDEX "Comentario_entidad_entidadId_idx" ON "Comentario"("entidad", "entidadId");

-- CreateIndex
CREATE INDEX "EventoAuditoria_entidad_entidadId_idx" ON "EventoAuditoria"("entidad", "entidadId");

-- CreateIndex
CREATE INDEX "Notificacion_usuarioId_leida_idx" ON "Notificacion"("usuarioId", "leida");

-- CreateIndex
CREATE UNIQUE INDEX "TipoCambio_fecha_key" ON "TipoCambio"("fecha");

-- CreateIndex
CREATE INDEX "_ProveedorCategorias_B_index" ON "_ProveedorCategorias"("B");

-- AddForeignKey
ALTER TABLE "UnidadMovil" ADD CONSTRAINT "UnidadMovil_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Area" ADD CONSTRAINT "Area_jefeId_fkey" FOREIGN KEY ("jefeId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CentroCosto" ADD CONSTRAINT "CentroCosto_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CentroCosto" ADD CONSTRAINT "CentroCosto_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioRol" ADD CONSTRAINT "UsuarioRol_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsuarioRol" ADD CONSTRAINT "UsuarioRol_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Categoria" ADD CONSTRAINT "Categoria_padreId_fkey" FOREIGN KEY ("padreId") REFERENCES "Categoria"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Producto" ADD CONSTRAINT "Producto_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "Categoria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductoProveedor" ADD CONSTRAINT "ProductoProveedor_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactoProveedor" ADD CONSTRAINT "ContactoProveedor_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentoProveedor" ADD CONSTRAINT "DocumentoProveedor_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluacionProveedor" ADD CONSTRAINT "EvaluacionProveedor_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitud" ADD CONSTRAINT "Solicitud_solicitanteId_fkey" FOREIGN KEY ("solicitanteId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitud" ADD CONSTRAINT "Solicitud_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitud" ADD CONSTRAINT "Solicitud_unidadId_fkey" FOREIGN KEY ("unidadId") REFERENCES "UnidadMovil"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitud" ADD CONSTRAINT "Solicitud_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitud" ADD CONSTRAINT "Solicitud_centroCostoId_fkey" FOREIGN KEY ("centroCostoId") REFERENCES "CentroCosto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudItem" ADD CONSTRAINT "SolicitudItem_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "Solicitud"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudItem" ADD CONSTRAINT "SolicitudItem_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReglaAprobacion" ADD CONSTRAINT "ReglaAprobacion_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "Categoria"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aprobacion" ADD CONSTRAINT "Aprobacion_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "Solicitud"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aprobacion" ADD CONSTRAINT "Aprobacion_reglaId_fkey" FOREIGN KEY ("reglaId") REFERENCES "ReglaAprobacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Aprobacion" ADD CONSTRAINT "Aprobacion_aprobadorId_fkey" FOREIGN KEY ("aprobadorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cotizacion" ADD CONSTRAINT "Cotizacion_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "Solicitud"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cotizacion" ADD CONSTRAINT "Cotizacion_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CotizacionItem" ADD CONSTRAINT "CotizacionItem_cotizacionId_fkey" FOREIGN KEY ("cotizacionId") REFERENCES "Cotizacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CotizacionItem" ADD CONSTRAINT "CotizacionItem_solicitudItemId_fkey" FOREIGN KEY ("solicitudItemId") REFERENCES "SolicitudItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompra" ADD CONSTRAINT "OrdenCompra_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "Solicitud"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompra" ADD CONSTRAINT "OrdenCompra_cotizacionId_fkey" FOREIGN KEY ("cotizacionId") REFERENCES "Cotizacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompra" ADD CONSTRAINT "OrdenCompra_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompra" ADD CONSTRAINT "OrdenCompra_sedeEntregaId_fkey" FOREIGN KEY ("sedeEntregaId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompraItem" ADD CONSTRAINT "OrdenCompraItem_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "OrdenCompra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompraItem" ADD CONSTRAINT "OrdenCompraItem_solicitudItemId_fkey" FOREIGN KEY ("solicitudItemId") REFERENCES "SolicitudItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdenCompraItem" ADD CONSTRAINT "OrdenCompraItem_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recepcion" ADD CONSTRAINT "Recepcion_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "OrdenCompra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recepcion" ADD CONSTRAINT "Recepcion_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recepcion" ADD CONSTRAINT "Recepcion_recibioId_fkey" FOREIGN KEY ("recibioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recepcion" ADD CONSTRAINT "Recepcion_validoId_fkey" FOREIGN KEY ("validoId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecepcionItem" ADD CONSTRAINT "RecepcionItem_recepcionId_fkey" FOREIGN KEY ("recepcionId") REFERENCES "Recepcion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecepcionItem" ADD CONSTRAINT "RecepcionItem_ordenItemId_fkey" FOREIGN KEY ("ordenItemId") REFERENCES "OrdenCompraItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecepcionItem" ADD CONSTRAINT "RecepcionItem_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "Lote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lote" ADD CONSTRAINT "Lote_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comentario" ADD CONSTRAINT "Comentario_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventoAuditoria" ADD CONSTRAINT "EventoAuditoria_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notificacion" ADD CONSTRAINT "Notificacion_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProveedorCategorias" ADD CONSTRAINT "_ProveedorCategorias_A_fkey" FOREIGN KEY ("A") REFERENCES "Categoria"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProveedorCategorias" ADD CONSTRAINT "_ProveedorCategorias_B_fkey" FOREIGN KEY ("B") REFERENCES "Proveedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
