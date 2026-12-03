-- Cada área indica de qué gerencia depende; esa gerencia aprueba desde $500.000 (el nivel que antes era siempre
-- del gerente de operaciones) y reemplaza al jefe cuando el jefe es quien pide.
ALTER TABLE "Area" ADD COLUMN "gerencia" "Rol" NOT NULL DEFAULT 'GERENTE_OPERACIONES';

-- Asignación inicial por nombre (se puede cambiar en Administración → Datos de la empresa).
-- Farmacia, Movilidad, Operaciones/Operativa y Sala de Radio quedan en Operaciones (valor por defecto).
UPDATE "Area" SET "gerencia" = 'GERENTE_AF' WHERE lower("nombre") LIKE 'administraci%';
UPDATE "Area" SET "gerencia" = 'DIRECCION' WHERE lower("nombre") LIKE 'gerencia general%' OR lower("nombre") LIKE 'direcci%';

-- El nivel 3 de las reglas pasa a llamarse «Gerencia del área» (sólo si conserva el nombre original).
UPDATE "ReglaAprobacion" SET "nombre" = 'Gerencia del área' WHERE "nombre" = 'Gerente de operaciones';
