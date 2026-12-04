-- Centros de costo por sector (pedido del 04/12/2026): cada sector, y cada área sin sectores, que todavía no tenga
-- un centro de costo activo recibe uno. Numeración: el millar es el área y la centena el sector
-- (Operaciones 1000: Farmacia CC-1100, Movilidad CC-1200…). No se crea si el código ya existe; no se borra ni cambia nada.
-- Responsable: el jefe del sector o, si no tiene, el del área.
CREATE TEMP TABLE "_cc" ("codigo" TEXT, "area" TEXT);
INSERT INTO "_cc" VALUES
  ('CC-1100', 'Farmacia'), ('CC-1200', 'Movilidad'), ('CC-1300', 'Logística'), ('CC-1400', 'Operativa'), ('CC-1500', 'Sala de Radio'),
  ('CC-2100', 'Contabilidad'), ('CC-2200', 'Cobranzas'), ('CC-2300', 'Tesorería'), ('CC-2400', 'Compras'), ('CC-2500', 'CAC'),
  ('CC-3000', 'Recursos Humanos'),
  ('CC-4000', 'Calidad'),
  ('CC-5100', 'Ventas'), ('CC-5200', 'Ventas Corporativas'), ('CC-5300', 'Licitaciones'),
  ('CC-6000', 'Dirección Médica'),
  ('CC-7000', 'Gerencia General');

INSERT INTO "CentroCosto" ("id", "codigo", "nombre", "areaId", "responsableId", "activo")
SELECT 'cc_' || md5(c."codigo" || clock_timestamp()::text), c."codigo",
       CASE WHEN p."id" IS NULL THEN a."nombre" ELSE p."nombre" || ' – ' || a."nombre" END,
       a."id", coalesce(a."jefeId", p."jefeId"), true
FROM "_cc" c
JOIN "Area" a ON lower(translate(trim(a."nombre"), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = lower(translate(c."area", 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'))
LEFT JOIN "Area" p ON p."id" = a."padreId"
WHERE a."activa"
  AND NOT EXISTS (SELECT 1 FROM "Area" s WHERE s."padreId" = a."id")                     -- sólo sectores y áreas sin sectores
  AND NOT EXISTS (SELECT 1 FROM "CentroCosto" x WHERE x."areaId" = a."id" AND x."activo") -- que todavía no tengan uno
  AND NOT EXISTS (SELECT 1 FROM "CentroCosto" x WHERE x."codigo" = c."codigo");

DROP TABLE "_cc";
