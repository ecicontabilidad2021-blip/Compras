-- Comparativa de presupuestos: definición de Compras y justificación
ALTER TABLE "Solicitud" ADD COLUMN "comparativaRequerida" BOOLEAN;
ALTER TABLE "Solicitud" ADD COLUMN "motivoSinComparativa" TEXT;
ALTER TABLE "Solicitud" ADD COLUMN "justificacionCompra" TEXT;

-- Tipo de archivo de los adjuntos (para ver PDF e imágenes en el navegador)
ALTER TABLE "Adjunto" ADD COLUMN "tipo" TEXT;
