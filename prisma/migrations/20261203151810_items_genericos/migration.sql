-- AlterTable
ALTER TABLE "RecepcionItem" ADD COLUMN     "loteNumero" TEXT,
ADD COLUMN     "loteVencimiento" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SolicitudItem" ADD COLUMN     "categoriaId" TEXT;

-- AddForeignKey
ALTER TABLE "SolicitudItem" ADD CONSTRAINT "SolicitudItem_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "Categoria"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Los ítems de catálogo existentes toman la categoría de su producto.
UPDATE "SolicitudItem" si SET "categoriaId" = p."categoriaId"
FROM "Producto" p WHERE si."productoId" = p."id" AND si."categoriaId" IS NULL;
