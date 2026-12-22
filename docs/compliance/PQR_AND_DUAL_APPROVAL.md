# Canal PQR y doble aprobación

Estado: construido, sin evidencia de producción. Migración 0189 pendiente de aprobación de Pablo antes de aplicarla.

## Canal PQR (peticiones, quejas, reclamos y sugerencias)

- Formulario público en `/pqr`, enlazado desde el pie de página. Cualquiera puede radicar; si hay sesión, el caso se asocia a la cuenta.
- Cada caso recibe un radicado `PQR-AAAA-NNNNNN` y un código de consulta de 10 caracteres que se muestra una sola vez. En base de datos solo se guarda el hash SHA-256 del código y un hash salado de la dirección de red (control de abuso).
- Consulta pública: radicado + código en la misma página. Un radicado solo no revela nada.
- Estados: RECIBIDO, EN_TRAMITE, RESUELTO, CERRADO. El historial es de solo anexar. Los casos nunca se borran.
- Panel superadmin en `/admin/pqr`: lista, respuesta visible para el solicitante, nota interna, alerta cuando se pasa el plazo objetivo.
- Límite de uso: 5 solicitudes por correo en 24 horas y 10 por origen en una hora.
- El acceso a las tablas es solo del servidor (service_role). Ningún rol del navegador las lee.

## Doble aprobación (apagada por defecto)

- Interruptor `admin_dual_approval_gate.enabled`, falso al aplicar la migración. Apagado, todo funciona igual que hoy.
- Operaciones cubiertas (lista cerrada): confirmar pago de mutuo PISÁO, marcar cuota pagada y encender/apagar el cobro de mutuos.
- Flujo: un SUPER_ADMIN pide la aprobación indicando operación, mutuo y payload exacto. Otra persona SUPER_ADMIN o FINANCE_ADMIN la aprueba. El solicitante ejecuta pegando el ID; se consume una sola vez, vence a las 24 horas y debe coincidir exactamente con la operación y el payload.
- La base de datos impide que quien aprueba sea quien pidió (constraint) y no deja encender el interruptor si no existe una segunda persona elegible, para no bloquear al único administrador.
- Apagarlo siempre es posible para un SUPER_ADMIN y queda en la auditoría.
- Falla cerrada: si no se puede leer el interruptor, la operación cubierta se rechaza.
- Límite conocido: la exigencia vive en la ruta del servidor `/api/admin/pisao-loans`. Las funciones SQL de PISÁO solo las ejecuta service_role, y esa ruta es hoy su único llamador.

## Puntos para el abogado

1. Ley 1328 de 2009 (consumidor financiero): confirmar si CTG One o sus productos (mutuo PISÁO, Saldo CTG, inversión) quedan bajo supervisión o bajo obligaciones de atención al consumidor financiero, y si se requiere defensor del consumidor financiero y un sistema de atención formal. Este canal no sustituye esa obligación si aplica.
2. Plazos de respuesta: el plazo de 15 días es una meta interna. Definir los términos legales por tipo (petición, queja, reclamo, consulta o reclamo de datos personales) y si cuentan en días hábiles.
3. Habeas data (Ley 1581 de 2012): el formulario ofrece el tema «Datos personales» para consultas y reclamos de titulares. Validar el texto de autorización, la versión `pqr-aviso-v1`, el tiempo de conservación de los casos, y si basta el correo declarado para atender a un titular o hace falta verificar identidad.
4. Responsable del tratamiento: qué entidad (CTG One Technology S.A.S. está en registro) figura como responsable y con qué datos de contacto.
5. Conservación: los casos no se borran. Definir plazo de retención y procedimiento de supresión compatible con la trazabilidad.
6. Respuesta por correo: hoy el solicitante consulta en la página; no se envía correo automático. Decidir si se requiere notificación escrita.

## Para encender la doble aprobación

1. Aplicar la migración 0189 con aprobación de Pablo.
2. Asignar un segundo SUPER_ADMIN o un FINANCE_ADMIN en Roles.
3. En `/admin/aprobaciones` encender con un motivo. Probar con una operación de bajo riesgo antes de usarla en dinero real.
