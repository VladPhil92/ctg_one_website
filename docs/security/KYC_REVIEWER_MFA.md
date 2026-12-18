# Segundo factor para revisión KYC

Los revisores con rol autorizado deben iniciar una sesión AAL2 para abrir la cola, consultar documentos ajenos y aprobar o rechazar solicitudes. El titular conserva acceso a sus propios documentos mediante las políticas existentes.

La pantalla /dashboard/security/identity-review permite registrar un autenticador TOTP o verificar un factor existente. El acceso a la pantalla requiere correo confirmado y rol autorizado. Antes de habilitar revisores, valide su identidad por el procedimiento interno y mantenga un canal seguro de recuperación de acceso administrativo.

Las políticas restrictivas de lectura complementan las políticas de propiedad y rol existentes. Las URL firmadas emitidas antes de activar la política conservan su vigencia hasta expirar. La comprobación del segundo factor se realiza también en las rutas de escritura. El segundo factor acredita control del factor, no autenticidad del documento.
