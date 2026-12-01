-- CreateEnum
CREATE TYPE "EstadoEmail" AS ENUM ('PENDIENTE', 'ENVIANDO', 'ENVIADO', 'SIMULADO', 'ERROR', 'NO_APLICA');

-- AlterTable
ALTER TABLE "Notificacion" DROP COLUMN "emailEnviado",
ADD COLUMN     "emailEnviadoEl" TIMESTAMP(3),
ADD COLUMN     "emailError" TEXT,
ADD COLUMN     "emailEstado" "EstadoEmail" NOT NULL DEFAULT 'NO_APLICA',
ADD COLUMN     "emailIntentos" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "recibeEmails" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "resumenDiario" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ultimoResumen" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Notificacion_emailEstado_idx" ON "Notificacion"("emailEstado");

