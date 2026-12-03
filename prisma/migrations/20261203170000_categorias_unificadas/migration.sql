-- Unifica las categorías de compra: 8 grupos con sus subcategorías (src/lib/categoriasEstandar.ts).
-- Las categorías anteriores (datos de ejemplo del MVP y planilla RI-12) se FUSIONAN en la nueva:
-- productos, rubros de proveedores, ítems de solicitudes, reglas de aprobación y subcategorías pasan
-- a la categoría nueva y la vieja se elimina. Cada fusión queda en la auditoría. No se borra otra cosa.

CREATE TEMP TABLE cat_std (nombre TEXT, grupo TEXT, critica BOOLEAN, lote BOOLEAN, servicio BOOLEAN);
INSERT INTO cat_std VALUES
  ('Medicamentos',                           'Insumos y equipamiento médico', true,  true,  false),
  ('Descartables y materiales',              'Insumos y equipamiento médico', true,  true,  false),
  ('Oxígeno medicinal',                      'Insumos y equipamiento médico', true,  true,  false),
  ('Baterías, electrodos y accesorios',      'Insumos y equipamiento médico', true,  true,  false),
  ('Compra de equipos biomédicos',           'Insumos y equipamiento médico', true,  false, false),
  ('Mantenimiento y calibración de equipos', 'Insumos y equipamiento médico', true,  false, true),
  ('Residuos patológicos',                   'Insumos y equipamiento médico', true,  false, true),
  ('Mantenimiento y repuestos de unidades',  'Flota y movilidad', true,  false, false),
  ('Neumáticos',                             'Flota y movilidad', true,  false, false),
  ('Combustible y lubricantes',              'Flota y movilidad', true,  false, false),
  ('Seguros y patentes',                     'Flota y movilidad', false, false, true),
  ('Habilitaciones y revisión técnica',      'Flota y movilidad', false, false, true),
  ('Lavado y desinfección',                  'Flota y movilidad', false, false, true),
  ('Carrozado y equipamiento sanitario',     'Flota y movilidad', false, false, false),
  ('Mantenimiento edilicio',                 'Edificios e instalaciones', false, false, false),
  ('Limpieza',                               'Edificios e instalaciones', false, false, false),
  ('Matafuegos e higiene y seguridad',       'Edificios e instalaciones', false, false, true),
  ('Mobiliario y equipamiento de bases',     'Edificios e instalaciones', false, false, false),
  ('Telefonía fija y móvil',                 'Tecnología y comunicaciones', true,  false, true),
  ('Radiocomunicaciones',                    'Tecnología y comunicaciones', true,  false, false),
  ('Internet',                               'Tecnología y comunicaciones', true,  false, true),
  ('Software, licencias y GPS',              'Tecnología y comunicaciones', true,  false, true),
  ('Hardware y soporte informático',         'Tecnología y comunicaciones', false, false, false),
  ('Capacitación (RCP, soporte vital)',      'Personal', false, false, true),
  ('Uniformes',                              'Personal', false, false, false),
  ('Exámenes médicos laborales',             'Personal', false, false, true),
  ('Elementos de protección personal',       'Personal', false, false, false),
  ('Lavado y confección textil',             'Personal', false, false, true),
  ('Movilidad y viáticos',                   'Personal', false, false, true),
  ('Librería y cafetería',                   'Administración y comercial', false, false, false),
  ('Imprenta',                               'Administración y comercial', false, false, true),
  ('Publicidad y marketing',                 'Administración y comercial', false, false, true),
  ('Eventos y patrocinios',                  'Administración y comercial', false, false, true),
  ('Viáticos y representación',              'Administración y comercial', false, false, true),
  ('Servicios públicos',                     'Servicios generales y profesionales', false, false, true),
  ('Seguros generales',                      'Servicios generales y profesionales', false, false, true),
  ('Alquileres',                             'Servicios generales y profesionales', false, false, true),
  ('Honorarios profesionales',               'Servicios generales y profesionales', false, false, true),
  ('Fletes, mensajería y correo',            'Servicios generales y profesionales', false, false, true),
  ('Varios',                                 'Otros', false, false, false);

-- Nombre comparable: minúsculas, sin acentos ni espacios de más.
CREATE TEMP TABLE cat_alias (alias TEXT, destino TEXT);
INSERT INTO cat_alias VALUES
  ('Combustible', 'Combustible y lubricantes'),
  ('Combustibles', 'Combustible y lubricantes'),
  ('Oxígeno', 'Oxígeno medicinal'),
  ('Oxígeno y gases medicinales', 'Oxígeno medicinal'),
  ('Descartables', 'Descartables y materiales'),
  ('Descartables e insumos médicos', 'Descartables y materiales'),
  ('Equipamiento médico', 'Compra de equipos biomédicos'),
  ('Equipamiento biomédico', 'Compra de equipos biomédicos'),
  ('Mantenimiento de equipos médicos', 'Mantenimiento y calibración de equipos'),
  ('Servicios técnicos', 'Mantenimiento y calibración de equipos'),
  ('Artículos de oficina', 'Librería y cafetería'),
  ('Papelería', 'Librería y cafetería'),
  ('Repuestos y servicios de flota', 'Mantenimiento y repuestos de unidades'),
  ('Repuestos y reparaciones unidades móviles', 'Mantenimiento y repuestos de unidades'),
  ('Electricidad de unidades móviles', 'Mantenimiento y repuestos de unidades'),
  ('Lavado y fabricación textil', 'Lavado y confección textil'),
  ('Mantenimiento edificios', 'Mantenimiento edilicio'),
  ('Comunicaciones', 'Telefonía fija y móvil'),
  ('TIC', 'Hardware y soporte informático');

CREATE FUNCTION pg_temp.norm(t TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS
$$ SELECT lower(regexp_replace(btrim(translate(t, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '\s+', ' ', 'g')) $$;

-- 1. Grupos (sin marcas, en la raíz).
INSERT INTO "Categoria" ("id", "nombre", "esCritica", "exigeLote", "esServicio")
SELECT 'catg_' || md5(g.grupo), g.grupo, false, false, false
FROM (SELECT DISTINCT grupo FROM cat_std) g
WHERE NOT EXISTS (SELECT 1 FROM "Categoria" c WHERE pg_temp.norm(c."nombre") = pg_temp.norm(g.grupo));

UPDATE "Categoria" c SET "padreId" = NULL, "esCritica" = false, "exigeLote" = false, "esServicio" = false
WHERE pg_temp.norm(c."nombre") IN (SELECT pg_temp.norm(grupo) FROM cat_std);

-- 2. Subcategorías: se crean las que faltan y todas toman su grupo y sus marcas.
INSERT INTO "Categoria" ("id", "nombre", "esCritica", "exigeLote", "esServicio")
SELECT 'cats_' || md5(s.nombre), s.nombre, s.critica, s.lote, s.servicio
FROM cat_std s
WHERE NOT EXISTS (SELECT 1 FROM "Categoria" c WHERE pg_temp.norm(c."nombre") = pg_temp.norm(s.nombre));

UPDATE "Categoria" c
SET "nombre" = s.nombre, "esCritica" = s.critica, "exigeLote" = s.lote, "esServicio" = s.servicio, "padreId" = g."id"
FROM cat_std s JOIN "Categoria" g ON pg_temp.norm(g."nombre") = pg_temp.norm(s.grupo)
WHERE pg_temp.norm(c."nombre") = pg_temp.norm(s.nombre);

-- Id de cada categoría estándar.
CREATE TEMP TABLE cat_id AS
SELECT s.nombre, c."id" FROM cat_std s JOIN "Categoria" c ON pg_temp.norm(c."nombre") = pg_temp.norm(s.nombre);

-- 3. Rubros de proveedores que una categoría vieja repartía en varias nuevas (según el proveedor).
--    reemplaza = true: el proveedor deja la categoría vieja (no pasa al destino general).
CREATE TEMP TABLE prov_regla (origen TEXT, patron TEXT, destino TEXT, reemplaza BOOLEAN);
INSERT INTO prov_regla VALUES
  ('TIC', '%bejerman%', 'Software, licencias y GPS', true),
  ('TIC', '%zenvia%', 'Software, licencias y GPS', true),
  ('Comunicaciones', '%telecom%', 'Internet', false),
  ('Varios', 'edemsa%', 'Servicios públicos', true),
  ('Varios', 'tysa%', 'Residuos patológicos', true),
  ('Varios', 'gisis%', 'Matafuegos e higiene y seguridad', true), -- servicio de cámaras
  ('Varios', 'blo %', 'Software, licencias y GPS', true),
  ('Varios', '%wara%', 'Software, licencias y GPS', true),
  ('Varios', 'itc', 'Internet', true),
  ('Varios', 'itc %', 'Internet', true),
  ('Papelería', '%imprenta%', 'Imprenta', true),
  ('Papelería', 'basa', 'Imprenta', true),
  ('Papelería', 'basa %', 'Imprenta', true),
  ('Repuestos y reparaciones unidades móviles', '%neumatic%', 'Neumáticos', true),
  ('Repuestos y servicios de flota', '%neumatic%', 'Neumáticos', true);

CREATE TEMP TABLE prov_mov AS
SELECT DISTINCT pc."A" AS origen_id, pc."B" AS prov_id, d."id" AS destino_id, r.reemplaza
FROM prov_regla r
JOIN "Categoria" o ON pg_temp.norm(o."nombre") = pg_temp.norm(r.origen)
JOIN "_ProveedorCategorias" pc ON pc."A" = o."id"
JOIN "Proveedor" p ON p."id" = pc."B" AND pg_temp.norm(p."razonSocial") LIKE r.patron
JOIN cat_id d ON d.nombre = r.destino;

INSERT INTO "_ProveedorCategorias" ("A", "B") SELECT destino_id, prov_id FROM prov_mov ON CONFLICT DO NOTHING;
DELETE FROM "_ProveedorCategorias" pc USING prov_mov m
WHERE m.reemplaza AND pc."A" = m.origen_id AND pc."B" = m.prov_id;

-- 4. Fusión: cada categoría vieja pasa entera a su reemplazo.
CREATE TEMP TABLE cat_fusion AS
SELECT o."id" AS origen_id, o."nombre" AS origen_nombre, d."id" AS destino_id, d.nombre AS destino_nombre
FROM "Categoria" o
JOIN cat_alias a ON pg_temp.norm(o."nombre") = pg_temp.norm(a.alias)
JOIN cat_id d ON d.nombre = a.destino
WHERE o."id" <> d."id";

UPDATE "Producto" t SET "categoriaId" = f.destino_id FROM cat_fusion f WHERE t."categoriaId" = f.origen_id;
UPDATE "SolicitudItem" t SET "categoriaId" = f.destino_id FROM cat_fusion f WHERE t."categoriaId" = f.origen_id;
UPDATE "ReglaAprobacion" t SET "categoriaId" = f.destino_id FROM cat_fusion f WHERE t."categoriaId" = f.origen_id;
UPDATE "Categoria" t SET "padreId" = f.destino_id FROM cat_fusion f WHERE t."padreId" = f.origen_id;
INSERT INTO "_ProveedorCategorias" ("A", "B")
SELECT f.destino_id, pc."B" FROM "_ProveedorCategorias" pc JOIN cat_fusion f ON pc."A" = f.origen_id
ON CONFLICT DO NOTHING;
DELETE FROM "_ProveedorCategorias" pc USING cat_fusion f WHERE pc."A" = f.origen_id;

INSERT INTO "EventoAuditoria" ("id", "entidad", "entidadId", "usuarioId", "accion", "detalle", "createdAt")
SELECT 'audcat_' || md5(f.origen_id), 'Categoria', f.destino_id, NULL,
       'Fusionó la categoría «' || f.origen_nombre || '» en «' || f.destino_nombre || '» (unificación de categorías)',
       jsonb_build_object('origen', f.origen_nombre, 'origenId', f.origen_id), CURRENT_TIMESTAMP
FROM cat_fusion f;

DELETE FROM "Categoria" c USING cat_fusion f WHERE c."id" = f.origen_id;

-- 5. Productos que ahora tienen una subcategoría más precisa.
UPDATE "Producto" p SET "categoriaId" = (SELECT "id" FROM cat_id WHERE nombre = 'Neumáticos')
WHERE p."categoriaId" = (SELECT "id" FROM cat_id WHERE nombre = 'Mantenimiento y repuestos de unidades')
  AND (pg_temp.norm(p."descripcion") LIKE 'cubierta%' OR pg_temp.norm(p."descripcion") LIKE '%neumatic%');
UPDATE "Producto" p SET "categoriaId" = (SELECT "id" FROM cat_id WHERE nombre = 'Combustible y lubricantes')
WHERE p."categoriaId" = (SELECT "id" FROM cat_id WHERE nombre = 'Mantenimiento y repuestos de unidades')
  AND (pg_temp.norm(p."descripcion") LIKE 'aceite%' OR pg_temp.norm(p."descripcion") LIKE '%lubricante%');
UPDATE "Producto" p SET "categoriaId" = (SELECT "id" FROM cat_id WHERE nombre = 'Baterías, electrodos y accesorios')
WHERE p."categoriaId" = (SELECT "id" FROM cat_id WHERE nombre = 'Descartables y materiales')
  AND pg_temp.norm(p."descripcion") LIKE 'electrodo%';

-- Los ítems de catálogo siguen la categoría de su producto.
UPDATE "SolicitudItem" si SET "categoriaId" = p."categoriaId"
FROM "Producto" p WHERE si."productoId" = p."id" AND si."categoriaId" IS DISTINCT FROM p."categoriaId";

DROP TABLE cat_std, cat_alias, cat_id, prov_regla, prov_mov, cat_fusion;
DROP FUNCTION pg_temp.norm(TEXT);
