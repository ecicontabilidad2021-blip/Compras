-- CreateEnum
CREATE TYPE "TipoMovimiento" AS ENUM ('INGRESO_RECEPCION', 'INVENTARIO_INICIAL', 'EGRESO_CONSUMO', 'EGRESO_UNIDAD', 'TRANSFERENCIA_SALIDA', 'TRANSFERENCIA_ENTRADA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO', 'BAJA_VENCIMIENTO', 'BAJA_ROTURA');

-- CreateTable
CREATE TABLE "StockProducto" (
    "id" TEXT NOT NULL,
    "sedeId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "cantidad" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "minimo" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "puntoPedido" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "objetivo" DECIMAL(12,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockProducto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockLote" (
    "id" TEXT NOT NULL,
    "sedeId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "loteId" TEXT,
    "cantidad" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "StockLote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MovimientoStock" (
    "id" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipo" "TipoMovimiento" NOT NULL,
    "sedeId" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "loteId" TEXT,
    "cantidad" DECIMAL(12,2) NOT NULL,
    "saldo" DECIMAL(12,2) NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "unidadId" TEXT,
    "recepcionId" TEXT,
    "transferenciaId" TEXT,
    "motivo" TEXT,
    "paciente" TEXT,
    "medico" TEXT,
    "receta" TEXT,

    CONSTRAINT "MovimientoStock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockProducto_sedeId_productoId_key" ON "StockProducto"("sedeId", "productoId");

-- CreateIndex
CREATE INDEX "StockLote_sedeId_productoId_idx" ON "StockLote"("sedeId", "productoId");

-- CreateIndex
CREATE INDEX "MovimientoStock_sedeId_productoId_fecha_idx" ON "MovimientoStock"("sedeId", "productoId", "fecha");

-- AddForeignKey
ALTER TABLE "StockProducto" ADD CONSTRAINT "StockProducto_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockProducto" ADD CONSTRAINT "StockProducto_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLote" ADD CONSTRAINT "StockLote_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLote" ADD CONSTRAINT "StockLote_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLote" ADD CONSTRAINT "StockLote_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "Lote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_sedeId_fkey" FOREIGN KEY ("sedeId") REFERENCES "Sede"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "Lote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_unidadId_fkey" FOREIGN KEY ("unidadId") REFERENCES "UnidadMovil"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MovimientoStock" ADD CONSTRAINT "MovimientoStock_recepcionId_fkey" FOREIGN KEY ("recepcionId") REFERENCES "Recepcion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
