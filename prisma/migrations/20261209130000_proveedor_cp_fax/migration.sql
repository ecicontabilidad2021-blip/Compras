-- Datos del RI-12: código postal y fax del proveedor
ALTER TABLE "Proveedor" ADD COLUMN "codigoPostal" TEXT;
ALTER TABLE "Proveedor" ADD COLUMN "fax" TEXT;
