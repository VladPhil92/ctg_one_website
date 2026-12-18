# Verificación asistida KYC

La integración es opcional y permanece deshabilitada por defecto. El flujo manual conserva la autoridad para aprobar y vincular identidades. El puente no recibe documentos ni números de identidad desde CTG One. El proveedor debe recogerlos en su página y gestionar su tratamiento conforme al aviso y al acuerdo aplicables. No habilitar antes de contratar y evaluar el proveedor, su política de privacidad, consentimiento, retención y transferencias.

La habilitación requiere la aprobación firmada descrita en [Fase 6](kyc-provider-release.md).

## Configuración del servidor

En Render configurar KYC_BRIDGE_ENABLED=true, KYC_BRIDGE_URL (endpoint HTTPS del puente contratado), KYC_BRIDGE_ALLOWED_ORIGIN (origen HTTPS exacto de la página de captura), KYC_BRIDGE_SECRET (secreto compartido aleatorio de al menos 32 bytes), KYC_BRIDGE_NAME y KYC_BRIDGE_PRIVACY_URL (aviso HTTPS del proveedor). Mantener el secreto exclusivamente en el servidor. Sin configuración completa la función queda deshabilitada.

## Contrato del puente

El servidor envía POST JSON con session_id y document_types (CO_CC, PASSPORT). Incluye X-CTG-Timestamp (segundos Unix), X-CTG-Signature (HMAC-SHA256 hexadecimal de timestamp + punto + cuerpo exacto), e Idempotency-Key igual a session_id. El puente debe verificar firma, ventana de cinco minutos e idempotencia. Responde JSON con session_id y hosted_url del origen permitido.

Enviar el resultado a POST /api/kyc/provider/callback con los mismos encabezados de firma. El JSON contiene session_id, event_id UUID único, result (verified, review o failed), document_kind (CO_CC o PASSPORT), authenticity, liveness y holder_match booleanos. No enviar datos personales ni imágenes al callback. Un resultado verified exige los tres controles positivos y pasa a revisión humana. Los reintentos idénticos son idempotentes. Las sesiones vencen a los 30 minutos.

## Operación

La pantalla de usuario está en /dashboard/kyc/provider y la cola de resultados en /admin/kyc/provider requiere rol autorizado y MFA AAL2. La vinculación de documento único sigue realizándose por el flujo de revisión manual. Antes de habilitar, probar con identidades sintéticas, validar el contrato real del proveedor, verificar eliminación y retención de datos, y revisar el aviso de privacidad. Este puente no sustituye un proveedor de verificación contratado.


