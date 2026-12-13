# Actualización de operaciones — octubre de 2026

## Activación

Ejecutar `supabase/20261017_operations.sql` desde el SQL Editor del proyecto Supabase existente. La migración es aditiva y repetible. Conserva las políticas previas de las tablas originales; usa `is_admin()` para las operaciones nuevas. No agrega ni elimina usuarios.

La aplicación conserva la conexión pública de Supabase existente. Las credenciales públicas de compilación permanecen en `.env` (ignorado por Git). Los nuevos contratos, pagos y documentos se habilitan al detectar la actualización. Si falla el SQL, revisar el mensaje antes de continuar.

## Comportamiento

1. Clientes guarda únicamente al cliente. Vehículos mantiene el inventario. Financiamientos relaciona ambas entidades.
2. Contratos nuevos usan interés sobre saldo con cuotas fijas: tasa nominal anual dividida entre 12, 52 o 26 períodos. El número de cuotas es el plazo en meses multiplicado por los períodos anuales, dividido entre 12 y redondeado hacia arriba. La primera vence un período después de la fecha de inicio. El cálculo mensual conserva el día original y ajusta al último día disponible. La última cuota ajusta centavos.
3. El enganche recibido se registra por separado y no vuelve a descontarse del saldo de cuotas. El capital ingresado ya debe excluirlo. No se calculan cargos, penalidades ni intereses moratorios.
4. El calendario guardado por PostgreSQL es la fuente para cobranza y estados de cuenta. Los pagos registrados o pagados se aplican a las cuotas antiguas; los pendientes, fallidos y reembolsados no reducen saldo. Cobranza muestra cuotas vencidas antes de hoy en America/Chicago.
5. Los contratos anteriores conservan su saldo de capital y se identifican como pendientes de revisión; no se les agregan intereses retroactivos. Las condiciones de contratos con pagos no se modifican. No se borran ni editan pagos desde la nueva pantalla.
6. Las funciones PostgreSQL bloquean el contrato/vehículo durante la operación; un error revierte todo. La liquidación marca contrato pagado y vehículo vendido. No se permiten pagos por encima del saldo ni con fecha futura o anterior al inicio.
7. Recibos y estados de cuenta abren una vista imprimible; el navegador permite guardar como PDF. El expediente conserva archivos privados de hasta 10 MB y genera enlaces temporales de 60 segundos.

## Verificación

`npm test` usa PostgreSQL aislado (PGlite) y nunca consulta datos de clientes reales. Prueba la migración repetida, 36 calendarios comparados entre JS y SQL, asignación de vehículo, pagos parciales, saldos, fechas, liquidación, rechazos y permisos de funciones. `npm run build` verifica TypeScript y genera la aplicación.

La prueba en el Supabase real requiere aplicar el SQL e iniciar sesión como administrador. La sesión de producción no se copia a la vista local. No se insertan datos ficticios en producción como parte de las pruebas automáticas.

## Verificación de preparación para clientes

- Ejecutar también `supabase/20261017_access.sql`. La vista de saldos consulta con los permisos del usuario y considera únicamente pagos confirmados hasta hoy. Los comprobantes de clientes deben quedar pendientes, pertenecer a su propio contrato activo y señalar un archivo existente de su propia carpeta.
- La batería `npm test` incluye los cálculos, la matriz de permisos y la generación de PDF con varias páginas, texto largo y caracteres de HTML.
- El servidor local de QA utiliza identidades ficticias y un almacenamiento en memoria; nunca copia sesiones de producción ni modifica roles reales. Se verificaron las rutas del administrador, asesor, cobranza y cliente, contratos pagados, selector de contrato, carga válida y rechazo de archivos inválidos o mayores de 10 MB.
- La comprobación manual de Supabase usa un expediente marcado `PRUEBA QA 20261017 - NO ES CLIENTE REAL` y un PDF ficticio. Deben eliminarse ambos al finalizar; no se crean préstamos ni pagos duraderos para esa prueba.
- Recibos y estados incluyen descarga directa de PDF y vista imprimible. Los PDF se generan localmente en el dispositivo; no se envían a un servicio externo.

## Comparador de opciones

En Financiamientos se pueden comparar pagos semanales, cada 14 días y mensuales sin crear clientes. Ofrece plazos de 6, 12, 18, 24, 36, 48 y 60 meses, además de plazo manual. La tasa anual empieza vacía y debe indicarse explícitamente; existe un botón para simular sin intereses. Los atajos de enganche de 0%, 10%, 20% y 30% son cálculos sobre el precio, no condiciones de aprobación ni recomendaciones.

Cada alternativa muestra cantidad y cuota habitual, intereses, total de cuotas, total con enganche, primer y último vencimiento y ajuste de la última cuota. Elegirla copia las condiciones a un formulario nuevo y vacío de cliente/vehículo; no guarda el contrato. No se agregan tasas definitivas ni plantillas comerciales a la base de datos.
# Cotizaciones PDF

En Financiamientos, el comparador ofrece una descarga PDF por frecuencia. Incluye condiciones, totales y calendario de cuotas con capital, interés y saldo. Nombre y descripción del vehículo son opcionales, permanecen en la pantalla y se incluyen solo en el PDF; no crean registros. Es una cotización informativa y no un contrato. Se genera en el navegador sin subir datos a almacenamiento.

# Puntos 1 a 6: comprobantes, depósitos, accesos, anulaciones y contrato

Aplicar `supabase/20261017_completion.sql` después de operations y access. Es aditiva y repetible. Comprobantes aprueba/rechaza y registra un pago atómicamente; un comprobante no puede aprobarse dos veces. El revisor confirma que revisó el banco y los pagos previos. Aprobar no inicia una transferencia bancaria.

El administrador puede anular un pago con motivo. Se preservan importe, fecha, referencia, motivo y autor; `voided_at` distingue esta anulación de un reembolso bancario real. El estado interno `reembolsado` evita aplicar el importe al saldo. No envía dinero. Un contrato liquidado vuelve a activo y el vehículo a financiado cuando corresponde. `tf_audit` conserva acciones y solo permite lectura al administrador.

Clientes > Acceso permite buscar un usuario cliente con correo coincidente y confirmado. La vinculación exige verificación registrada por el administrador. El portal puede reclamar un único expediente de su correo confirmado; no vincula coincidencias ambiguas ni accesos sin confirmar. Las cuentas nuevas ya no se vinculan desde el trigger antes de confirmar correo.

El cliente con contrato activo puede consultar los datos completos de depósito mediante una función que verifica contrato propio y correo confirmado. Los datos se ocultan al cambiar de contrato. Actualizar estados y saldo vuelve a consultar comprobantes y pagos.

`/recuperar` solicita correo y `/restablecer` permite al titular introducir su nueva contraseña tras el enlace de recuperación. Configurar la URL real del sitio y permitir exactamente `/portal` y `/restablecer` en Supabase. SMTP personalizado sigue siendo requisito externo para entregar correo a clientes reales; sin él, el proveedor predeterminado de Supabase restringe destinatarios a integrantes del equipo. No afirmar entrega a clientes hasta configurar y probar el proveedor.

Financiamientos > Preparar contrato guarda una plantilla por contrato con datos y cláusulas editables; descarga un PDF marcado BORRADOR con calendario y espacios de firma manuscrita. No hay firma electrónica ni validación legal. Incorporar una plantilla revisada antes de usarla en una operación real; el expediente permite archivar el documento firmado.

`scripts/completion.test.mjs` verifica acceso, vínculo confirmado, aprobación única, anulación, reapertura, aislamiento bancario y auditoría en PostgreSQL aislado. Se ejecuta con `npm test`. Las pruebas locales de interfaz usan un servidor ficticio y no dinero real.

# Instalación simplificada

`/instalar` abre una página pública sin esperar la sesión. Hay acceso desde el menú administrativo y los formularios de ingreso. Captura `beforeinstallprompt` desde el arranque para no perder el evento al cambiar de página; el botón inicia el diálogo nativo solo cuando está disponible. Detecta el modo instalado y ofrece abrir el portal. En iPhone muestra pasos de Safari; Android y computadora tienen instrucciones propias. Puede copiarse el enlace y escanearse el QR.

El Worker sirve las rutas de la aplicación usando el asset canónico `/` para evitar que la petición interna a `/index.html` redirija al usuario y pierda `/instalar` o las rutas de recuperación. Assets inexistentes con extensión conservan su 404. Pruebas: `scripts/routing.test.mjs` y `scripts/install.test.mjs`.

# Compatibilidad de instalación y diagnóstico

El botón «Instalar Tony Financial» permanece visible. Si existe `beforeinstallprompt`, abre la confirmación nativa desde el gesto del usuario; si no existe, abre ayuda modal, sin afirmar que se haya instalado. Android ofrece un enlace `intent:` a Chrome, activado solo por un toque, con URL de respaldo. iPhone conserva el proceso manual de Safari. Se detectan navegadores integrados conocidos para explicar la salida al navegador.

El evento de instalación se captura también en el HTML antes de cargar el módulo principal, para conservar eventos tempranos. El servicio se prepara al arrancar con `updateViaCache: none` y estado verificable; ya no espera exclusivamente el evento `load`. El caché offline usa `/` en lugar de la respuesta redirigida de `/index.html`.

La revisión HTTP pública comprobó HTTPS, manifiesto 200 con MIME correcto, iconos PNG de 192 y 512 píxeles, servicio JavaScript 200 y rutas de instalación/portal sin redirección. No se detectó un defecto en esos archivos publicados. La disponibilidad del diálogo nativo sigue dependiendo del navegador, del dispositivo y de si la app ya está instalada. Las pruebas locales y unitarias no sustituyen una instalación física en Android/iPhone.

