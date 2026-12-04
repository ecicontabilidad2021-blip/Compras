-- Áreas y sectores (pedido del 04/12/2026). Un sector es un registro de "Area" con padreId: así los centros de costo
-- y las solicitudes que ya apuntan a un área siguen funcionando, y ahora pueden apuntar a un sector.
ALTER TABLE "Area" ADD COLUMN "padreId" TEXT;
ALTER TABLE "Area" ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Area" ADD CONSTRAINT "Area_padreId_fkey" FOREIGN KEY ("padreId") REFERENCES "Area"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Estructura pedida. Se compara el nombre sin mayúsculas ni tildes: lo que ya existe se reutiliza (conserva su jefe,
-- sus centros de costo y sus solicitudes) y lo que falta se crea. No se borra nada.
CREATE TEMP TABLE "_estructura" ("orden" INT, "nombre" TEXT, "padre" TEXT, "gerencia" "Rol");
INSERT INTO "_estructura" VALUES
  (1, 'Operaciones', NULL, 'GERENTE_OPERACIONES'),
  (2, 'Administración', NULL, 'GERENTE_AF'),
  (3, 'Recursos Humanos', NULL, 'DIRECCION'),
  (4, 'Calidad', NULL, 'DIRECCION'),
  (5, 'Comercial', NULL, 'DIRECCION'),
  (6, 'Dirección Médica', NULL, 'DIRECCION'),
  (7, 'Gerencia General', NULL, 'DIRECCION'),
  (10, 'Farmacia', 'Operaciones', NULL),
  (11, 'Movilidad', 'Operaciones', NULL),
  (12, 'Logística', 'Operaciones', NULL),
  (13, 'Operativa', 'Operaciones', NULL),
  (14, 'Sala de Radio', 'Operaciones', NULL),
  (20, 'Contabilidad', 'Administración', NULL),
  (21, 'Cobranzas', 'Administración', NULL),
  (22, 'Tesorería', 'Administración', NULL),
  (23, 'Compras', 'Administración', NULL),
  (24, 'CAC', 'Administración', NULL),
  (30, 'Ventas', 'Comercial', NULL),
  (31, 'Ventas Corporativas', 'Comercial', NULL),
  (32, 'Licitaciones', 'Comercial', NULL);

-- 1) Áreas: se crean las que faltan, con la gerencia de la que dependen (las existentes conservan la suya).
INSERT INTO "Area" ("id", "nombre", "gerencia", "updatedAt")
SELECT 'area_' || md5(e."nombre" || clock_timestamp()::text), e."nombre", e."gerencia", now()
FROM "_estructura" e
WHERE e."padre" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "Area" a WHERE lower(translate(trim(a."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(e."nombre", 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')));

-- 2) Sectores: se crean los que faltan…
INSERT INTO "Area" ("id", "nombre", "gerencia", "updatedAt")
SELECT 'area_' || md5(e."nombre" || clock_timestamp()::text), e."nombre", 'GERENTE_OPERACIONES', now()
FROM "_estructura" e
WHERE e."padre" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Area" a WHERE lower(translate(trim(a."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(e."nombre", 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')));

-- …y todos (nuevos o existentes) quedan dentro de su área, con la gerencia de esa área.
UPDATE "Area" s
SET "padreId" = p."id", "gerencia" = p."gerencia"
FROM "_estructura" e, "Area" p
WHERE e."padre" IS NOT NULL
  AND lower(translate(trim(s."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(e."nombre", 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'))
  AND lower(translate(trim(p."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(e."padre", 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'))
  AND s."id" <> p."id";

DROP TABLE "_estructura";
