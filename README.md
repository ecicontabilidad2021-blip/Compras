# Compras – ECI Emergencias Médicas

Sistema web de compras para una empresa de emergencias médicas prehospitalarias: solicitudes, aprobaciones por niveles, cotizaciones con cuadro comparativo, órdenes de compra (PDF y email), recepción con lote y vencimiento, stock, facturación con control de 3 vías, pagos, dashboard y reportes.

Incluye el **MVP**, la **fase 2 (stock y vencimientos)** y la **fase 3 (facturas, pagos, dashboard y reportes)**.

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

### Publicar en Vercel (sin instalar nada)

1. Entrá a vercel.com con tu cuenta de GitHub e importá el repositorio.
2. En el proyecto, **Storage → Create Database → Neon** (plan gratuito) y conectala: Vercel agrega `DATABASE_URL` y `DATABASE_URL_UNPOOLED` solo.
3. En **Settings → Environment Variables** agregá `AUTH_SECRET` (una clave larga al azar). Para emails, también las variables `SMTP_*` y `CRON_SECRET` (ver Email).
4. **Deployments → Redeploy.** El build (`npm run vercel-build`) aplica las migraciones y, si la base está vacía, carga los datos de ejemplo. Nunca borra datos existentes.

Para que los adjuntos (presupuestos, recetas, facturas) no se pierdan, en el proyecto de Vercel andá a **Storage → Create Storage → Blob**, elegí acceso **Private** y conectalo al proyecto en todos los entornos; después **Redeploy**. Vercel agrega solo las credenciales (`BLOB_STORE_ID` / `BLOB_READ_WRITE_TOKEN`) y la app empieza a guardar ahí. Sin Blob store, en Vercel los adjuntos van a `/tmp` y se pierden cuando el servidor se reinicia. En Vercel cada archivo puede pesar hasta 4 MB. El plan gratuito de Vercel es para uso no comercial; para usarlo en la operación real corresponde el plan Pro u otro hosting.

`npm run db:reset` borra todo, vuelve a crear las tablas y recarga los datos de ejemplo.

### Email

- **Avisos al momento** (aprobaciones, cotizaciones, OC, recepciones, facturas con diferencias, etc.): además de la notificación en la app, se manda un email con formato y un botón al documento. No frenan la operación: quedan en una bandeja de salida (tabla `Notificacion`) y se envían apenas termina la respuesta; si el servidor de correo falla, se reintentan hasta 5 veces.
- **Resumen diario** (lunes a sábado a las 7 h, por Vercel Cron en `vercel.json`): a cada usuario le llega lo que tiene pendiente según su rol (aprobaciones, solicitudes para cotizar, cotizaciones sin respuesta, recepciones a validar, OC atrasadas, stock bajo mínimo, vencimientos, pagos que vencen y facturas con diferencias). Si no tiene nada, no se manda.
- Cada usuario elige qué recibir en **Notificaciones → Preferencias de email**, y puede pedir el resumen en el momento. En **Administración → Emails** se ve si el servidor de correo está configurado, el estado de los envíos y se puede mandar un email de prueba.

Si `SMTP_HOST` está vacío, los emails no se envían: se escriben en la consola del servidor. Para enviarlos de verdad, completá `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `SMTP_FROM` (sirve una cuenta de Google Workspace con contraseña de aplicación, o un servicio como Resend o Brevo). Para el resumen diario en Vercel, cargá también `CRON_SECRET` con una clave al azar.

### Adjuntos

Si hay un Blob store de Vercel conectado (variables `BLOB_STORE_ID` o `BLOB_READ_WRITE_TOKEN`), los archivos se guardan ahí en modo privado: sólo se descargan desde la app, con sesión y permiso sobre el documento. Si no, se guardan en la carpeta `uploads/` del servidor (máximo 10 MB por archivo; 4 MB en Vercel). Los adjuntos que ya estaban en disco se siguen leyendo de disco.

## Usuarios de prueba

Contraseña de todos: `compras123`. Los datos son inventados (sedes en Mendoza, CUIT y patentes ficticios).

| Email | Rol | Sede |
| --- | --- | --- |
| admin@eci.test | Administrador | Todas |
| compras@eci.test | Responsable de compras | Todas |
| farmacia@eci.test | Encargado de farmacia (solicitante y depósito) | Casa Central |
| deposito@eci.test | Farmacia (segunda firma de controlados) | Casa Central |
| coordinacion.medica@eci.test | Coordinadora médica, jefa de Farmacia y Dirección médica | Todas |
| flota@eci.test | Jefe de flota, jefe de Movilidad | Todas |
| jefe.operaciones@eci.test | Jefe del área Operaciones (aprueba los sectores sin jefe propio, como Operativa) | Todas |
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

## Facturas, pagos, dashboard y reportes (fase 3)

> **Módulo desactivado por defecto.** Por ahora la empresa no usa facturas y pagos en el sistema. Se prende y se apaga desde **Administración → Parámetros → «Módulo de facturas y pagos»** (clave `MODULO_FACTURACION`, valores `NO` / `SI`), sin redeploy.
>
> Con el módulo **apagado**: desaparece «Facturas y pagos» del menú y sus pantallas (`/facturas/...`) devuelven «no encontrada»; el legajo de pago y las acciones de carga, control y pago quedan bloqueados; el dashboard no muestra las etapas «Facturación» y «Pago» ni las alertas de pagos vencidos y facturas con diferencias; el reporte «Facturas y pagos» no se ofrece; el resumen diario no incluye pagos ni diferencias; y la ficha del proveedor no muestra «Facturas con diferencias». El circuito de compra termina en la recepción: la OC queda **Recibida** y Compras cierra la solicitud, igual que antes (nunca dependió de la factura).
>
> No se borra código ni datos: las tablas `Factura`, `Pago` y `DiferenciaControl` siguen en la base, y al prender el parámetro todo vuelve a aparecer tal cual. Para probar la fase 3 con los datos de ejemplo, prender el parámetro primero.

- **Carga de factura contra la OC.** Tesorería elige la OC, carga tipo (A/B/C), punto de venta, número, fecha, CUIT, CAE, percepciones y, por renglón, cantidad, precio neto e IVA. No se puede cargar dos veces la misma factura del mismo proveedor.
- **Control de 3 vías (OC – recepción – factura)** al guardar: CUIT igual al del proveedor, tipo de comprobante acorde a su condición de IVA (RI → A, monotributo → C), cantidad facturada no mayor a lo recibido menos lo ya facturado (también detecta lo facturado sin recibir) y precio dentro de la tolerancia contra la OC (parámetro `TOLERANCIA_PRECIO_FACTURA`, 1 %). Cada diferencia queda con lo esperado, lo facturado y el impacto en pesos.
- **Diferencias:** bloquean el pago hasta que la GAF las aprueba con un motivo (tiene que ser alguien distinto de quien cargó la factura), o se anula la factura. Se avisa a la GAF y a Compras.
- **Pagos:** la fecha estimada sale de la condición de pago de la OC ("30 días fecha factura", "contado", etc.). Tesorería programa la fecha, registra pagos totales o parciales (medio y referencia) y la factura pasa a Pagada al cubrir el total. El listado muestra pagos vencidos, próximos 7 días y de 8 a 30 días.
- **Dashboard** (Compras, Tesorería, GAF, Dirección, Gerencia de operaciones; los jefes de base no lo ven): gasto comprometido en OC por mes, categoría, sede y proveedor (neto, en pesos); solicitudes abiertas por etapa; tiempo promedio por etapa (aprobación, cotización y OC, entrega, facturación, pago); urgentes y críticas frente a programadas; y alertas activas (stock bajo, vencimientos, documentos de proveedores, pagos vencidos, facturas con diferencias, críticas objetadas). Se filtra por fechas y sede.
  - **Indicadores de compras** (KPI), calculados con lo que ya se carga, sin campos nuevos: entregas a tiempo (cada recepción contra emisión + plazo de la OC, el mismo criterio que la evaluación de desempeño), entregas completas (la primera entrega trajo todo lo pedido), exactitud del pedido (renglones recibidos sin rechazos y en estado conforme), devoluciones (unidades rechazadas sobre entregadas), OC cerradas (recibidas por completo sobre emitidas), ahorro por cotización (la cotización más cara contra la elegida, en compras con 2 o más cotizaciones), variación de precios (cada producto del catálogo contra su compra anterior, ponderado por monto, con el detalle por producto), proveedores activos (con OC en el período) y proveedores con la documentación al día.
- **Reportes** en Excel (con autofiltro y totales con fórmula) y PDF apaisado: solicitudes, órdenes de compra, gasto por renglón, facturas y pagos, stock valorizado (al último precio de compra), vencimientos a 90 días y libro de controlados. Mismos filtros de fecha y sede, y respetan las sedes que ve cada usuario.

Para probarlo: `tesoreria@eci.test` (**Facturas y pagos**: hay una factura vencida, una con diferencia de precio y una pagada) y `gaf@eci.test` (aprueba la diferencia, mira el **Dashboard** y baja **Reportes**). El seed lleva las solicitudes al pasado con tiempos de etapa de ejemplo para que el dashboard tenga datos; el historial de cada documento conserva las horas reales de la carga.

## Controles del PES-03 sobre proveedores y pagos

- **Evaluación anual del comité (6.2.1.2).** Cada proveedor aprobado (o potencial con compras en el año) tiene que tener una evaluación de los últimos 12 meses. Los que no, aparecen marcados en **Proveedores** (filtro "Sin evaluación anual") y en las alertas del dashboard.
- **Datos objetivos para evaluar (RI-12 "Validación de compras").** La ficha del proveedor muestra su desempeño de los últimos 12 meses: entregas a tiempo y atraso promedio, rechazos en recepción, renglones no conformes y facturas con diferencias. El formulario de evaluación propone puntajes de plazos y calidad a partir de esos datos; el comité los puede cambiar.
- **Críticos duplicados (6.5.2.1).** Se avisa cuando una categoría crítica tiene menos de dos proveedores aprobados (para servicios críticos el PES-03 lo exige; para insumos críticos es un respaldo recomendado).
- **Legajo de pago para el proveedor (6.4.2.1 F).** Desde cada factura se baja un PDF con toda la trazabilidad que respalda el pago: solicitud y aprobaciones, OC, recepciones con lotes, factura con su control de 3 vías y aprobación de diferencias, pagos y espacio para firmas.

## Carga de datos reales desde Excel

En **Administración → Carga de datos desde Excel** (`/admin/importar`) se descarga una planilla con una hoja de instrucciones y una hoja por tipo de dato: Sedes, Unidades, Usuarios, Roles, Áreas, Centros de costo, Categorías, Proveedores, Productos y Stock inicial. La fila 2 de cada hoja explica cada columna con un ejemplo, las obligatorias están en rojo y los valores fijos tienen lista desplegable.

- **Revisar sin guardar** valida todo y muestra cada problema con hoja y fila. **Importar** graba. Todo corre en una sola transacción: con un error no se graba nada.
- Lo que ya existe se actualiza y lo nuevo se agrega. Las celdas vacías no borran datos ya cargados, así que se puede completar de a poco. Se reconoce por nombre de sede, código de unidad, email, nombre de área, código de centro de costo, nombre de categoría, CUIT y código de producto.
- **Borrar los datos de ejemplo** (pide escribir BORRAR): vacía solicitudes, compras, facturas, stock, proveedores, catálogo, usuarios y la numeración, y deja sólo lo de la planilla. Conserva las reglas de aprobación y los parámetros. Exige al menos un usuario Administrador en la planilla. También borra el tipo de cambio de ejemplo: hay que cargar el real antes de cotizar en dólares.
- El stock inicial entra como movimiento «Inventario inicial» y fija la cantidad contada por sede y lote.
- «Descargar con los datos actuales» exporta lo cargado en el mismo formato (sin contraseñas), para corregir y volver a subir.
- Cada usuario puede cambiar su contraseña en **Mi contraseña** (menú lateral).

## Evaluación de proveedores (RI-12) y proveedores críticos

- Cada proveedor tiene la marca **Proveedor crítico** (la define el comité; al migrar se marcó a los que proveen una categoría crítica) y el año desde el que es proveedor, que da la antigüedad.
- **Evaluación inicial** (alta): 12 criterios del RI-12 v4, puntaje P. Excelente 30 o más · Apto 15 a 29 · Apto con seguimiento 10 a 14 · No apto 9 o menos.
- **Evaluación de desempeño semestral** (2026-S1 = enero a junio, 2026-S2 = julio a diciembre): calidad, precio, condiciones de pago y actitud, de 0 a 2. Excelente 7 u 8 · Apto 5 o 6 · No apto 4 o menos. La calidad se sugiere con las no conformidades de las recepciones del semestre.
- La alerta y el resumen diario piden la evaluación del último semestre cerrado a los aprobados y a los que tuvieron OC en ese semestre.
- **Proveedores → Evaluaciones por semestre** compara todos los proveedores por período, con el resumen Excelente / Apto / No apto y la tendencia, y se descarga en Excel (resumen, comparativa e histórico detallado).
- **Registro RI-12 en PDF**, con el formato del formulario del sistema de calidad: en **Proveedores → Emitir RI-12 (PDF)** (elegís el año y la fecha del informe; respeta los filtros de categoría, estado y críticos aplicados), en **Evaluaciones por semestre** y en la ficha de cada proveedor (**RI-12 (PDF)**). Sale una ficha A4 por proveedor, ordenadas por rubro, con la imagen institucional (verde y naranja ECI, Montserrat, logo): datos, puntuación inicial (12 criterios), puntaje P, calificación inicial, la evaluación de desempeño más reciente del año y el historial de observaciones del comité. La versión y la fecha del registro se cambian en los parámetros (`RI12_VERSION`, `RI12_FECHA_VERSION`). La ficha del proveedor suma código postal y fax, que pide el registro.
- La planilla de carga tiene la hoja **Evaluaciones** para pasar las evaluaciones ya hechas. Los puntajes históricos mayores al máximo de la rúbrica se aceptan con un aviso; en pantalla se respeta la rúbrica.
- Sedes, unidades, áreas y sectores, centros de costo y categorías se editan en **Administración → Datos de la empresa**.

### Áreas y sectores

Las áreas agrupan sectores, y los centros de costo se vinculan al sector (o al área, si no tiene sectores):

| Área | Sectores | Gerencia de la que depende |
| --- | --- | --- |
| Operaciones | Farmacia, Movilidad, Logística, Operativa, Sala de Radio | Operaciones |
| Administración | Contabilidad, Cobranzas, Tesorería, Compras, CAC | Administración y finanzas |
| Comercial | Ventas, Ventas Corporativas, Licitaciones | Dirección |
| Recursos Humanos, Calidad, Dirección Médica, Gerencia General | (sin sectores) | Dirección |

- En la solicitud se elige primero la **gerencia / área** y después el **sector** (dos desplegables), y luego el centro de costo de ese sector. Debajo se muestra la **línea de autorización** que va a tener la solicitud (por ejemplo, Movilidad: jefe de Movilidad y, desde $500.000, el gerente de operaciones), calculada con las mismas reglas que el circuito.
- Cada sector, y cada área sin sectores, tiene su centro de costo (migración `20261204140000_centros_por_sector`): el millar es el área y la centena el sector (Operaciones CC-1x00: Farmacia CC-1100, Movilidad CC-1200, Logística CC-1300, Operativa CC-1400, Sala de Radio CC-1500; Administración CC-2x00; Recursos Humanos CC-3000; Calidad CC-4000; Comercial CC-5x00; Dirección Médica CC-6000; Gerencia General CC-7000). Sólo se crean donde no había uno.
- **Primer nivel:** aprueba el jefe del sector; si el sector no tiene jefe (o el jefe es quien pide), el jefe del área; si tampoco, la gerencia.
- **Gerencia:** cada sector depende de la misma gerencia que su área (se cambia en el área y lo siguen sus sectores).
- Técnicamente un sector es un registro de `Area` con `padreId`, así las solicitudes y centros de costo existentes siguen funcionando. La migración `20261204130000_areas_y_sectores` arma esta estructura reutilizando las áreas que ya existen por nombre (sin tildes ni mayúsculas) y crea las que faltan; no borra nada. Un área que ya no se use se desmarca como inactiva.
- En la planilla de carga, la hoja Áreas tiene la columna «Área (si es un sector)».

## Responsable de compras

El rol **Responsable de compras** tiene además las competencias de los demás roles operativos en todas las sedes: jefatura (solicitante), gerente de operaciones, Dirección, GAF, Farmacia y tesorería (no las de Administrador). En el circuito de aprobación puede **aprobar, observar o rechazar cualquier nivel** (jefe de área, gerencia del área, Dirección o GAF), también los asignados a una persona; en ese caso la auditoría registra que decidió en lugar del aprobador asignado. Los avisos siguen yendo al aprobador natural de cada nivel, y Compras ve todo lo pendiente en su bandeja. También puede decidir sus propias solicitudes y ratificar las compras críticas; la auditoría lo registra como tal. Ver `src/lib/permisos.ts`.

## Jefatura (solicitante)

Quien figura como jefe de un área (hoja Áreas o Datos de la empresa) tiene Jefatura en todas las sedes automáticamente; no hace falta cargarle el rol. Se carga a mano sólo para jefaturas de una base. Los roles de gerencia, Compras, Tesorería y Administrador valen siempre para todas las sedes: si se les indica una sede, se ignora.

Solicitante y Jefe de área son un solo rol, **Jefatura (solicitante)**: las jefaturas son las que emiten las solicitudes. Las gerencias (operaciones, Dirección y GAF) también pueden emitirlas, y siguen aprobando según el monto. La sede del rol limita dónde puede pedir (vacía = todas). Quién aprueba el nivel «Jefe de área» de cada solicitud sigue saliendo del jefe cargado en el área (Administración → Datos de la empresa), no del rol. En la planilla de carga se aceptan también «Solicitante» y «Jefe de área» de planillas anteriores.

## Ítems genéricos (productos o servicios sin código)

Una solicitud puede mezclar ítems **del catálogo** con ítems **genéricos**: algo que no está codificado (un service, una reparación, un repuesto puntual). En el formulario, cada ítem tiene el selector *Del catálogo / Genérico (sin código)*; el genérico pide descripción, categoría, unidad, cantidad y precio estimado.

- La **categoría** es obligatoria porque define lo mismo que en un producto de catálogo: reglas de aprobación por categoría, si es insumo crítico (sólo proveedores aprobados), proveedores sugeridos para cotizar y si la recepción exige lote y vencimiento.
- Se cotiza, entra a la OC, se recibe y se factura igual que cualquier ítem. En la recepción, si la categoría es de servicios no se piden lote ni vencimiento; si exige lote (medicamentos, descartables), el lote queda registrado en la recepción.
- Los genéricos **no suman al stock** (no tienen código). En los reportes de gasto aparecen con su categoría.
- Cualquier ítem (genérico o de catálogo) admite un **detalle / especificaciones** opcional: marca, medida, modelo, alcance del servicio. Se ve en la solicitud, el pedido de cotización por email, la carga de precios, la OC y su PDF, y la recepción.
- **Compras puede vincularlos al catálogo** desde la solicitud: elegir un producto existente o *Crear en el catálogo* con los datos precargados. Al vincular se actualiza el histórico de precios y lo que se reciba desde ese momento entra al stock; lo recibido antes no (queda indicado en el historial).

## Presupuestos y comparativa (a cargo de Compras)

Menú **Presupuestos** (sólo Compras y Administrador): lista las solicitudes en curso con su comparativa, cuántos presupuestos tienen archivo y la justificación, con búsqueda por solicitud, ítem, proveedor o texto de la justificación.

- **Cargar un presupuesto recibido**: en la solicitud, sección Cotizaciones → *Cargar presupuesto recibido*: proveedor + archivo (PDF o imagen; desde el celular se puede sacar una foto). Si el proveedor no tenía cotización se crea sola (sin mandar email) y se pasa a cargar los precios, que alimentan el cuadro comparativo. Cada cotización puede tener varios archivos; se ven en el cuadro (fila *Presupuesto*) y se abren en el navegador.
- **Comparativa y justificación**: Compras define en cada solicitud, para cualquier tipo de compra:
  - *Según el monto* (por defecto): se compara arriba de `MONTO_MIN_COTIZACIONES`, salvo Críticas.
  - *Requiere comparativa*: se exige aunque el monto sea bajo.
  - *No requiere comparativa*: con motivo (proveedor único, urgencia, monto menor, contrato vigente, service oficial, otro) y justificación obligatoria.
  
  Además hay un campo de justificación libre (por qué se elige ese proveedor) que queda en la solicitud y en el historial.
- **Al adjudicar**, si la comparativa es requerida hacen falta al menos `MIN_COTIZACIONES` cotizaciones recibidas **y cada una con su presupuesto adjunto**. Si no es la más barata sigue pidiéndose la justificación de la elección.
- En la **compra directa crítica** se puede adjuntar el presupuesto del proveedor.
- El presupuesto de la cotización elegida no se puede quitar: queda como respaldo. Todo (carga, baja, cambios de comparativa) queda en la auditoría.

## Circuito de la solicitud

Borrador → En aprobación → Aprobada → En cotización → Adjudicada → OC emitida → Recibida parcial → Recibida → Cerrada, con desvíos a Observada (vuelve al solicitante), Rechazada y Cancelada. Una **Crítica** salta la aprobación previa (Compra crítica en curso), permite compra directa y genera una aprobación posterior que se ratifica u objeta sin frenar la compra.

## Decisiones de diseño

- **Fuente del circuito: PES-03, adaptado.** Toda solicitud la aprueba el jefe de área (como dice el PES-03). El nivel del responsable del centro de costo existe pero está **inactivo** (se reactiva en Administración). Desde $500.000 suma a la **gerencia de la que depende el área** (el área Operaciones y sus sectores dependen de Operaciones; Administración y sus sectores, de la GAF; Recursos Humanos, Calidad, Comercial, Dirección Médica y Gerencia General, de Dirección; se edita en Datos de la empresa), y arriba de $2.000.000 también a Dirección o a la GAF (cualquiera de los dos). Los niveles, montos y categorías se editan en **Administración**, igual que el responsable de cada centro de costo.
- **Nadie aprueba su propia solicitud ni aprueba dos veces.** Si el jefe del área es quien pide, ese nivel lo aprueba la gerencia de la que depende el área; si el responsable del centro de costo es quien pide (o no hay uno cargado), lo aprueba la GAF o Dirección. Si el área depende de Dirección o de la GAF y la solicitud supera $2.000.000, el nivel de gerencia no se repite: lo cubre el de Dirección o GAF. Si un nivel lo decidiría la misma persona o el mismo grupo que un nivel anterior (por ejemplo, el jefe de área que también es responsable del centro), se omite.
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

## Seguridad de dependencias

`npm audit` da 0 vulnerabilidades. Para llegar a eso sin cambiar de versión mayor Next.js, Prisma ni exceljs, `package.json` fuerza (`overrides`) versiones corregidas de cuatro dependencias internas: `postcss` dentro de Next, `uuid` dentro de exceljs, y `effect` y `deepmerge-ts` dentro de la configuración de Prisma. Cuando se actualice a Next 16 o Prisma 7 se pueden quitar.

No corras `npm audit fix --force`: instala versiones mayores nuevas que rompen la app.

## Estructura

```
prisma/schema.prisma      modelo de datos
prisma/seed.ts            datos de ejemplo (usa las mismas reglas de negocio)
src/lib/solicitudes.ts    solicitud y circuito de aprobación
src/lib/compras.ts        cotizaciones, adjudicación, OC
src/lib/recepcion.ts      recepción, lotes, doble validación
src/lib/stock.ts          stock por sede y lote, FEFO, reposición, vencimientos
src/lib/facturacion.ts    facturas, control de 3 vías, pagos
src/lib/analitica.ts      indicadores del dashboard y datos de los reportes
src/lib/exportar.tsx      exportación a Excel y PDF
src/lib/pes03.ts          desempeño de proveedores, evaluación anual, críticos sin respaldo
src/lib/legajo.tsx        PDF del legajo de pago
src/lib/pdf.tsx           PDF de la OC
src/app/(app)/            pantallas
src/app/actions/          server actions
```

## Pendiente para las próximas fases

- Facturación: notas de crédito y débito, facturas sin OC (servicios recurrentes), validación del CAE contra ARCA, retenciones de ganancias e IIBB al pagar.
- Mejoras del MVP: partir una solicitud en varias OC (el modelo ya lo admite), bloquear OC a proveedores con habilitación vencida.
