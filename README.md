# Compras – ECI Emergencias Médicas

Sistema web de compras para una empresa de emergencias médicas prehospitalarias: solicitudes, aprobaciones por niveles, cotizaciones con cuadro comparativo, órdenes de compra (PDF y email), recepción con lote y vencimiento, y registro de proveedores.

Incluye el **MVP** y la **fase 2 (stock y vencimientos)**. Facturación con control de 3 vías, pagos, dashboard y reportes quedan para la fase 3.

Stack: Next.js 15 (App Router, Server Actions) + TypeScript + Tailwind CSS 4, PostgreSQL con Prisma 6.

## Instalación

Requisitos: Node.js 20 o superior y PostgreSQL 14 o superior (o Docker).

```bash
# 1. Dependencias
npm install

# 2. Base de datos (si no tenés PostgreSQL instalado)
docker compose up -d

# 3. Variables de entorno
cp .env.example .env        # revisá DATABASE_URL y cambiá AUTH_SECRET

# 4. Tablas y datos de ejemplo
npx prisma migrate deploy
npm run db:seed

# 5. Levantar
npm run dev                 # desarrollo en http://localhost:3000
# o, para producción:
npm run build && npm start
```

`npm run db:reset` borra todo, vuelve a crear las tablas y recarga los datos de ejemplo.

### Email

Si `SMTP_HOST` está vacío, los emails (avisos de aprobación, pedidos de cotización y OC al proveedor) no se envían: se escriben en la consola del servidor. Para enviarlos de verdad, completá `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM` en `.env`.

### Adjuntos

Los archivos se guardan en la carpeta `uploads/` del servidor (máximo 10 MB por archivo). En producción conviene montarla en un disco persistente con backup.

## Usuarios de prueba

Contraseña de todos: `compras123`. Los datos son inventados (sedes en Mendoza, CUIT y patentes ficticios).

| Email | Rol | Sede |
| --- | --- | --- |
| admin@eci.test | Administrador | Todas |
| compras@eci.test | Responsable de compras | Todas |
| farmacia@eci.test | Encargado de farmacia (solicitante y depósito) | Casa Central |
| deposito@eci.test | Depósito/farmacia (segunda firma de controlados) | Casa Central |
| coordinacion.medica@eci.test | Coordinadora médica, jefa de Farmacia y Dirección médica | Todas |
| flota@eci.test | Jefe de flota, jefe de Movilidad | Todas |
| jefe.operaciones@eci.test | Jefe del área Operaciones | Todas |
| base.godoycruz@eci.test, base.guaymallen@eci.test, base.lasheras@eci.test | Jefes de base (solicitan y reciben) | Su base |
| gerencia.operaciones@eci.test | Gerente de operaciones | Todas |
| gaf@eci.test | Gerente de administración y finanzas | Todas |
| direccion@eci.test | Dirección | Todas |
| tesoreria@eci.test | Tesorería | Todas |

El seed deja 12 solicitudes en distintos estados (borrador, en aprobación, urgente, observada, aprobada, en cotización con comparativo, OC enviada, recibida parcial, crítica con ratificación pendiente, controlados esperando segunda firma, cerrada y rechazada).

## Recorrido sugerido

1. Entrá como `base.godoycruz@eci.test` desde el celular y creá una solicitud para la UTIM 02.
2. Entrá como `jefe.operaciones@eci.test` y aprobala desde **Aprobaciones**.
3. Entrá como `compras@eci.test`: pedí cotización a dos proveedores, cargá los precios, mirá el comparativo, adjudicá y emití la OC. Descargá el PDF o enviala por email.
4. Volvé como `base.godoycruz@eci.test` y registrá la recepción (lote y vencimiento son obligatorios para insumos médicos).
5. Como `deposito@eci.test`, validá en **Recepciones** la entrega de psicofármacos que registró farmacia.
6. Como `gerencia.operaciones@eci.test`, ratificá la compra crítica SC-2026-00009.

## Stock y vencimientos (fase 2)

- **Stock por sede y por lote.** La recepción de una OC ingresa el stock automáticamente, con su lote y vencimiento (si es de controlados, recién cuando la valida el segundo usuario).
- **Movimientos:** entrega a unidad móvil (reposición de caja), consumo, transferencia entre sedes, recuento/ajuste de inventario (PES-03 6.3.2.9), baja por vencimiento y baja por rotura. Las salidas toman primero el lote que vence antes (FEFO) y nunca usan lotes vencidos; no se permite stock negativo.
- **Mínimo, punto de pedido y objetivo** por producto y sede. Al llegar al punto de pedido avisa a depósito y Compras, y aparece en **Reposición sugerida**, que descuenta lo que ya está pedido (solicitudes abiertas y OC sin recibir) y arma la solicitud en un clic.
- **Vencimientos:** vencidos, a 30 días y a 60 días (el PES-03 6.3.2.5 pide retirar dos meses antes), con baja en un clic. Se ven en el inicio y en el menú.
- **Libro de psicofármacos y estupefacientes:** todo movimiento de un controlado exige médico, receta o ficha y paciente o servicio, y queda en el libro con entradas, salidas, saldo, quién registró y quién validó. Se filtra por sede y fechas y se imprime desde el navegador.

Para probarlo: `farmacia@eci.test` (Casa Central) o `base.lasheras@eci.test` (tiene un lote de atropina vencido), menú **Stock**.

## Circuito de la solicitud

Borrador → En aprobación → Aprobada → En cotización → Adjudicada → OC emitida → Recibida parcial → Recibida → Cerrada, con desvíos a Observada (vuelve al solicitante), Rechazada y Cancelada. Una **Crítica** salta la aprobación previa (Compra crítica en curso), permite compra directa y genera una aprobación posterior que se ratifica u objeta sin frenar la compra.

## Decisiones de diseño

- **Fuente del circuito: PES-03, adaptado.** El jefe de área aprueba siempre (como dice el PES-03) y la solicitud escala según el monto: de $500.000 a $2.000.000 suma al gerente de operaciones; más de $2.000.000 suma a Dirección o a la GAF (cualquiera de los dos). Los niveles, montos y categorías se editan en **Administración**.
- **Nadie aprueba su propia solicitud.** Si el jefe del área es quien pide, ese nivel lo aprueba el gerente de operaciones.
- **Montos sin IVA.** Las reglas de aprobación, el mínimo de cotizaciones y la tolerancia comparan importes netos en pesos. Los precios en USD se convierten con el tipo de cambio cargado en Administración.
- **Reaprobación automática.** Si la cotización adjudicada supera lo aprobado en más del 10 % (parámetro), la solicitud vuelve a aprobación con el nuevo monto.
- **Cotizaciones.** Arriba de $500.000 hacen falta 2 cotizaciones recibidas (parámetros). Elegir una que no es la más barata exige justificación. Las críticas no tienen mínimo.
- **Registro de proveedores (PES-03 6.2).** Para categorías críticas sólo se compra a proveedores aprobados por el comité; a un potencial se le puede comprar en categorías no críticas. Suspendidos y dados de baja quedan bloqueados.
- **Psicofármacos (PES-03 6.3.2.6).** Sólo se compran a proveedores marcados como farmacia y con la receta adjunta a la solicitud. La recepción la confirman dos usuarios distintos de depósito y recién ahí impacta en la OC.
- **Recepción.** Lote, vencimiento y estado son obligatorios en categorías médicas; no se aceptan lotes vencidos; los rechazos piden motivo. Los lotes quedan guardados para el stock de la fase 2.
- **Numeración correlativa sin huecos** (`SC-2026-00001`, `OC-0001-00000001`) con una tabla de secuencias dentro de la misma transacción.
- **Auditoría.** Cada acción queda en `EventoAuditoria` con usuario, fecha, estado anterior y nuevo y detalle; se ve como historial en cada documento. Nada se borra: se cancela o anula con motivo.
- **Permisos por rol y por sede.** Un usuario puede tener varios roles, cada uno para una sede o para todas. Los jefes de base sólo ven su base.
- **Libro de controlados = movimientos de stock.** En lugar de una tabla aparte, el libro es la vista de `MovimientoStock` filtrada por productos controlados, con los campos de médico, receta y paciente. Así el saldo del libro y el del stock nunca pueden diferir.
- **Fechas y moneda.** Se guardan en UTC y se muestran en hora de Argentina con formato dd/mm/aaaa y $ 1.234.567,89.

## Estructura

```
prisma/schema.prisma      modelo de datos
prisma/seed.ts            datos de ejemplo (usa las mismas reglas de negocio)
src/lib/solicitudes.ts    solicitud y circuito de aprobación
src/lib/compras.ts        cotizaciones, adjudicación, OC
src/lib/recepcion.ts      recepción, lotes, doble validación
src/lib/stock.ts          stock por sede y lote, FEFO, reposición, vencimientos
src/lib/pdf.tsx           PDF de la OC
src/app/(app)/            pantallas
src/app/actions/          server actions
```

## Pendiente para las próximas fases

- Fase 3: facturas A/B/C con control de 3 vías, programación de pagos, dashboard con tiempos por etapa y gasto, reportes a Excel y PDF.
- Mejoras del MVP: partir una solicitud en varias OC (el modelo ya lo admite), bloquear OC a proveedores con habilitación vencida, almacenamiento de adjuntos en la nube.
