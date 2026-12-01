-- Circuito de aprobación pedido por ECI (01/12/2026):
--   N1 jefe de área (siempre) · N2 responsable del centro de costo (siempre)
--   N3 gerente de operaciones (más de $500.000, ahora también arriba de $2.000.000)
--   N4 Dirección o GAF (más de $2.000.000)
-- Sólo toca las reglas con la forma que trae la instalación inicial; si ya se editaron a mano, no las cambia.

UPDATE "ReglaAprobacion" SET "nivel" = 4
WHERE "nivel" = 3 AND 'DIRECCION' = ANY("roles") AND 'GERENTE_AF' = ANY("roles");

UPDATE "ReglaAprobacion" SET "nivel" = 3, "montoHasta" = NULL
WHERE "nivel" = 2 AND "roles" = ARRAY['GERENTE_OPERACIONES']::"Rol"[] AND "montoHasta" = 2000000;

INSERT INTO "ReglaAprobacion" ("id", "nombre", "nivel", "montoDesde", "montoHasta", "roles", "activa")
SELECT 'regla_responsable_cc', 'Responsable del centro de costo', 2, 0, NULL, ARRAY['RESPONSABLE_CC']::"Rol"[], true
WHERE NOT EXISTS (SELECT 1 FROM "ReglaAprobacion" WHERE 'RESPONSABLE_CC' = ANY("roles"));

-- Responsables de los centros de costo de los datos de ejemplo (en una base real no coincide ningún email y no hace nada).
UPDATE "CentroCosto" c SET "responsableId" = u."id"
FROM (VALUES
  ('CC-100', 'jefe.operaciones@eci.test'), ('CC-101', 'base.godoycruz@eci.test'), ('CC-102', 'base.guaymallen@eci.test'),
  ('CC-103', 'base.lasheras@eci.test'), ('CC-104', 'jefe.operaciones@eci.test'), ('CC-105', 'jefe.operaciones@eci.test'),
  ('CC-200', 'coordinacion.medica@eci.test'), ('CC-300', 'flota@eci.test'), ('CC-400', 'gaf@eci.test'), ('CC-500', 'coordinacion.medica@eci.test')
) AS v(codigo, email)
JOIN "Usuario" u ON u."email" = v.email
WHERE c."codigo" = v.codigo AND c."responsableId" IS NULL;
