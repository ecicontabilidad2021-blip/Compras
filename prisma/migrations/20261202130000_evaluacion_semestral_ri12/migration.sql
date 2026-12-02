-- CreateEnum
CREATE TYPE "TipoEvaluacion" AS ENUM ('INICIAL', 'DESEMPENO');

-- CreateEnum
CREATE TYPE "Calificacion" AS ENUM ('EXCELENTE', 'APTO', 'APTO_SEGUIMIENTO', 'NO_APTO');

-- AlterTable
ALTER TABLE "EvaluacionProveedor" ADD COLUMN     "calificacion" "Calificacion",
ADD COLUMN     "criterios" JSONB,
ADD COLUMN     "requiereVisita" BOOLEAN,
ADD COLUMN     "tipo" "TipoEvaluacion" NOT NULL DEFAULT 'DESEMPENO',
ADD COLUMN     "total" INTEGER,
ALTER COLUMN "plazos" DROP NOT NULL,
ALTER COLUMN "calidad" DROP NOT NULL,
ALTER COLUMN "precio" DROP NOT NULL,
ALTER COLUMN "puntaje" DROP NOT NULL,
ALTER COLUMN "resultado" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Proveedor" ADD COLUMN     "anioAlta" INTEGER,
ADD COLUMN     "esCritico" BOOLEAN NOT NULL DEFAULT false;

-- Datos: las evaluaciones anteriores (escala 1 a 5) pasan a ser de desempeño del semestre en que se hicieron,
-- con una calificación equivalente. Si hubiera dos del mismo semestre, queda la más reciente.
UPDATE "EvaluacionProveedor"
SET "periodo" = to_char("fecha" AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY') ||
                CASE WHEN extract(month FROM "fecha" AT TIME ZONE 'America/Argentina/Buenos_Aires') <= 6 THEN '-S1' ELSE '-S2' END,
    "calificacion" = CASE WHEN "puntaje" >= 4 THEN 'EXCELENTE'::"Calificacion" WHEN "puntaje" >= 3 THEN 'APTO'::"Calificacion" ELSE 'NO_APTO'::"Calificacion" END
WHERE "puntaje" IS NOT NULL;

DELETE FROM "EvaluacionProveedor" a USING "EvaluacionProveedor" b
WHERE a."proveedorId" = b."proveedorId" AND a."tipo" = b."tipo" AND a."periodo" = b."periodo"
  AND (a."fecha" < b."fecha" OR (a."fecha" = b."fecha" AND a."id" < b."id"));

-- Sugerencia inicial: es crítico el proveedor que provee alguna categoría crítica (el comité puede cambiarlo).
UPDATE "Proveedor" p SET "esCritico" = true
WHERE EXISTS (SELECT 1 FROM "_ProveedorCategorias" pc JOIN "Categoria" c ON c."id" = pc."A" WHERE pc."B" = p."id" AND c."esCritica");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluacionProveedor_proveedorId_tipo_periodo_key" ON "EvaluacionProveedor"("proveedorId", "tipo", "periodo");

