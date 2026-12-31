# Crédito Vantage (libranza)

Estado: **Fase 1** informativa y verificador preliminar (fusionada). **Fase 2** solicitud persistida y panel admin, migración 0204, controlada por el interruptor de cada entorno. **Avisos por correo**, migración 0205.

## Modelo de negocio
CTG One Technology promueve el crédito en convenio con Vantage Libranza Plus. Vantage aporta el capital y cobra por libranza; CTG One procesa el estudio con código autorizado por Vantage. El desembolso **no** pasa por Saldo CTG / Wallet ni por el ledger canónico.

## Alcance de la fase 1
- Datos de dominio y elegibilidad preliminar: `src/lib/credit/vantage-credit.ts` (tope «hasta $150.000.000 según estudio»; no hay tasas, plazos ni cuotas).
- Página pública `/credito-vantage`, sección en la home, `/dashboard/creditos`, tarjeta en Wallet y servicio en el hub del dashboard (`DEVELOPMENT`).
- Verificador declarativo (nada se guarda): pensionado de pagaduría con convenio o docente público nombrado por concurso de secretaría con convenio; sin embargos ni procesos activos de insolvencia; compra de cartera si declara otros créditos.
- Contacto: WhatsApp +57 318 642 8218.

## Fase 2: solicitud persistida (migración 0204)
- Tablas `vantage_credit_settings` (interruptor, apagado) y `vantage_credit_requests` (hechos inmutables, sin DELETE, una solicitud abierta por usuario, tope 1..150.000.000 COP). RLS sin grants directos; solo funciones `*_server` ejecutables por `service_role`.
- Reglas en SQL: KYC verificado, embargos declarados bloquean (no se guarda), docente exige nombramiento por concurso, compra de cartera = declara otros créditos, consentimiento versionado con hash y texto exacto (`VANTAGE-CONSENT-v2`), idempotencia.
- Estados: `REQUESTED`, `IN_STUDY`, `APPROVED` (aprobada en el estudio), `REJECTED`, `CANCELLED`. Solo SUPER_ADMIN decide, con nota y auditoría en `admin_audit_log`. No se registra desembolso ni se toca Wallet/ledger/CTGO; no se modelan tasas, plazos ni cuotas.
- Superficies: `POST/GET /api/credit/vantage`, `/api/admin/vantage-credit`, panel en `/dashboard/creditos` (oculto hasta encender), `/admin/creditos`.
- Probada en Postgres 16 local con stubs (idempotencia, bloqueos, estados terminales, inmutabilidad, auditoría).

## Datos y documentos obligatorios (incluidos en 0204)
Para enviar la solicitud: nombre completo, cédula por ambos lados (se vuelve a subir aunque ya haya pasado KYC) y los 3 últimos desprendibles de pago. Sin los 5 archivos la base de datos rechaza la solicitud (`VANTAGE_DOCUMENTS_REQUIRED`).
- Bucket privado `vantage-credit-documents` (8 MB, JPG/PNG/WebP/PDF, sin políticas para navegador); el servidor valida tipo por firma y tamaño. Los archivos se suben a un borrador por casilla, se ligan a la solicitud al enviarla y quedan inmutables.
- El usuario nunca recibe URLs; el superadmin los abre con URL firmada de 2 minutos y cada apertura queda en `admin_audit_log`.
- Retención (migración 0206, decisión de Pablo 2026-12-29): los datos, el consentimiento, los documentos y los correos en cola de una solicitud se eliminan 1 año después de enviarla; los documentos subidos y no enviados, a los 30 días. El worker de avisos (`scripts/send-interest-emails.mjs`, cada 5 minutos) borra primero los archivos del bucket y solo después las filas; si el borrado de archivos falla, conserva las filas y reintenta. El borrado solo es posible dentro de `vantage_credit_purge_expired_server` y solo para filas ya vencidas.
- Desembolso: si se aprueba, Vantage desembolsa directamente en la cuenta de pagaduría del cliente (pensión o mesada) y cobra por libranza; no pasa por Wallet ni Saldo CTG. Consentimiento `VANTAGE-CONSENT-v2`.

## Posición en los menús
Es un servicio de primer nivel: en el menú superior público aparece como **Créditos**, justo después de Wallet y antes de Productos (`PRIMARY_NAV_ITEMS`), y en el dashboard del usuario es la primera opción tras Inicio, además de atajo de inicio y barra móvil. La página pública tiene prioridad 0.9 en el sitemap. Que sea visible no cambia su madurez: el catálogo mantiene `DEVELOPMENT`. La disponibilidad de solicitudes depende de `vantage_credit_settings.enabled`.
Protagonismo visual: en la home la sección de crédito es el tercer bloque, justo después de las acciones; en el dashboard hay un banner de crédito (`DashboardCreditBanner`) tras los atajos de inicio; y `/credito-vantage` define tarjeta para compartir (Open Graph y Twitter, con la imagen de la alianza) y datos estructurados `Service` donde Vantage Libranza Plus es el proveedor y CTG One Technology el intermediario, sin tasas, plazos ni precios.
Antes de pedir documentos, el panel avisa si falta verificar la identidad (`kycVerified` en `GET /api/credit/vantage`); es solo informativo: la base de datos exige KYC en cada subida y en la solicitud.

## Avisos por correo (migración 0205)
Bandeja de salida idempotente `vantage_credit_email_outbox`, mismo patrón que recargas (0194) y compra de acciones (0199), enviada por el worker `scripts/send-interest-emails.mjs`. Avisa al solicitante cuando se **recibe** su solicitud (aclarando que no es una aprobación), cuando pasa **a estudio** y cuando hay **resultado**, y avisa a cada SUPER_ADMIN cuando **llega** una solicitud. Cancelar nunca envía correo.
Los correos son genéricos: ni monto, ni entidad, ni teléfono, ni documentos, ni nota de decisión, y aprobada y no aprobada se leen igual; el resultado se consulta dentro de la cuenta. Se respeta la preferencia de no recibir avisos. Es inocuo con el servicio apagado: sin solicitudes no se encola nada. El worker corre solo si la variable de GitHub `INTEREST_EMAIL_WORKER_ENABLED` es `true` y hay credenciales del proveedor de correo; si la migración aún no está aplicada, esta cola se omite sin afectar a las demás.

## Estado
La función está encendida. CTG One cuenta con código en la plataforma de Vantage para estudiar y solicitar aprobaciones; convenio y requisitos legales confirmados por Pablo (2026-12-29).

## Validación del recorrido de solicitud

El trabajo de CI de navegador autenticado ejecuta `tests/e2e/vantage-credit.spec.mjs` exclusivamente en el entorno local desechable. Crea identidades ficticias, comprueba el bloqueo previo al KYC y utiliza perfiles de prueba verificados. Prueba los cinco archivos privados, la aceptación del texto revisado, los reintentos, la cancelación y el resultado del estudio. El código corto mostrado identifica visualmente la solicitud. Las operaciones usan siempre su UUID completo.

La prueba de administración usa funciones de servidor en PostgreSQL. Las notificaciones se verifican en la cola local, sin entregar correos. El resultado del estudio no es constancia de desembolso ni de radicación externa en Vantage.

## Fase operativa: bandeja de estudio y seguimiento

La administración dispone de contadores globales por estado, filtros de perfil y estado,
paginación en servidor de 20 expedientes, abiertas ordenadas de más antiguas a más nuevas
y cerradas en sentido inverso. Solo se consultan documentos de la página visible. El panel
permite revisar sus cinco documentos privados mediante el endpoint firmado y auditado, y
confirmar cada cambio con un formulario explícito. La referencia opcional identifica el
estudio declarado por el operador; no acredita radicación automática en Vantage.
La API sigue exigiendo SUPER_ADMIN y MFA, origen válido en escrituras y las funciones SQL
auditadas existentes. El usuario ve las fechas almacenadas y el estado de sus propias
solicitudes, sin notas internas ni referencias privadas. Pausar nuevas solicitudes no oculta
el seguimiento de expedientes existentes. No se altera el switch, el esquema, el ledger,
el correo real ni el proveedor externo durante el despliegue.

La prueba de CI del perfil pensionado valida la API administrativa con una sesión local
real y TOTP (AAL2), comprueba el rechazo sin MFA y sin rol, filtros, metadatos privados,
vista móvil de la bandeja, apertura firmada y auditada de documentos, pausa/reactivación y transiciones auditadas. En CI se reproducen únicamente los permisos de columnas de lectura de rol y de inserción de auditoría ya presentes en producción, sin cambiar RLS. El flujo de docente conserva la cancelación.
La integración automática con el sistema de Vantage y la confirmación externa de
radicaciones/desembolsos requieren un contrato de integración y evidencia del proveedor.

## Fase de conciliación externa manual (migración 0208)

La bandeja cerrada del superadmin incorpora seguimiento específico para estudios internos
aprobados: radicación en Vantage, aprobación/no aprobación informada por Vantage y desembolso
informado por Vantage. No se envía nada desde CTG One. El operador debe verificar una constancia
en el canal autorizado de Vantage y registrar su código, referencia de expediente y fecha.
Para el desembolso registra también el monto efectivamente informado en COP; no es una orden
de pago ni un abono en Wallet. No se almacenan documentos adicionales, enlaces ni cuentas
bancarias como referencias. Los resultados externos no modifican el estudio interno.
La radicación es única por referencia externa activa, normalizada a mayúsculas; las respuestas
deben pertenecer a ese expediente. El desembolso exige aprobación externa previa. Correcciones
de registro anulan únicamente el último evento efectivo, mediante un nuevo evento auditable,
con constancia de corrección del día; no modifican hechos en Vantage. Se permiten hasta 30
eventos por solicitud; al alcanzar el límite se escala a soporte.
El RPC de escritura está restringido a service_role y verifica el superadmin; la API exige MFA,
origen válido, confirmación explícita, versión esperada y clave idempotente. La solicitud se
bloquea durante la escritura para serializar cambios. El solicitante solo ve estado y fecha
externos de sus propios expedientes, no códigos, operadores ni montos de constancias.
Los eventos se eliminan con su solicitud al cumplirse el año; la auditoría mantiene únicamente
el identificador aleatorio de evento, tipo y operador, sin referencias o montos.
Las pruebas aisladas verifican permisos, transiciones, correcciones y retención; la prueba de
navegador usa la sesión real TOTP y un expediente ficticio. Se conserva el estado de madurez
DEVELOPMENT y el interruptor existente. La API, webhook, expedición automática, sincronización
y envío de datos a Vantage requieren especificaciones, autorización y pruebas con el proveedor.

## Fase de automatización operativa (migración 0210)

Cada constancia externa futura, incluida una corrección, genera una intención idempotente
de correo genérico para el solicitante. Reutiliza la cola de 0205, el worker existente,
su política de reintentos y opt-out; no envía códigos, notas, monto ni resultado. El
identificador de la intención combina solicitud, secuencia de evento y destinatario.
No se hace backfill de los eventos históricos ni se envían avisos a Vantage. La
operación queda registrada aun cuando el correo todavía está en cola; el estado
SENT indica aceptación del proveedor de correo, no prueba de entrega. Las solicitudes
vencidas se excluyen del leasing incluso si la purga de documentos se demora.

El superadmin ve un modelo de lectura global de los expedientes dentro de la retención
del año, independiente de filtros o paginación: conteos de solicitudes, estudios aprobados,
radicaciones y decisiones externas vigentes, desembolsos informados y suma COP (no saldo
CTG), promedio de horas de estudio, promedio de días calendario entre radicación y respuesta
externa con tamaño de muestra, etapas pendientes y estado de los avisos externos. Se
excluyen los hechos externos anulados y no se duplican los desembolsos.

Alertas internas por antigüedad de etapa: recibida (48 h), en estudio (72 h), por radicar
(48 h), por confirmar respuesta (120 h) y por confirmar desembolso (120 h). Las horas son
corridas desde la recepción, actualización interna o registro vigente; no son plazos
contractuales ni garantizados por Vantage. Se calculan al actualizar la bandeja, con
conteo global y las 12 de mayor exceso sobre su objetivo, accesibles directamente por
UUID desde la alerta. El filtro exacto tolera un cambio concurrente de estado. No se
envían recordatorios automáticos de mora ni se deciden créditos por antigüedad.

La consulta exige SUPER_ADMIN en API (MFA) y SQL, no devuelve códigos de constancias
ni datos personales como parte del resumen y queda inaccesible a roles del navegador.
Si falla solo la consulta de indicadores, la bandeja permite seguir operando con
un aviso explícito, sin presentar ceros ficticios. Las pruebas de PostgreSQL y
navegador son aisladas y los tests del worker simulan la entrega sin correo real.
La integración automática con Vantage sigue dependiendo de documentación, autorización
y pruebas del proveedor.

## Fase de preparación y control previo de radicación manual (migración 0211)

Vantage opera únicamente por portal autorizado o gestión manual (confirmación del
usuario). La conexión externa continúa **deshabilitada**. No existe contrato de API
autorizado, sandbox ni permiso específico confirmado para automatizar el
intercambio de documentos (el consentimiento de estudio no demuestra autorización para
esa transferencia). Esta fase no crea un endpoint de proveedor, webhook, cola despachable,
URL de descarga, adaptador ficticio ni credencial; tampoco llama a Vantage.

El superadmin con MFA revisa, en cada estudio aprobado, el estado de KYC vigente, la
versión e integridad SHA-256 del consentimiento existente, los cinco documentos vinculados
al titular y la presencia de sus objetos en Storage privado. La presencia no verifica
el contenido de los archivos ni sustituye la revisión documental. No se copia el texto
del consentimiento, rutas de almacenamiento, datos personales ni archivos. Una huella
SHA-256 del manifiesto interno (versión de contrato, UUID, digest de consentimiento,
metadatos inmutables de documentos y versión del historial externo) vincula la revisión
a su estado exacto. Solo se persiste la huella, la versión, identificadores aleatorios y
fecha, con auditoría mínima.

El registro requiere confirmación explícita y el mismo bloqueo de solicitud que la
conciliación manual. Una preparación repetida de la misma versión es idempotente;
un expediente vencido, con KYC revocado, consentimiento incorrecto, objeto faltante,
historial al límite o radicación externa vigente no se prepara. Una corrección externa
cambia la versión y requiere una nueva revisión; nunca se vuelve a preparar de oficio.
Las preparaciones caducan con el expediente (FK cascade); el historial de conciliación,
notificaciones, solicitud y ledger no se modifican. No existe orden de transmisión.

**Operación:** revisar el expediente en CTG, registrar la preparación interna, hacer
la radicación manual en el portal autorizado y registrar la constancia en Seguimiento
externo. El control previo no bloquea el registro manual de constancias ya existentes
ni convierte la preparación en un nuevo estado del crédito.

**Si el proveedor ofrece una API en el futuro:** antes de implementar un transporte real se requieren contrato
oficial de API y sandbox de Vantage; confirmación de intercambio autorizado y campos
mínimos (incluidas obligaciones de tratamiento/retención); autenticación, IPs y secretos
por entorno; definición de idempotencia, acuses y errores; verificación de webhooks,
prevención de replay, reconciliación y prueba de contingencia. Cualquier futura
habilitación debe ser explícita, con interruptor independiente apagado por defecto y
pruebas sintéticas aprobadas. Si solo existe portal autorizado, conservar el modo manual.

### 0212 — Subsanación documental supervisada

Durante REQUESTED o IN_STUDY, el superadministrador solicita la corrección de uno de los cinco documentos con un motivo normalizado (ilegible, incompleto, desactualizado o incorrecto). El solicitante autenticado con identidad verificada carga el reemplazo (PDF, JPG, PNG o WebP; máximo 8 MB) desde su seguimiento. No se transmite a Vantage. El operador revisa y acepta, rechaza o retira explícitamente el requerimiento; la aprobación interna se bloquea mientras exista un requerimiento abierto, enviado o rechazado sin resolver. El retiro mantiene la última versión aceptada.

Los originales y las revisiones no se sobrescriben. La reserva registra la ruta y el digest antes de subir el objeto, de forma que un intento interrumpido se pueda reintentar con el mismo archivo y la retención existente pueda eliminarlo. Si necesita cambiar ese archivo antes de completar la carga, el operador retira el requerimiento y abre uno nuevo. Máximo cinco revisiones por documento; siete días es un objetivo operativo (no un plazo de caducidad). Para evitar carreras con la purga, la reserva se cierra una hora antes de la retención anual. No se habilitan correcciones una vez aprobado el estudio. La preparación manual usa exactamente cinco documentos efectivos: originales o últimas versiones aceptadas.

La cola de avisos transaccionales comunica novedades sin adjuntos, motivos, notas ni datos de la solicitud en el correo. El historial completo permanece en la zona privada. Cada actuación del superadministrador se audita; las rutas comprueban sesión, origen y MFA del operador. Se aplica la misma retención anual del expediente, incluso a versiones reservadas no enviadas. Las pruebas únicamente utilizan documentos sintéticos en el entorno desechable de CI.

### 0213 — Gestión de incidencias externas

Después de una radicación manual vigente, y mientras se espera respuesta o desembolso, el superadministrador con MFA puede registrar una observación documental, aclaración, incidencia del portal o seguimiento adicional. Solo se conserva un código de constancia (sin cédulas, teléfonos, enlaces o cuentas), la fecha, el tipo y la vinculación a la secuencia de radicación. Requiere confirmación y versión esperada del historial externo. Una incidencia abierta por expediente, hasta diez en el historial; repetir la misma operación no duplica registros. El operador registra resolución documentada o retiro local. Si se anula la radicación, la incidencia permanece en la bandeja para retirada, no se declara resuelta. Las constancias genuinas de Vantage se pueden registrar aunque exista una incidencia pendiente; nunca se fabrican transiciones ni se bloquea el registro de hechos reales.

La bandeja muestra el conteo global dentro de la retención anual, objetivo operativo interno de 72 horas (no plazo contractual), vencidas y las 12 pendientes de mayor antigüedad, con acceso directo al expediente. El solicitante ve únicamente un aviso privado genérico mientras la radicación esté vigente y no haya decisión negativa o desembolso informado. Se oculta al resolverse o retirarse la incidencia. No se generan correos de incidencia ni se cargan documentos posteriores a la aprobación: cualquier gestión o intercambio se hace por canal autorizado bajo la responsabilidad del operador. No se crean eventos externos, pagos ni modificaciones a KYC, estudio, wallet o ledger. La incidencia y sus constancias caducan con el expediente al año; la auditoría mantiene identificador y transición, sin códigos ni datos de contacto. Pruebas con identidades sintéticas en CI, sin transmitir datos a Vantage.

### 0214 — Recordatorios y escalamiento automático

La cola de correo existente genera avisos genéricos al titular al abrir, resolver o retirar una incidencia desde esta versión (sin reenvío histórico de transiciones). En cada ejecución programada del worker, el superadministrador canónico recibe un recordatorio por incidencia abierta con objetivo vencido (72 horas) y por evento externo efectivo FILED o PROVIDER_APPROVED con 120 horas de espera desde su registro. Son objetivos operativos internos, no plazos de Vantage. Las incidencias de una radicación anulada también necesitan revisión humana; la espera externa deja de escalar al aparecer una decisión negativa, desembolso o anulación de la radicación.

Se encolan hasta 50 nuevos intentos por ejecución y se cierran hasta 50 intentos obsoletos con lease vencido. La clave única de solicitud, transición/secuencia e interesado evita recordatorios repetidos; una corrección que devuelve el expediente a una secuencia ya notificada no genera otro intento. Antes de arrendar un recordatorio se revalida que siga vencido y que el destinatario conserve el rol y la titularidad canónica. Los leases en curso pueden coincidir con una actuación humana, por lo que el correo nunca contiene estado, resultado, códigos, montos ni datos personales: remite a la bandeja protegida. Se conserva el opt-out, reintentos y retención anual existentes. Los avisos y recordatorios se reflejan en los contadores de la bandeja: aceptado por Resend no implica entrega. La ejecución de los correos depende de que el worker esté habilitado y aprovisionado; el seguimiento en el panel no depende del correo. No se añade proveedor, credencial, API, transferencia ni movimiento de dinero.

### 0215 — Control de calidad y preparación de piloto supervisado

El superadmin con MFA registra primero la preparación técnica de 0211. En esa versión exacta del manifiesto puede confirmar cuatro comprobaciones humanas: identidad y documentos legibles/coincidentes; tres desprendibles vigentes y correspondientes; requisitos vigentes del convenio e inconsistencias; autorización aplicable y canal manual autorizado. Son declaraciones del operador, no inferencias ni verificación automática de autenticidad, capacidad de pago, permiso de transferencia o aprobación de Vantage. No se almacena texto, datos personales, copias o nuevos documentos. Se guarda la fecha, versión de checklist y revisión en la preparación existente; la auditoría conserva cada transición y el actor. No se confirma una revisión histórica de oficio. Si hay error, se retira la constancia antes de registrar la radicación y se revisa de nuevo. Cada revisión requiere la huella y versión vigentes, confirmación de todos los puntos, control de revisión optimista y bloqueo del expediente. Repetir el último intento idéntico no duplica auditoría; un intento antiguo o expediente modificado se rechaza. Después de registrar una radicación no se modifica el registro previo; las observaciones posteriores se gestionan como incidencias.

El panel muestra conversiones descriptivas (estudios aprobados/solicitudes, radicaciones/estudios aprobados, desembolsos/radicaciones y desembolsos/solicitudes) con numerador/denominador reales, sin porcentajes cuando no hay base. Excluye expedientes vencidos y constancias anuladas. Mide cobertura de revisión previa al **registro local** de la radicación efectiva; no prueba el orden respecto a la actuación en el portal. Los casos históricos sin revisión se muestran como tales. El control no impide registrar hechos externos genuinos aunque no exista revisión previa, y no transforma un estudio interno en un préstamo aprobado.

**Piloto:** mantener el modo manual y la configuración vigente de recepción; no activar ni ampliar automáticamente la captación. El operador valida requisitos y canal autorizado, revisa cada caso con datos reales exclusivamente si existe solicitud legítima, prepara, registra checklist y documenta la gestión manual y su resultado, conciliando incidencias y desembolsos solo con constancias verificadas. Monitorizar cobertura, pendientes, conversión y avisos; ante problemas de seguridad u operación, pausar nuevas solicitudes por el control existente y atender las abiertas. La validación técnica se realiza con identidades y archivos sintéticos en CI, no con nuevos casos en producción. La ampliación comercial exige aceptación humana del piloto y del convenio; la fase no comunica una garantía de aprobación o desembolso.

### 0216 — Conciliación de resultados terminales

En la bandeja protegida, el superadmin con MFA consulta la confirmación de Vantage y compara el resultado, referencia, fecha, constancia y monto (si es desembolso). Registra coincidencia o discrepancia con motivo categórico y canal (portal o gestión manual autorizada). Aplica únicamente a resultados terminales vigentes: no aprobación de Vantage o desembolso informado. La aprobación externa pendiente de desembolso sigue en seguimiento operativo 0210–0214.

Cada revisión es una constancia humana, no una certificación independiente. Se vincula a la secuencia efectiva del resultado y a la versión completa del historial externo. Una nueva revisión conserva las anteriores y su actor; un evento o corrección posterior invalida la cobertura anterior, aunque restaure un resultado previo. Las solicitudes sin revisar siguen pendientes; no se concilian retroactivamente. Los reintentos con la misma clave y datos no duplican registros, y las versiones desactualizadas se rechazan. La discrepancia no altera el resultado que ya fue informado; si existe constancia de corrección, el operador utiliza el flujo de seguimiento externo y vuelve a conciliar la nueva versión.

El resumen global cuenta resultados terminales vigentes dentro del año, conciliados, pendientes y discrepancias, con hasta doce prioridades (primero discrepancias, después antigüedad del registro). Sin resultados no hay base de cobertura. No se guarda texto libre ni se copian constancias en la revisión. No hay acceso directo desde roles de aplicación; las RPC verifican superadmin y las rutas exigen MFA y mismo origen. La retención de las revisiones acompaña a la solicitud. No se envían correos, documentos o instrucciones a Vantage, no se cambian estados de crédito ni saldos, y no se habilita ninguna operación comercial adicional.

### 0217 — Aceptación operativa del piloto

La bandeja superadmin (MFA) muestra la preparación objetiva del piloto sobre todos
los expedientes retenidos (un año), sin depender de los filtros: al menos un
desembolso conciliado, cero radicaciones efectivas sin revisión de calidad previa
al registro local, cero resultados terminales sin conciliación, cero incidencias
abiertas, cero subsanaciones pendientes y cero etapas con seguimiento vencido
(objetivos de 0215). Son criterios internos iniciales, no requisitos contractuales
de Vantage ni prueba estadística de preparación para operación a escala.

Además, el responsable debe comprobar personalmente evidencia real del piloto,
convenio y canal autorizado con consentimiento aplicable, responsable y capacidad
operativa, y contingencia/pausa. Se conservan en auditoría solo las comprobaciones
booleanas, conteos, huella SHA-256 del estado operativo y versión de criterios; no
se conservan identificadores de casos, constancias, importes ni datos de clientes
en esta auditoría. La huella vincula la población retenida, estados, versiones
efectivas y controles de vencimiento. Una modificación de esa evidencia o un
bloqueo posterior deja la aceptación obsoleta en la siguiente lectura. Una
aceptación puede retirarse incluso si la evidencia cambió. El servidor vuelve a
calcular los controles al registrar, exige versión esperada y confirmación expresa,
serializa las decisiones e impide duplicados por clave de idempotencia.
La aceptación representa un corte de evidencia, no un bloqueo global de escrituras
ni un permiso para prestar, desembolsar, enviar archivos o lanzar comercialmente.

Sin expedientes reales conciliados se muestra pendiente; las pruebas sintéticas
solo existen en CI. La recepción conserva su configuración anterior y el operador
puede utilizar la pausa existente. El trámite con Vantage sigue siendo manual;
la ampliación de captación requiere decisión separada. No hay cambios de wallet,
ledger, comunicaciones al proveedor ni datos de solicitantes.
