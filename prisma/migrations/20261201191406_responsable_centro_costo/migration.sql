-- AlterEnum
ALTER TYPE "Rol" ADD VALUE 'RESPONSABLE_CC';

-- AlterTable
ALTER TABLE "CentroCosto" ADD COLUMN     "responsableId" TEXT;

-- AddForeignKey
ALTER TABLE "CentroCosto" ADD CONSTRAINT "CentroCosto_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

