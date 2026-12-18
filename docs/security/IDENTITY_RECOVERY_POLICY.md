# Recuperación de identidad y seguimiento de riesgos

## Alcance

La recuperación de contraseña de Supabase conserva su flujo de correo y prueba de recuperación. Las solicitudes de identidad sirven para solicitar revisión humana cuando se pierde acceso al correo anterior o aparece una identidad duplicada. Se requiere una sesión con correo confirmado para presentar una solicitud. El solicitante solo consulta su propia solicitud.

## Procedimiento

1. El usuario presenta un motivo de la lista. No adjunta documentos ni números a la solicitud. Solo se mantiene una solicitud abierta por cuenta y se permiten hasta tres solicitudes nuevas por 24 horas.
2. Finanzas, Auditoría o Superadministración acceden a la cola con una sesión de segundo factor AAL2. El revisor inicia la revisión y documenta su resultado mediante las categorías disponibles.
3. El personal autorizado debe comprobar la titularidad por un canal seguro y seguir el procedimiento de recuperación de cuenta. Una solicitud no concede acceso a la cuenta anterior ni cambia el correo o la vinculación de identidad. Si no se puede verificar al titular, cerrar sin verificar y orientar al usuario.
4. Los conflictos de documento o coincidencia de identidad generan eventos de riesgo desde la revisión KYC. Son señales para revisión humana, no decisiones automáticas de fraude.

## Protección y operación

Las tablas de solicitudes y eventos permanecen privadas. Los endpoints verifican la sesión, el rol y, para la revisión, AAL2. Las operaciones de escritura comprueban el origen y usan funciones exclusivas del servidor. Los eventos conservan identificadores internos, tipo y fecha, sin números de documento ni huellas. El resumen administrativo muestra recuentos de siete días.

Definir con el responsable de privacidad los plazos de conservación y la eliminación conforme a las obligaciones aplicables. La eliminación de la cuenta de autenticación elimina sus solicitudes y eventos asociados. El cierre de una solicitud registra la categoría de resultado y no ejecuta transferencias de identidad. Las intervenciones externas requieren un procedimiento independiente y documentado.

Esta fase no incluye validación automática de documentos, prueba de vida ni contratación de un proveedor externo.
