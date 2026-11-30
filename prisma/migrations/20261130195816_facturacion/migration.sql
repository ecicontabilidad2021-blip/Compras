-- CreateEnum
CREATE TYPE "TipoFactura" AS ENUM ('A', 'B', 'C');

-- CreateEnum
CREATE TYPE "EstadoControl" AS ENUM ('OK', 'CON_DIFERENCIAS', 'DIFERENCIAS_APROBADAS');

-- CreateEnum
CREATE TYPE "EstadoPago" AS ENUM ('PENDIENTE', 'PROGRAMADA', 'PAGADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoDiferencia" AS ENUM ('PRECIO', 'CANTIDAD', 'NO_RECIBIDO', 'CUIT', 'TIPO_COMPROBANTE', 'TOTAL');

-- CreateTable
CREATE TABLE "Factura" (
    "id" TEXT NOT NULL,
    "proveedorId" TEXT NOT NULL,
    "ordenId" TEXT NOT NULL,
    "tipo" "TipoFactura" NOT NULL,
    "puntoVenta" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "cuitEmisor" TEXT NOT NULL,
    "cae" TEXT,
    "moneda" "Moneda" NOT NULL DEFAULT 'ARS',
    "tipoCambio" DECIMAL(12,4),
    "neto" DECIMAL(14,2) NOT NULL,
    "iva" DECIMAL(14,2) NOT NULL,
    "percepciones" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "estadoControl" "EstadoControl" NOT NULL,
    "aproboId" TEXT,
    "motivoAprobacion" TEXT,
    "estadoPago" "EstadoPago" NOT NULL DEFAULT 'PENDIENTE',
    "fechaEstimadaPago" TIMESTAMP(3) NOT NULL,
    "fechaProgramada" TIMESTAMP(3),
    "motivoAnulacion" TEXT,
    "cargoId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Factura_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacturaItem" (
    "id" TEXT NOT NULL,
    "facturaId" TEXT NOT NULL,
    "ordenItemId" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "precioUnitario" DECIMAL(14,2) NOT NULL,
    "alicuotaIva" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "FacturaItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiferenciaControl" (
    "id" TEXT NOT NULL,
    "facturaId" TEXT NOT NULL,
    "ordenItemId" TEXT,
    "tipo" "TipoDiferencia" NOT NULL,
    "esperado" TEXT NOT NULL,
    "facturado" TEXT NOT NULL,
    "importe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "detalle" TEXT NOT NULL,

    CONSTRAINT "DiferenciaControl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pago" (
    "id" TEXT NOT NULL,
    "facturaId" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL,
    "importe" DECIMAL(14,2) NOT NULL,
    "medio" TEXT NOT NULL,
    "referencia" TEXT,
    "usuarioId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pago_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Factura_estadoPago_fechaEstimadaPago_idx" ON "Factura"("estadoPago", "fechaEstimadaPago");

-- CreateIndex
CREATE UNIQUE INDEX "Factura_proveedorId_tipo_puntoVenta_numero_key" ON "Factura"("proveedorId", "tipo", "puntoVenta", "numero");

-- AddForeignKey
ALTER TABLE "Factura" ADD CONSTRAINT "Factura_proveedorId_fkey" FOREIGN KEY ("proveedorId") REFERENCES "Proveedor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Factura" ADD CONSTRAINT "Factura_ordenId_fkey" FOREIGN KEY ("ordenId") REFERENCES "OrdenCompra"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Factura" ADD CONSTRAINT "Factura_aproboId_fkey" FOREIGN KEY ("aproboId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Factura" ADD CONSTRAINT "Factura_cargoId_fkey" FOREIGN KEY ("cargoId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacturaItem" ADD CONSTRAINT "FacturaItem_facturaId_fkey" FOREIGN KEY ("facturaId") REFERENCES "Factura"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacturaItem" ADD CONSTRAINT "FacturaItem_ordenItemId_fkey" FOREIGN KEY ("ordenItemId") REFERENCES "OrdenCompraItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiferenciaControl" ADD CONSTRAINT "DiferenciaControl_facturaId_fkey" FOREIGN KEY ("facturaId") REFERENCES "Factura"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiferenciaControl" ADD CONSTRAINT "DiferenciaControl_ordenItemId_fkey" FOREIGN KEY ("ordenItemId") REFERENCES "OrdenCompraItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_facturaId_fkey" FOREIGN KEY ("facturaId") REFERENCES "Factura"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pago" ADD CONSTRAINT "Pago_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
