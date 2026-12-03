-- Unifica los roles Solicitante y Jefe de área en uno solo (JEFE_AREA, «Jefatura (solicitante)»).
-- Cada asignación de Solicitante pasa a Jefatura con la misma sede; si el usuario ya tenía Jefatura
-- en esa sede (o para todas), no se duplica. Ninguna asignación se pierde. Luego se quita SOLICITANTE del enum.

-- 1) Asignaciones: Solicitante -> Jefatura, sin duplicar.
DELETE FROM "UsuarioRol" s
WHERE s."rol" = 'SOLICITANTE'
  AND EXISTS (
    SELECT 1 FROM "UsuarioRol" j
    WHERE j."usuarioId" = s."usuarioId" AND j."rol" = 'JEFE_AREA'
      AND (j."sedeId" IS NOT DISTINCT FROM s."sedeId" OR j."sedeId" IS NULL)
  );
UPDATE "UsuarioRol" SET "rol" = 'JEFE_AREA' WHERE "rol" = 'SOLICITANTE';

-- 2) Reglas y aprobaciones que mencionaran Solicitante (no debería haber): pasan a Jefatura.
UPDATE "ReglaAprobacion" SET "roles" = array_replace("roles", 'SOLICITANTE'::"Rol", 'JEFE_AREA'::"Rol") WHERE 'SOLICITANTE' = ANY("roles");
UPDATE "Aprobacion" SET "roles" = array_replace("roles", 'SOLICITANTE'::"Rol", 'JEFE_AREA'::"Rol") WHERE 'SOLICITANTE' = ANY("roles");

-- 3) Rol sin SOLICITANTE.
CREATE TYPE "Rol_new" AS ENUM ('COMPRAS', 'JEFE_AREA', 'GERENTE_OPERACIONES', 'DIRECCION', 'GERENTE_AF', 'DEPOSITO', 'TESORERIA', 'ADMIN', 'RESPONSABLE_CC');
ALTER TABLE "UsuarioRol" ALTER COLUMN "rol" TYPE "Rol_new" USING ("rol"::text::"Rol_new");
ALTER TABLE "ReglaAprobacion" ALTER COLUMN "roles" TYPE "Rol_new"[] USING ("roles"::text[]::"Rol_new"[]);
ALTER TABLE "Aprobacion" ALTER COLUMN "roles" TYPE "Rol_new"[] USING ("roles"::text[]::"Rol_new"[]);
DROP TYPE "Rol";
ALTER TYPE "Rol_new" RENAME TO "Rol";
