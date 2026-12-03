-- Depuración de usuarios y roles (pedido del 03/12/2026). No borra nada: desactiva y ajusta.

-- 1) Usuarios de prueba (@eci.test): se desactivan, sólo si ya hay un administrador real activo
--    (para no dejar la app sin quien la administre). Bases nuevas: se cargan después, con el seed.
UPDATE "Usuario" SET "activo" = false
WHERE "email" LIKE '%@eci.test'
  AND EXISTS (
    SELECT 1 FROM "Usuario" u JOIN "UsuarioRol" r ON r."usuarioId" = u."id"
    WHERE r."rol" = 'ADMIN' AND u."activo" AND u."email" NOT LIKE '%@eci.test'
  );

-- 2) Gerencias, Compras, Tesorería y Administrador valen para todas las sedes: se quita la sede
--    (sin duplicar si el usuario ya tenía el mismo rol para todas).
DELETE FROM "UsuarioRol" a
WHERE a."rol" IN ('COMPRAS', 'GERENTE_OPERACIONES', 'DIRECCION', 'GERENTE_AF', 'TESORERIA', 'ADMIN')
  AND a."sedeId" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "UsuarioRol" b
    WHERE b."usuarioId" = a."usuarioId" AND b."rol" = a."rol"
      AND (b."sedeId" IS NULL OR (b."sedeId" IS NOT NULL AND b."id" < a."id"))
  );
UPDATE "UsuarioRol" SET "sedeId" = NULL
WHERE "rol" IN ('COMPRAS', 'GERENTE_OPERACIONES', 'DIRECCION', 'GERENTE_AF', 'TESORERIA', 'ADMIN') AND "sedeId" IS NOT NULL;

-- 3) Andrea De Lucca (farmacia) recibe la mercadería: Depósito/farmacia en todas las sedes.
INSERT INTO "UsuarioRol" ("id", "usuarioId", "rol", "sedeId")
SELECT 'rol_deposito_' || u."id", u."id", 'DEPOSITO', NULL
FROM "Usuario" u
WHERE lower(u."email") = 'andrea-deluca@eciemergencias.com'
  AND NOT EXISTS (SELECT 1 FROM "UsuarioRol" r WHERE r."usuarioId" = u."id" AND r."rol" = 'DEPOSITO' AND r."sedeId" IS NULL);

-- 4) Se saca el nivel «Responsable del centro de costo» (queda inactivo: se puede reactivar en Administración).
UPDATE "ReglaAprobacion" SET "activa" = false WHERE 'RESPONSABLE_CC' = ANY("roles");
