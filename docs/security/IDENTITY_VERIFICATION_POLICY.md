# Política de verificación de identidad de CTG One

## Finalidad y alcance

Una persona puede mantener una sola identidad verificada para acceder a las funciones financieras. El registro por correo crea una cuenta provisional. La verificación del correo acredita control del buzón y la verificación documental vincula la identidad. Las cuentas sin verificar deben permanecer excluidas de las operaciones protegidas.

## Procedimiento

1. El titular autoriza expresamente el tratamiento de su documento para verificar identidad y prevenir duplicaciones. El sistema registra la versión del aviso y la fecha de autorización.
2. El titular carga ambas caras de la cédula colombiana o la página biográfica del pasaporte vigente en almacenamiento privado. No se solicitan huellas dactilares.
3. Personal autorizado de Finanzas, Auditoría o Superadministración revisa legibilidad, integridad, vigencia, país emisor y número. Cuando sea posible contrasta el documento con una fuente oficial autorizada o un proveedor habilitado. La apariencia de una fotografía por sí sola no acredita autenticidad.
4. El revisor comprueba la titularidad mediante una sesión presencial o un procedimiento remoto supervisado con comprobación de presencia y comparación con la fotografía. Si no puede comprobarla, mantiene la solicitud sin aprobar y solicita revisión adicional. La aplicación registra las declaraciones del revisor. No ejecuta reconocimiento facial automático.
5. El revisor transcribe el número, nombre legal y fecha de nacimiento. El servidor calcula huellas HMAC privadas y vincula la identidad en una transacción. Un índice único impide que dos cuentas vinculen el mismo documento, incluso ante solicitudes simultáneas.
6. Una coincidencia de nombre y fecha de nacimiento entre cuentas exige revisión especializada. Este indicador puede coincidir en personas distintas. Los cambios de nombre, pasaportes renovados o diferencias de transcripción también pueden impedir detectar duplicados. No se concluye fraude automáticamente.
7. Ante duplicación se detiene la aprobación. Soporte orienta a recuperar la cuenta original mediante canales verificados, sin revelar datos de terceros. La transferencia o corrección de una identidad requiere revisión documentada y un procedimiento autorizado. No existe una excepción automática.

## Protección y custodia

Se utiliza HMAC-SHA-256 con una clave aleatoria custodiada en Supabase Vault. El cálculo ocurre en el servidor de base de datos. El registro conserva la huella, la cuenta vinculada, el tipo y país emisor, la referencia de solicitud y el revisor. La clave y las huellas no se entregan al navegador. Una segunda huella usa nombre normalizado y fecha de nacimiento como señal de revisión. Los números transcritos no se guardan en el registro de huellas. Las imágenes originales siguen siendo datos personales sensibles en su contexto y requieren acceso restringido.

No se publica información ni huellas en blockchain. La permanencia y difusión de una cadena dificultan la supresión y no acreditan la autenticidad del documento. Las huellas son datos seudonimizados y deben protegerse como datos personales.

El responsable debe publicar su aviso de privacidad, canal de atención, finalidades, plazos de conservación y procedimiento para ejercer derechos de consulta, rectificación y supresión. Definir y aprobar los plazos según obligaciones aplicables antes de operar. Limitar las descargas, revisar accesos y eliminar imágenes cuando cese la necesidad legal y operativa. La supresión de la cuenta de autenticación elimina sus vínculos de huellas y autorizaciones mediante claves foráneas. Cualquier conservación legal adicional requiere una política y mecanismo específico aprobados.

## Operación y recuperación

Las identidades verificadas antes de esta versión deben revisarse y vincularse desde la cola administrativa. Mientras existan perfiles verificados sin vinculación, el sistema bloquea nuevas aprobaciones. Las cuentas anteriores conservan su estado hasta la revisión. Si hay una duplicación previa o falta evidencia, escalar a soporte y cumplimiento antes de continuar. No modificar directamente las huellas.

La clave de Vault requiere respaldo protegido y recuperación probada. Una rotación exige un plan de migración con versiones y nueva verificación cuando no sea posible reconstruir las huellas. No regenerar la clave en producción sin ese plan. Ante exposición de la clave, restringir accesos y activar el procedimiento de incidentes.

## Referencias

- Ley 1581 de 2012 de Colombia, principios, autorización y derechos del titular.
- NIST SP 800-63A-4, validación de evidencia y verificación de identidad. Referencia técnica orientativa, sin certificación de cumplimiento.
